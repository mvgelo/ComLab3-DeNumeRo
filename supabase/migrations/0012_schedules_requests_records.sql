begin;

alter table public.attendance_logs add column if not exists child_name text;

create table public.class_repeats (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id),
  grade_level text not null,
  sections text[] not null,
  first_start timestamptz not null,
  session_length interval not null check (session_length > interval '0' and session_length < interval '1 day'),
  weekdays integer[] not null,
  late_minutes integer not null,
  stopped_at timestamptz
);
alter table public.class_repeats enable row level security;
revoke all on public.class_repeats from anon, authenticated;
alter table public.class_sessions add column repeat_id uuid references public.class_repeats(id) on delete set null;
alter table public.class_sessions add column occurrence_at timestamptz;
alter table public.class_sessions add column occurrence_section text;
create unique index class_repeat_occurrence on public.class_sessions(repeat_id, occurrence_at, occurrence_section);
create table public.skipped_class_occurrences (
  repeat_id uuid not null references public.class_repeats(id) on delete cascade,
  occurrence_at timestamptz not null,
  occurrence_section text not null,
  primary key (repeat_id, occurrence_at, occurrence_section)
);
alter table public.skipped_class_occurrences enable row level security;
revoke all on public.skipped_class_occurrences from anon, authenticated;

create function public.remember_deleted_class() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if old.repeat_id is not null then
    insert into skipped_class_occurrences values(old.repeat_id,old.occurrence_at,old.occurrence_section) on conflict do nothing;
  end if;
  return old;
end $$;
create trigger remember_deleted_class before delete on public.class_sessions for each row execute function public.remember_deleted_class();

create function public.refresh_class_schedule() returns void language plpgsql security definer set search_path=public as $$
declare today date := (now() at time zone 'Asia/Manila')::date;
begin
  -- Serialize materialization and timetable mutations, including row deletions.
  perform pg_advisory_xact_lock(120412);
  insert into class_sessions(teacher_id,subject_id,grade_level,section,started_at,scheduled_end_at,late_after_minutes,repeat_id,occurrence_at,occurrence_section)
  select r.teacher_id,r.subject_id,r.grade_level,section.label,slot.starts,slot.starts+r.session_length,r.late_minutes,r.id,slot.starts,section.label
  from class_repeats r
  join subjects s on s.id=r.subject_id and s.active
  join profiles p on p.id=r.teacher_id and p.role in ('Admin','Teacher')
  cross join generate_series(0,13) day(offset_days)
  cross join lateral (
    select (greatest(today-1,(r.first_start at time zone 'Asia/Manila')::date)+day.offset_days+(r.first_start at time zone 'Asia/Manila')::time) at time zone 'Asia/Manila' as starts
  ) slot
  cross join unnest(r.sections) section(label)
  where r.stopped_at is null and slot.starts>=r.first_start
    and extract(isodow from slot.starts at time zone 'Asia/Manila')::integer=any(r.weekdays)
    and not exists(select 1 from skipped_class_occurrences x where x.repeat_id=r.id and x.occurrence_at=slot.starts and x.occurrence_section=section.label)
  on conflict (repeat_id,occurrence_at,occurrence_section) do nothing;
end $$;
revoke all on function public.refresh_class_schedule() from public,anon,authenticated;
grant execute on function public.refresh_class_schedule() to service_role;

create function public.save_class_schedule(
  teacher uuid, subject uuid, grade text, sections text[], starts_at timestamptz,
  ends_at timestamptz, late_minutes integer, weekdays integer[], target uuid default null
) returns uuid[] language plpgsql security definer set search_path=public as $$
declare
  staff_role app_role := current_user_role();
  previous class_sessions;
  labels text[];
  created uuid[];
  rule_id uuid;
  local_start timestamp := starts_at at time zone 'Asia/Manila';
  local_minutes numeric := extract(epoch from local_start::time);
  length_seconds numeric := extract(epoch from ends_at-starts_at);
begin
  if staff_role is null or staff_role not in ('Admin','Teacher') or (staff_role='Teacher' and teacher is distinct from auth.uid()) then
    raise exception 'You cannot manage this teacher’s schedule' using errcode='42501';
  end if;
  if not exists(select 1 from profiles where id=teacher and role in ('Admin','Teacher'))
    or not exists(select 1 from subjects where id=subject and active) then raise exception 'Choose a valid teacher and subject'; end if;
  if grade is null or (grade<>'' and grade !~ '^GRADE (7|8|9|10|11|12)$')
    or starts_at is null or ends_at is null or ends_at<=starts_at
    or coalesce(late_minutes,-1) not between 0 and 240
    or weekdays is null or exists(select 1 from unnest(weekdays) day(n) where n is null or n not between 1 and 7)
    or (cardinality(weekdays)>0 and length_seconds>=86400) then raise exception 'Choose valid class times and weekdays'; end if;
  select case when grade='' then array[''] else array(select distinct trim(x) from unnest(sections) x where trim(x)<>'') end into labels;
  if cardinality(labels) not between 1 and 40 then raise exception 'Choose at least one section'; end if;

  perform pg_advisory_xact_lock(120412);
  if target is not null then
    select * into previous from class_sessions where id=target for update;
    if not found then raise exception 'Session no longer exists'; end if;
    if staff_role='Teacher' and previous.teacher_id<>auth.uid() then raise exception 'This session belongs to another teacher' using errcode='42501'; end if;
    if cardinality(labels)<>1 or cardinality(weekdays)>0 then raise exception 'Edit one occurrence at a time'; end if;
    if previous.ended_at is not null or (previous.scheduled_end_at is not null and previous.scheduled_end_at<=now()) then
      raise exception 'This session has already ended';
    end if;
    if date_trunc('minute',starts_at)=date_trunc('minute',previous.started_at) then
      starts_at := previous.started_at;
    end if;
    if ends_at<=greatest(starts_at,now()) or (starts_at<>previous.started_at and starts_at<now()-interval '5 minutes') then
      raise exception 'Choose a future end time and keep the existing start or choose a new upcoming start';
    end if;
    if exists(select 1 from attendance_logs where session_id=target) and
      (previous.subject_id<>subject or previous.grade_level<>grade or previous.section<>labels[1]) then
      raise exception 'This session has attendance. Its subject and audience must stay the same.';
    end if;
  elsif starts_at<now()-interval '5 minutes' or ends_at<=now() then
    raise exception 'Choose a start and end time for an upcoming class';
  end if;

  if staff_role='Teacher' and (target is null or previous.subject_id<>subject or previous.grade_level<>grade or previous.section<>labels[1])
    and (not exists(select 1 from teacher_assignments a where a.teacher_id=teacher and a.subject_id=subject)
      or (grade<>'' and exists(select 1 from unnest(labels) section(label) where not exists(
        select 1 from teacher_assignments a where a.teacher_id=teacher and a.subject_id=subject and a.grade_level=grade and a.section=section.label
      )))) then raise exception 'Choose your assigned subject and sections' using errcode='42501'; end if;
  if staff_role='Admin' and grade<>'' and exists(select 1 from unnest(labels) section(label) where not exists(
    select 1 from school_choices c where c.kind='section' and c.grade=save_class_schedule.grade and c.label=section.label and c.active
  ) and not (target is not null and previous.grade_level=grade and previous.section=section.label)) then raise exception 'Choose sections from this grade'; end if;

  if cardinality(weekdays)=0 then
    if exists(select 1 from class_sessions c where c.teacher_id=teacher and c.id is distinct from target
      and c.ended_at is null and c.started_at<ends_at and coalesce(c.scheduled_end_at,'infinity')>starts_at
      and not (target is not null and c.subject_id=subject and c.started_at=starts_at and c.scheduled_end_at=ends_at
        and c.grade_level=grade and c.section<>labels[1] and c.started_at=previous.started_at
        and c.scheduled_end_at=previous.scheduled_end_at and c.teacher_id=previous.teacher_id)) then
      raise exception 'This teacher already has a class at that time' using errcode='23P01';
    end if;
    if exists(select 1 from class_repeats r
      cross join lateral generate_series((starts_at at time zone 'Asia/Manila')::date-1,(ends_at at time zone 'Asia/Manila')::date,'1 day') d(day)
      cross join lateral (select (d.day::date+(r.first_start at time zone 'Asia/Manila')::time) at time zone 'Asia/Manila' as starts) slot
      where r.teacher_id=teacher and r.stopped_at is null and slot.starts>=r.first_start
        and extract(isodow from d.day)::integer=any(r.weekdays)
        and slot.starts<ends_at and slot.starts+r.session_length>starts_at
        and not (target is not null and r.id=previous.repeat_id and slot.starts=previous.occurrence_at)) then
      raise exception 'This overlaps a weekly class' using errcode='23P01';
    end if;
    if target is not null then
      update class_sessions set teacher_id=teacher,subject_id=subject,grade_level=grade,section=labels[1],
        started_at=starts_at,scheduled_end_at=ends_at,late_after_minutes=late_minutes where id=target;
      return array[target];
    end if;
    with inserted as (
      insert into class_sessions(teacher_id,subject_id,grade_level,section,started_at,scheduled_end_at,late_after_minutes)
      select teacher,subject,grade,label,starts_at,ends_at,late_minutes from unnest(labels) label returning id
    ) select array_agg(id) into created from inserted;
    return created;
  end if;

  -- Compare weekly windows on a circular week, including classes crossing midnight.
  if exists(select 1 from class_repeats r cross join unnest(r.weekdays) old_day(n)
    cross join unnest(save_class_schedule.weekdays) new_day(n) cross join generate_series(-1,1) shift(n)
    cross join lateral (select (old_day.n-new_day.n+7*shift.n)*86400
      +extract(epoch from (r.first_start at time zone 'Asia/Manila')::time)-local_minutes as delta) gap
    where r.teacher_id=teacher and r.stopped_at is null and gap.delta<length_seconds
      and gap.delta+extract(epoch from r.session_length)>0) then
    raise exception 'This teacher already has a weekly class at that time' using errcode='23P01';
  end if;
  if exists(select 1 from class_sessions c
    cross join lateral generate_series((c.started_at at time zone 'Asia/Manila')::date-1,
      (coalesce(c.scheduled_end_at,c.started_at) at time zone 'Asia/Manila')::date,'1 day') d(day)
    cross join lateral (select (d.day::date+local_start::time) at time zone 'Asia/Manila' as starts) slot
    where c.teacher_id=teacher and c.ended_at is null and coalesce(c.scheduled_end_at,'infinity')>starts_at
      and slot.starts>=starts_at and extract(isodow from d.day)::integer=any(weekdays)
      and slot.starts<coalesce(c.scheduled_end_at,'infinity') and slot.starts+(ends_at-starts_at)>c.started_at) then
    raise exception 'This weekly schedule overlaps an existing session' using errcode='23P01';
  end if;
  insert into class_repeats(teacher_id,subject_id,grade_level,sections,first_start,session_length,weekdays,late_minutes)
    values(teacher,subject,grade,labels,starts_at,ends_at-starts_at,weekdays,late_minutes) returning id into rule_id;
  perform refresh_class_schedule();
  return coalesce((select array_agg(id order by started_at,section) from class_sessions where repeat_id=rule_id),'{}');
end $$;
revoke all on function public.save_class_schedule(uuid,uuid,text,text[],timestamptz,timestamptz,integer,integer[],uuid) from public,anon;
grant execute on function public.save_class_schedule(uuid,uuid,text,text[],timestamptz,timestamptz,integer,integer[],uuid) to authenticated;

create function public.manage_class_sessions(ids uuid[], action text) returns void language plpgsql security definer set search_path=public as $$
declare role_value app_role := current_user_role(); repeats uuid[];
begin
  if coalesce(cardinality(ids),0) not between 1 and 500 or action not in ('delete','end','stop-repeat') then raise exception 'Choose sessions and a valid action'; end if;
  if role_value is distinct from 'Admin' and (role_value is distinct from 'Teacher'
    or exists(select 1 from class_sessions where id=any(ids) and teacher_id<>auth.uid())) then raise exception 'Access denied' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(120412);
  if action='delete' then
    delete from class_sessions where id=any(ids) and (role_value='Admin' or teacher_id=auth.uid());
  elsif action='end' then
    update class_sessions set ended_at=now() where id=any(ids) and ended_at is null and (role_value='Admin' or teacher_id=auth.uid());
  else
    select array_agg(distinct repeat_id) into repeats from class_sessions where id=any(ids) and repeat_id is not null;
    update class_repeats set stopped_at=now() where stopped_at is null and (role_value='Admin' or teacher_id=auth.uid())
      and id=any(repeats);
    delete from class_sessions c using class_repeats r where r.id=c.repeat_id and r.id=any(repeats) and r.stopped_at is not null and c.started_at>=r.stopped_at
      and (role_value='Admin' or r.teacher_id=auth.uid());
  end if;
end $$;
revoke all on function public.manage_class_sessions(uuid[],text) from public,anon;
grant execute on function public.manage_class_sessions(uuid[],text) to authenticated;
revoke update,delete on public.class_sessions from authenticated;
revoke execute on function public.schedule_classes(uuid,text,text[],timestamptz,timestamptz,integer,integer) from authenticated;

create or replace function public.validate_attendance_session() returns trigger language plpgsql security definer set search_path=public as $$
declare person students; lesson class_sessions;
begin
  select * into person from students where id=new.student_id;
  if person.role='Student' then
    if upper(new.class_grade_level) is distinct from upper(person.grade_level)
      or upper(new.class_section) is distinct from upper(person.section) then raise exception 'Class section does not match this student'; end if;
    if not exists(select 1 from subjects where id=new.subject_id and active) then raise exception 'Choose an official subject'; end if;
  end if;
  if new.session_id is not null then
    select * into lesson from class_sessions where id=new.session_id for share;
    if not found or lesson.subject_id is distinct from new.subject_id then raise exception 'Choose an existing class session'; end if;
    if (person.role='Guest' and lesson.grade_level<>'') or (person.role='Student' and lesson.grade_level<>''
      and (upper(lesson.grade_level) is distinct from upper(person.grade_level) or upper(lesson.section) is distinct from upper(person.section))) then
      raise exception 'Class session does not match this student';
    end if;
    new.status := case when now()>lesson.started_at+make_interval(mins=>lesson.late_after_minutes) then 'Late' else 'Present' end;
  else
    new.status := 'Present';
  end if;
  return new;
end $$;

create policy "Teachers read attendance for own sessions" on public.attendance_logs for select to authenticated
  using(current_user_role()='Teacher' and exists(select 1 from class_sessions c where c.id=session_id and c.teacher_id=auth.uid()));

drop policy if exists "Staff read students" on public.students;
create policy "Staff read relevant attendees" on public.students for select to authenticated using (
  current_user_role()='Admin' or (current_user_role()='Teacher' and (
    exists(select 1 from teacher_assignments a where a.teacher_id=auth.uid() and a.grade_level=students.grade_level and a.section=students.section)
    or exists(select 1 from class_sessions c where c.teacher_id=auth.uid() and c.grade_level<>'' and c.grade_level=students.grade_level and c.section=students.section)
    or exists(select 1 from attendance_logs a join class_sessions c on c.id=a.session_id where c.teacher_id=auth.uid() and a.student_id=students.id)
  ))
);

create function public.record_visitor_visit(
  submission uuid, visitor_role text, visitor_name text, organization text,
  child text, child_grade text, child_section text, selected_session uuid, duration integer
) returns jsonb language plpgsql security definer set search_path=public as $$
declare person_id uuid; recorded jsonb; lesson class_sessions;
begin
  if visitor_role not in ('Teacher','Parent','Guest') or nullif(trim(visitor_name),'') is null
    or (visitor_role='Parent' and (nullif(trim(child),'') is null or nullif(trim(child_grade),'') is null or nullif(trim(child_section),'') is null))
    or (visitor_role='Guest' and nullif(trim(organization),'') is null) then raise exception 'Complete the visit details'; end if;
  if selected_session is not null then
    select * into lesson from class_sessions where id=selected_session and grade_level='' for share;
    if visitor_role<>'Guest' or not found then raise exception 'Choose a session open to all attendees'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(submission::text,2));
  select jsonb_build_object('recordedAt',scanned_at,'status',status) into recorded from attendance_logs where submission_key=submission;
  if found then return recorded; end if;
  insert into students(student_number,full_name,role,course,year_level,qr_registered)
    values('VISITOR-'||submission::text,visitor_name,visitor_role,coalesce(nullif(organization,''),nullif(child_section,''),'N/A'),coalesce(nullif(child_grade,''),'N/A'),false)
    returning id into person_id;
  insert into attendance_logs(student_id,subject_id,session_id,child_name,class_grade_level,class_section,submission_key,duration_ms)
    values(person_id,lesson.subject_id,selected_session,nullif(child,''),nullif(child_grade,''),nullif(child_section,''),submission,duration)
    returning jsonb_build_object('recordedAt',scanned_at,'status',status) into recorded;
  return recorded;
end $$;
revoke all on function public.record_visitor_visit(uuid,text,text,text,text,text,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.record_visitor_visit(uuid,text,text,text,text,text,text,uuid,integer) to service_role;

create table public.teacher_requests (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  grade text not null default '',
  section text not null default '',
  message text not null check (length(trim(message)) between 1 and 1000),
  status text not null default 'Pending' check(status in ('Pending','Approved','Declined')),
  response text,
  created_at timestamptz not null default now()
);
alter table public.teacher_requests enable row level security;
revoke all on public.teacher_requests from anon,authenticated;
grant select on public.teacher_requests to authenticated;
create policy "Staff read appropriate requests" on public.teacher_requests for select to authenticated
  using(current_user_role()='Admin' or (current_user_role()='Teacher' and teacher_id=auth.uid()));

create function public.submit_teacher_request(subject uuid, request_grade text, request_section text, details text) returns uuid
language plpgsql security definer set search_path=public as $$
declare request_id uuid;
begin
  if current_user_role() is distinct from 'Teacher' then raise exception 'Teacher access required' using errcode='42501'; end if;
  if subject is not null and (not exists(select 1 from subjects where id=subject and active) or not exists(
    select 1 from school_choices where kind='section' and active and grade=request_grade and label=request_section
  )) then raise exception 'Choose an official subject, grade and section'; end if;
  insert into teacher_requests(teacher_id,subject_id,grade,section,message)
    values(auth.uid(),subject,coalesce(request_grade,''),coalesce(request_section,''),trim(details)) returning id into request_id;
  return request_id;
end $$;
revoke all on function public.submit_teacher_request(uuid,text,text,text) from public,anon;
grant execute on function public.submit_teacher_request(uuid,text,text,text) to authenticated;

create function public.review_teacher_request(target uuid, decision text, reply text) returns void
language plpgsql security definer set search_path=public as $$
declare item teacher_requests;
begin
  if current_user_role() is distinct from 'Admin' then raise exception 'Admin required' using errcode='42501'; end if;
  if decision not in ('Approved','Declined') then raise exception 'Choose a decision'; end if;
  select * into item from teacher_requests where id=target and status='Pending' for update;
  if not found then raise exception 'This request has already been reviewed or deleted'; end if;
  if decision='Approved' and item.subject_id is not null then
    if not exists(select 1 from subjects where id=item.subject_id and active) or
      not exists(select 1 from profiles where id=item.teacher_id and role='Teacher') then raise exception 'The teacher or subject is no longer available'; end if;
    insert into teacher_assignments(teacher_id,subject_id,grade_level,section)
    values(item.teacher_id,item.subject_id,item.grade,item.section) on conflict do nothing;
  end if;
  update teacher_requests set status=decision,response=nullif(trim(reply),'') where id=target;
end $$;
revoke all on function public.review_teacher_request(uuid,text,text) from public,anon;
grant execute on function public.review_teacher_request(uuid,text,text) to authenticated;

create function public.delete_record_rows(kind text, ids uuid[]) returns void
language plpgsql security definer set search_path=public as $$
begin
  if current_user_role() is distinct from 'Admin' then raise exception 'Admin required' using errcode='42501'; end if;
  if coalesce(cardinality(ids),0) not between 1 and 500 then raise exception 'Select up to 500 rows'; end if;
  case kind
    when 'students' then delete from students where id=any(ids) and role='Student' and qr_registered;
    when 'equipment' then
      perform 1 from equipment where id=any(ids) order by id for update;
      if exists(select 1 from borrowing_logs where equipment_id=any(ids) and returned_at is null) then
        raise exception 'Return checked-out equipment before deleting it';
      end if;
      delete from equipment where id=any(ids);
    when 'subjects' then update subjects set active=false where id=any(ids);
    when 'choices' then update school_choices set active=false where id=any(ids);
    when 'attendance' then delete from attendance_logs where id=any(ids);
    when 'loans' then
      perform 1 from equipment where id in(select equipment_id from borrowing_logs where id=any(ids) and returned_at is null) order by id for update;
      delete from borrowing_logs where id=any(ids) and returned_at is null;
    when 'returns' then delete from borrowing_logs where id=any(ids) and returned_at is not null;
    when 'timing-attendance' then update attendance_logs set duration_ms=null where id=any(ids);
    when 'timing-borrowing' then update borrowing_logs set borrow_duration_ms=null where id=any(ids);
    when 'timing-return' then update borrowing_logs set return_duration_ms=null where id=any(ids);
    when 'requests' then delete from teacher_requests where id=any(ids);
    else raise exception 'This list does not support deletion';
  end case;
end $$;
revoke all on function public.delete_record_rows(text,uuid[]) from public,anon;
grant execute on function public.delete_record_rows(text,uuid[]) to authenticated;
revoke delete on public.equipment from authenticated;
revoke delete on public.students from authenticated;

create index if not exists attendance_recent_page on public.attendance_logs(scanned_at desc,id desc);
create function public.page_attendance_records(
  search_text text, role_filter text, subject_filter uuid, from_day date, to_day date, start_row integer, page_size integer
) returns jsonb language plpgsql stable set search_path=public as $$
declare result jsonb;
begin
  if current_user_role() is null or current_user_role() not in ('Admin','Teacher') then
    raise exception 'Staff access required' using errcode='42501';
  end if;
  with filtered as not materialized (
    select a.id,a.scanned_at,a.status,a.child_name,a.class_grade_level,a.class_section,
      case when s.id is not null then jsonb_build_object('id',s.id,'code',s.code,'name',s.name) end as subject,
      case when st.id is not null then jsonb_build_object('full_name',st.full_name,'student_number',case when st.role='Student' then st.student_number end,
        'role',st.role,'grade_level',st.grade_level,'section',st.section,'strand',st.strand,'course',st.course) end as student
    from attendance_logs a left join students st on st.id=a.student_id left join subjects s on s.id=a.subject_id
    where (nullif(role_filter,'') is null or st.role=role_filter)
      and (subject_filter is null or a.subject_id=subject_filter)
      and (from_day is null or a.scanned_at>=from_day::timestamp at time zone 'Asia/Manila')
      and (to_day is null or a.scanned_at<(to_day+1)::timestamp at time zone 'Asia/Manila')
      and not exists(select 1 from regexp_split_to_table(lower(trim(coalesce(search_text,''))),'\s+') term(word)
        where term.word<>'' and strpos(lower(concat_ws(' ',st.full_name,case when st.role='Student' then st.student_number end,
          st.role,a.child_name,st.course,a.class_grade_level,a.class_section,st.strand,s.name,s.code)),term.word)=0)
  ), page as (
    select * from filtered order by scanned_at desc,id desc
    offset greatest(coalesce(start_row,0),0) limit least(greatest(coalesce(page_size,5),1),250)
  )
  select jsonb_build_object('total',(select count(*) from filtered),
    'rows',coalesce((select jsonb_agg(to_jsonb(page) order by scanned_at desc,id desc) from page),'[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.page_attendance_records(text,text,uuid,date,date,integer,integer) from public,anon;
grant execute on function public.page_attendance_records(text,text,uuid,date,date,integer,integer) to authenticated;

commit;
