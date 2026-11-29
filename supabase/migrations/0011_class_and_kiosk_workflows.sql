begin;

drop index if exists public.one_open_session_per_teacher;
create index if not exists class_sessions_teacher_window on public.class_sessions(teacher_id, started_at) where ended_at is null;
revoke insert on public.class_sessions from authenticated;

create or replace function public.schedule_classes(
  subject uuid, grade text, sections text[], starts_at timestamptz,
  ends_at timestamptz, late_minutes integer, occurrences integer
) returns uuid[] language plpgsql security definer set search_path = public as $$
declare
  staff_id uuid := auth.uid();
  staff_role app_role := current_user_role();
  session_ids uuid[];
begin
  if staff_id is null or staff_role is null or staff_role not in ('Admin', 'Teacher') then
    raise exception 'Staff access required' using errcode = '42501';
  end if;
  if grade is null or grade !~ '^GRADE (7|8|9|10|11|12)$'
     or coalesce(cardinality(sections),0) not between 1 and 40
     or coalesce(late_minutes,-1) not between 0 and 240
     or coalesce(occurrences,0) not between 1 and 53
     or starts_at is null or ends_at is null or starts_at < now() - interval '5 minutes'
     or ends_at <= greatest(starts_at,now()) or (occurrences > 1 and ends_at - starts_at >= interval '7 days') then
    raise exception 'Choose valid sections, class times, and repeat settings';
  end if;
  if not exists (select 1 from subjects where id = subject and active) then
    raise exception 'Choose an official subject';
  end if;
  if exists (
    select 1 from unnest(sections) as selected(section_name)
    where section_name is null or not exists (
      select 1 from school_choices c where c.kind = 'section' and c.active and c.grade = schedule_classes.grade and c.label = section_name
    ) and not (staff_role = 'Teacher' and exists (
      select 1 from teacher_assignments a where a.teacher_id = staff_id and a.grade_level = grade and a.section = section_name and a.subject_id = subject
    ))
  ) then raise exception 'Choose a section for this grade'; end if;
  if staff_role = 'Teacher' and exists (
    select 1 from unnest(sections) as selected(section_name)
    where not exists (select 1 from teacher_assignments a
      where a.teacher_id = staff_id and a.subject_id = subject and a.grade_level = grade and a.section = section_name)
  ) then raise exception 'You are not assigned to one or more selected sections' using errcode = '42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended(staff_id::text, 0));
  if exists (
    select 1 from class_sessions c cross join generate_series(0, occurrences - 1) as week(n)
    where c.teacher_id = staff_id and c.ended_at is null
      and c.started_at < ends_at + week.n * interval '168 hours'
      and coalesce(c.scheduled_end_at,'infinity') > starts_at + week.n * interval '168 hours'
  ) then raise exception 'One of these dates overlaps another class on your schedule' using errcode = '23P01'; end if;

  with created as (
    insert into class_sessions (teacher_id,subject_id,grade_level,section,started_at,scheduled_end_at,late_after_minutes)
    select staff_id,subject,grade,selected.section_name,starts_at + week.n * interval '168 hours',
      ends_at + week.n * interval '168 hours',late_minutes
    from (select distinct unnest(sections) as section_name) selected
    cross join generate_series(0, occurrences - 1) as week(n)
    returning id, started_at, section
  ) select array_agg(id order by started_at,section) into session_ids from created;
  return session_ids;
end $$;
revoke all on function public.schedule_classes(uuid,text,text[],timestamptz,timestamptz,integer,integer) from public,anon;
grant execute on function public.schedule_classes(uuid,text,text[],timestamptz,timestamptz,integer,integer) to authenticated;

create or replace function public.save_registered_students(records jsonb) returns void language plpgsql security definer set search_path=public as $$
declare item jsonb;
begin
  if current_user_role() is distinct from 'Admin' then raise exception 'Admin required'; end if;
  if jsonb_typeof(records)<>'array' or jsonb_array_length(records) not between 1 and 500 then raise exception 'Supply 1 to 500 students'; end if;
  for item in select * from jsonb_array_elements(records) loop
    if coalesce(item->>'status','') not in ('Active','Inactive') then raise exception 'Choose Active or Inactive'; end if;
    update students set full_name=upper(trim(coalesce(item->>'name',full_name))),
      student_number=trim(coalesce(item->>'studentNumber',student_number)),
      grade_level=item->>'grade',year_level=item->>'grade',section=upper(trim(item->>'section')),
      course=upper(trim(item->>'section')),strand=nullif(upper(trim(item->>'strand')),''),status=item->>'status',
      phone=case when item?'phone' then nullif(trim(item->>'phone'),'') else phone end,
      email=case when item?'email' then nullif(trim(item->>'email'),'') else email end,
      facebook=case when item?'facebook' then nullif(trim(item->>'facebook'),'') else facebook end
    where id=(item->>'id')::uuid and qr_registered and role='Student';
    if not found then raise exception 'Student registration no longer exists'; end if;
  end loop;
end $$;

create or replace function public.validate_attendance_session() returns trigger language plpgsql security definer set search_path=public as $$
declare pupil public.students; lesson public.class_sessions;
begin
  select * into pupil from students where id=new.student_id;
  if pupil.role='Student' then
    if upper(new.class_grade_level) is distinct from upper(pupil.grade_level)
      or upper(new.class_section) is distinct from upper(pupil.section) then
      raise exception 'Class section does not match this student';
    end if;
    if new.session_id is null then
      if not exists (select 1 from subjects where id=new.subject_id and active) then raise exception 'Choose an official subject'; end if;
      new.status := 'Present';
    else
      select * into lesson from class_sessions where id=new.session_id for share;
      if not found then raise exception 'Choose an existing class session'; end if;
      if lesson.subject_id is distinct from new.subject_id or upper(lesson.grade_level) is distinct from upper(pupil.grade_level)
        or upper(lesson.section) is distinct from upper(pupil.section) then raise exception 'Class session does not match this student'; end if;
      new.status := case when now() > lesson.started_at + make_interval(mins=>lesson.late_after_minutes) then 'Late' else 'Present' end;
    end if;
  end if;
  return new;
end $$;

create or replace function public.borrow_as_guest(
  submission uuid, guest_name text, organization text, asset text, due date,
  phone text, email text, facebook text, approval uuid, duration integer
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
  insert into students (student_number,full_name,role,course,year_level,qr_registered)
    values ('GUEST-'||submission::text,upper(trim(guest_name)),'Guest',upper(trim(organization)),'N/A',false)
    returning id into guest_id;
  insert into borrowing_logs (student_id,equipment_id,recorded_by,due_at,contact_phone,contact_email,contact_facebook,borrow_duration_ms)
    values (guest_id,device.id,approver,due,phone,email,facebook,duration);
  update equipment set status='Borrowed' where id=device.id;
end $$;
revoke all on function public.borrow_as_guest(uuid,text,text,text,date,text,text,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.borrow_as_guest(uuid,text,text,text,date,text,text,text,uuid,integer) to service_role;

commit;
