-- Apply after 0015. Adds:
--   * staff_login_codes.token_enc: a sealed copy of each new staff sign-in QR so an administrator can show it again
--     (the key comes from the server, see lib/staff-sign-in.ts; QR codes made before this update must be recreated once)
--   * strand is optional for every grade level
--   * guests can be recorded with a grade/level and section (used for "Student from another school")
begin;

alter table public.staff_login_codes add column if not exists token_enc text;

create or replace function public.validate_student_details() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.role='Student' and new.qr_registered then
   if new.student_number !~ '^[0-9]{12}$' then raise exception 'LRN must contain exactly 12 digits'; end if;
   if new.full_name !~ '^[[:alpha:]][[:alpha:][:space:].’''-]*$' then raise exception 'Name must contain letters, not numbers'; end if;
   if coalesce(new.grade_level,'') !~ '^GRADE (7|8|9|10|11|12)$' or trim(coalesce(new.section,''))='' then raise exception 'Grade and section are required'; end if;
   if trim(coalesce(new.facebook,''))<>'' and new.facebook !~ '^https://(www\.|m\.)?facebook\.com/[^[:space:]]+' then raise exception 'Use a Facebook profile link'; end if;
   new.full_name:=upper(trim(new.full_name)); new.section:=upper(trim(new.section)); new.strand:=nullif(upper(trim(new.strand)),'');
   if tg_op='INSERT' or new.grade_level is distinct from old.grade_level or new.section is distinct from old.section then perform capture_academic_choice('section',new.grade_level,new.section); end if;
   if new.strand is not null and (tg_op='INSERT' or new.strand is distinct from old.strand) then perform capture_academic_choice('strand','',new.strand); end if;
 end if;
 return new;
end $$;

drop function if exists public.record_visitor_visit(uuid,text,text,text,text,text,text,uuid,integer,text,text);
drop function if exists public.borrow_as_guest(uuid,text,text,text,date,text,text,text,uuid,integer,text,text);

create function public.record_visitor_visit(
  submission uuid, visitor_role text, visitor_name text, organization text,
  child text, child_grade text, child_section text, selected_session uuid, duration integer, guest_kind text default 'Other visitor', guest_lrn text default null,
  guest_grade text default null, guest_section text default null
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
  insert into students(student_number,full_name,role,course,year_level,qr_registered,visitor_kind,visitor_lrn,grade_level,section)
    values('VISITOR-'||submission::text,visitor_name,visitor_role,coalesce(nullif(organization,''),nullif(child_section,''),'N/A'),coalesce(nullif(child_grade,''),'N/A'),false,case when visitor_role='Guest' then guest_kind end,case when visitor_role='Guest' then nullif(guest_lrn,'') end,case when visitor_role='Guest' then nullif(upper(trim(guest_grade)),'') end,case when visitor_role='Guest' then nullif(upper(trim(guest_section)),'') end)
    returning id into person_id;
  insert into attendance_logs(student_id,subject_id,session_id,child_name,class_grade_level,class_section,submission_key,duration_ms)
    values(person_id,lesson.subject_id,selected_session,nullif(child,''),nullif(child_grade,''),nullif(child_section,''),submission,duration)
    returning jsonb_build_object('recordedAt',scanned_at,'status',status) into recorded;
  return recorded;
end $$;
revoke all on function public.record_visitor_visit(uuid,text,text,text,text,text,text,uuid,integer,text,text,text,text) from public,anon,authenticated;
grant execute on function public.record_visitor_visit(uuid,text,text,text,text,text,text,uuid,integer,text,text,text,text) to service_role;

create or replace function public.borrow_as_guest(
  submission uuid, guest_name text, organization text, asset text, due date,
  phone text, email text, facebook text, approval uuid, duration integer, guest_kind text default 'Other visitor', guest_lrn text default null,
  guest_grade text default null, guest_section text default null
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
  insert into students (student_number,full_name,role,course,year_level,qr_registered,visitor_kind,visitor_lrn,grade_level,section)
    values ('GUEST-'||submission::text,upper(trim(guest_name)),'Guest',upper(trim(organization)),'N/A',false,guest_kind,nullif(guest_lrn,''),nullif(upper(trim(guest_grade)),''),nullif(upper(trim(guest_section)),''))
    returning id into guest_id;
  insert into borrowing_logs (student_id,equipment_id,recorded_by,due_at,contact_phone,contact_email,contact_facebook,borrow_duration_ms)
    values (guest_id,device.id,approver,due,phone,email,facebook,duration);
  update equipment set status='Borrowed' where id=device.id;
end $$;
revoke all on function public.borrow_as_guest(uuid,text,text,text,date,text,text,text,uuid,integer,text,text,text,text) from public,anon,authenticated;
grant execute on function public.borrow_as_guest(uuid,text,text,text,date,text,text,text,uuid,integer,text,text,text,text) to service_role;

commit;
