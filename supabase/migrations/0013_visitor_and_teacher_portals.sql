begin;

-- All session writes go through the schedule RPCs, including overlap and assignment checks.
revoke insert on public.class_sessions from authenticated;

alter table public.teacher_requests add column reviewed_by uuid references public.profiles(id) on delete set null,
  add column reviewer_name text, add column reviewed_at timestamptz;
alter table public.students add column visitor_kind text, add column visitor_lrn text,
  add constraint visitor_kind_valid check (visitor_kind is null or (role='Guest' and visitor_kind in
    ('Parent','Student from another school','Visiting teacher','Other visitor'))),
  add constraint visitor_lrn_valid check (case when visitor_kind='Student from another school'
    then visitor_lrn is not null and visitor_lrn ~ '^[0-9]{12}$' else visitor_lrn is null end);

-- Only organization labels are exposed through the kiosk suggestions endpoint.
create table public.guest_organizations (name text primary key);
alter table public.guest_organizations enable row level security;
revoke all on public.guest_organizations from public,anon,authenticated;
grant select on public.guest_organizations to service_role;
create function public.remember_guest_organization() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  new.course := upper(regexp_replace(trim(new.course),'[[:space:]]+',' ','g'));
  if length(new.course) not between 1 and 150 then raise exception 'Enter a school or organization'; end if;
  insert into guest_organizations(name) values(new.course) on conflict do nothing;
  return new;
end $$;
revoke all on function public.remember_guest_organization() from public,anon,authenticated;
create trigger remember_guest_organization before insert or update of course on public.students
  for each row when(new.role='Guest') execute function public.remember_guest_organization();
insert into public.guest_organizations(name) select distinct upper(regexp_replace(trim(course),'[[:space:]]+',' ','g'))
  from public.students where role='Guest' and length(trim(course)) between 1 and 150 on conflict do nothing;

drop function public.record_visitor_visit(uuid,text,text,text,text,text,text,uuid,integer);
drop function public.borrow_as_guest(uuid,text,text,text,date,text,text,text,uuid,integer);
drop function public.page_attendance_records(text,text,uuid,date,date,integer,integer);

create function public.record_visitor_visit(
  submission uuid, visitor_role text, visitor_name text, organization text,
  child text, child_grade text, child_section text, selected_session uuid, duration integer, guest_kind text default 'Other visitor', guest_lrn text default null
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
  insert into students(student_number,full_name,role,course,year_level,qr_registered,visitor_kind,visitor_lrn)
    values('VISITOR-'||submission::text,visitor_name,visitor_role,coalesce(nullif(organization,''),nullif(child_section,''),'N/A'),coalesce(nullif(child_grade,''),'N/A'),false,case when visitor_role='Guest' then guest_kind end,case when visitor_role='Guest' then nullif(guest_lrn,'') end)
    returning id into person_id;
  insert into attendance_logs(student_id,subject_id,session_id,child_name,class_grade_level,class_section,submission_key,duration_ms)
    values(person_id,lesson.subject_id,selected_session,nullif(child,''),nullif(child_grade,''),nullif(child_section,''),submission,duration)
    returning jsonb_build_object('recordedAt',scanned_at,'status',status) into recorded;
  return recorded;
end $$;
revoke all on function public.record_visitor_visit(uuid,text,text,text,text,text,text,uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.record_visitor_visit(uuid,text,text,text,text,text,text,uuid,integer,text,text) to service_role;

create or replace function public.borrow_as_guest(
  submission uuid, guest_name text, organization text, asset text, due date,
  phone text, email text, facebook text, approval uuid, duration integer, guest_kind text default 'Other visitor', guest_lrn text default null
) returns void language plpgsql security definer set search_path=public as $$
declare approver uuid; device public.equipment; guest_id uuid;
begin
  select id into approver from profiles where approval_code=approval and role='Admin' for share;
  if not found then raise exception 'Administrator approval is required'; end if;
  if due is null or due < (now() at time zone 'Asia/Manila')::date then raise exception 'Invalid return date'; end if;
  if coalesce(trim(guest_name),'') !~ '^[[:alpha:]][[:alpha:][:space:].’''-]*$'
     or coalesce(trim(organization),'') = '' or num_nonnulls(nullif(phone,''),nullif(email,''),nullif(facebook,'')) < 2 then
    raise exception 'Complete guest and contact details';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(submission::text, 1));
  if exists (select 1 from students where student_number='GUEST-'||submission::text and role='Guest') then return; end if;
  select * into device from equipment where asset_code=asset for update;
  if not found or device.status <> 'Available' then raise exception 'Device unavailable'; end if;
  insert into students (student_number,full_name,role,course,year_level,qr_registered,visitor_kind,visitor_lrn)
    values ('GUEST-'||submission::text,upper(trim(guest_name)),'Guest',upper(trim(organization)),'N/A',false,guest_kind,nullif(guest_lrn,''))
    returning id into guest_id;
  insert into borrowing_logs (student_id,equipment_id,recorded_by,due_at,contact_phone,contact_email,contact_facebook,borrow_duration_ms)
    values (guest_id,device.id,approver,due,phone,email,facebook,duration);
  update equipment set status='Borrowed' where id=device.id;
end $$;
revoke all on function public.borrow_as_guest(uuid,text,text,text,date,text,text,text,uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.borrow_as_guest(uuid,text,text,text,date,text,text,text,uuid,integer,text,text) to service_role;

create or replace function public.review_teacher_request(target uuid, decision text, reply text) returns void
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
  update teacher_requests set status=decision,reviewed_by=auth.uid(),reviewer_name=(select full_name from profiles where id=auth.uid()),reviewed_at=now(),response=nullif(trim(reply),'') where id=target;
end $$;
revoke all on function public.review_teacher_request(uuid,text,text) from public,anon;
grant execute on function public.review_teacher_request(uuid,text,text) to authenticated;

create function public.page_attendance_records(
  search_text text, role_filter text, subject_filter uuid, from_day date, to_day date, start_row integer, page_size integer, audience text default 'all'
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
        'role',st.role,'grade_level',st.grade_level,'section',st.section,'strand',st.strand,'course',st.course,'visitor_kind',st.visitor_kind,'visitor_lrn',st.visitor_lrn) end as student
    from attendance_logs a left join students st on st.id=a.student_id left join subjects s on s.id=a.subject_id
    where (audience='all' or (audience='students' and st.role='Student') or (audience='visitors' and st.role<>'Student'))
      and (nullif(role_filter,'') is null or st.role=role_filter or st.visitor_kind=role_filter)
      and (subject_filter is null or a.subject_id=subject_filter)
      and (from_day is null or a.scanned_at>=from_day::timestamp at time zone 'Asia/Manila')
      and (to_day is null or a.scanned_at<(to_day+1)::timestamp at time zone 'Asia/Manila')
      and not exists(select 1 from regexp_split_to_table(lower(trim(coalesce(search_text,''))),'\s+') term(word)
        where term.word<>'' and strpos(lower(concat_ws(' ',st.full_name,case when st.role='Student' then st.student_number end,
          st.role,st.visitor_kind,st.visitor_lrn,a.child_name,st.course,a.class_grade_level,a.class_section,st.strand,s.name,s.code)),term.word)=0)
  ), page as (
    select * from filtered order by scanned_at desc,id desc
    offset greatest(coalesce(start_row,0),0) limit least(greatest(coalesce(page_size,5),1),250)
  )
  select jsonb_build_object('total',(select count(*) from filtered),
    'rows',coalesce((select jsonb_agg(to_jsonb(page) order by scanned_at desc,id desc) from page),'[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.page_attendance_records(text,text,uuid,date,date,integer,integer,text) from public,anon;
grant execute on function public.page_attendance_records(text,text,uuid,date,date,integer,integer,text) to authenticated;

create or replace function public.save_class_schedule(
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

  if staff_role='Teacher'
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

commit;