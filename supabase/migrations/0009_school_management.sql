-- Apply after 0008. Admin-managed choices, validation, bulk editing, and retention.
begin;
create table if not exists public.school_choices (
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('section','strand')),
 grade text not null default '', label text not null, active boolean not null default true,
 unique(kind,grade,label), check(label=upper(trim(label)) and label<>''),
 check((kind='strand' and grade='') or (kind='section' and grade ~ '^GRADE (7|8|9|10|11|12)$'))
);
alter table public.school_choices enable row level security;
drop policy if exists "Admins manage school choices" on public.school_choices;
create policy "Admins manage school choices" on public.school_choices for all to authenticated using(public.current_user_role()='Admin') with check(public.current_user_role()='Admin');
revoke all on public.school_choices from anon,authenticated;
grant select,insert,update,delete on public.school_choices to authenticated;
grant all on public.school_choices to service_role;
insert into public.school_choices(kind,grade,label)
select 'section',upper(grade_level),upper(trim(section)) from public.students where role='Student' and grade_level ~ '^GRADE (7|8|9|10|11|12)$' and trim(coalesce(section,''))<>''
union select 'section',upper(grade_level),upper(trim(section)) from public.teacher_assignments where grade_level ~ '^GRADE (7|8|9|10|11|12)$' and trim(section)<>'' on conflict do nothing;
insert into public.school_choices(kind,label)
select 'strand',upper(trim(strand)) from public.students where trim(coalesce(strand,''))<>''
union select 'strand',unnest(array['STEM','ABM','HUMSS','GAS','TVL','SPORTS','ARTS AND DESIGN']) on conflict do nothing;
create or replace function public.school_options() returns jsonb language sql security definer set search_path=public as $$
 select jsonb_build_object('sections',coalesce((select jsonb_agg(jsonb_build_object('grade',grade,'section',label) order by grade,label) from school_choices where kind='section' and active),'[]'::jsonb),
 'strands',coalesce((select jsonb_agg(label order by label) from school_choices where kind='strand' and active),'[]'::jsonb));
$$;
revoke all on function public.school_options() from public,anon,authenticated;
grant execute on function public.school_options() to service_role;

-- New choices created from admin forms remain grade-specific. Deleted choices stay retired.
create or replace function public.capture_academic_choice(kind_value text, grade_value text, label_value text) returns void language plpgsql security definer set search_path=public as $$
begin
 if trim(coalesce(label_value,''))='' then return; end if;
 insert into school_choices(kind,grade,label) values(kind_value,grade_value,upper(trim(label_value))) on conflict do nothing;
 if not exists(select 1 from school_choices where kind=kind_value and grade=grade_value and label=upper(trim(label_value)) and active) then raise exception 'This dropdown choice has been removed. Restore it in School choices first'; end if;
end $$;
revoke all on function public.capture_academic_choice(text,text,text) from public,anon,authenticated;
create or replace function public.validate_student_details() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.role='Student' and new.qr_registered then
   if new.student_number !~ '^[0-9]{12}$' then raise exception 'LRN must contain exactly 12 digits'; end if;
   if new.full_name !~ '^[[:alpha:]][[:alpha:][:space:].’''-]*$' then raise exception 'Name must contain letters, not numbers'; end if;
   if coalesce(new.grade_level,'') !~ '^GRADE (7|8|9|10|11|12)$' or trim(coalesce(new.section,''))='' then raise exception 'Grade and section are required'; end if;
   if new.grade_level in ('GRADE 11','GRADE 12') and trim(coalesce(new.strand,''))='' then raise exception 'Strand is required for Grade 11 and Grade 12'; end if;
   if trim(coalesce(new.facebook,''))<>'' and new.facebook !~ '^https://(www\.|m\.)?facebook\.com/[^[:space:]]+' then raise exception 'Use a Facebook profile link'; end if;
   new.full_name:=upper(trim(new.full_name)); new.section:=upper(trim(new.section)); new.strand:=nullif(upper(trim(new.strand)),'');
   if tg_op='INSERT' or new.grade_level is distinct from old.grade_level or new.section is distinct from old.section then perform capture_academic_choice('section',new.grade_level,new.section); end if;
   if new.strand is not null and (tg_op='INSERT' or new.strand is distinct from old.strand) then perform capture_academic_choice('strand','',new.strand); end if;
 end if;
 return new;
end $$;
drop trigger if exists validate_student_details on students;
create trigger validate_student_details before insert or update of student_number,full_name,grade_level,section,strand,facebook,qr_registered on students for each row execute function validate_student_details();
create or replace function public.capture_assignment_choice() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.grade_level !~ '^GRADE (7|8|9|10|11|12)$' or trim(new.section)='' then raise exception 'Grade and section are required'; end if;
 new.section:=upper(trim(new.section)); perform capture_academic_choice('section',new.grade_level,new.section); return new;
end $$;
drop trigger if exists capture_assignment_choice on teacher_assignments;
create trigger capture_assignment_choice before insert or update on teacher_assignments for each row execute function capture_assignment_choice();

create or replace function public.save_registered_students(records jsonb) returns void language plpgsql security definer set search_path=public as $$
declare item jsonb;
begin
 if public.current_user_role() is distinct from 'Admin' then raise exception 'Admin required'; end if;
 if jsonb_typeof(records)<>'array' or jsonb_array_length(records) not between 1 and 500 then raise exception 'Supply 1 to 500 students'; end if;
 for item in select * from jsonb_array_elements(records) loop
  if coalesce(item->>'status','') not in ('Active','Inactive') then raise exception 'Choose Active or Inactive'; end if;
  update students set full_name=upper(trim(coalesce(item->>'name',full_name))),student_number=trim(coalesce(item->>'studentNumber',student_number)),
   grade_level=item->>'grade',year_level=item->>'grade',section=upper(trim(item->>'section')),course=upper(trim(item->>'section')),strand=nullif(upper(trim(item->>'strand')),''),status=item->>'status'
   where id=(item->>'id')::uuid and qr_registered and role='Student';
  if not found then raise exception 'Student registration no longer exists'; end if;
 end loop;
end $$;

-- Derive the same asset code for storage, screen display, and the generated QR.
create or replace function public.validate_device_code() returns trigger language plpgsql set search_path=public as $$
begin
 new.device_type:=upper(trim(new.device_type)); new.model:=upper(trim(new.model));
 if coalesce(new.device_type,'') not in ('LAPTOP','TABLET','CALCULATOR','OTHER') then raise exception 'Choose Laptop, Tablet, Calculator, or Other'; end if;
 if coalesce(new.model,'') !~ '^[A-Z][A-Z0-9]*$' then raise exception 'Use a batch code such as CL1, TAB1, or CLC1'; end if;
 if coalesce(new.manufacturer_serial,'') !~ '^[0-9]{2}$' or new.manufacturer_serial='00' then raise exception 'Device number must be 01 to 99'; end if;
 new.asset_code:=new.model||'-'||new.manufacturer_serial;
 new.name:=new.device_type||' | '||new.model;
 return new;
end $$;
drop trigger if exists validate_device_code on equipment;
create trigger validate_device_code before insert or update of model,manufacturer_serial,device_type,asset_code on equipment for each row execute function validate_device_code();
create or replace function public.save_equipment(records jsonb) returns void language plpgsql security definer set search_path=public as $$
declare item jsonb;
begin
 if current_user_role() is distinct from 'Admin' then raise exception 'Admin required'; end if;
 if jsonb_typeof(records)<>'array' or jsonb_array_length(records) not between 1 and 500 then raise exception 'Supply 1 to 500 devices'; end if;
 for item in select * from jsonb_array_elements(records) loop
  update equipment set model=item->>'model',manufacturer_serial=item->>'serial',device_type=item->>'type',laboratory=upper(trim(item->>'laboratory')),condition=item->>'condition',status=item->>'status' where id=(item->>'id')::uuid;
  if not found then raise exception 'Device no longer exists'; end if;
 end loop;
end $$;
revoke all on function public.save_equipment(jsonb) from public,anon;
grant execute on function public.save_equipment(jsonb) to authenticated;
create or replace function public.save_subjects(records jsonb) returns void language plpgsql security definer set search_path=public as $$
declare item jsonb;
begin
 if current_user_role() is distinct from 'Admin' then raise exception 'Admin required'; end if;
 if jsonb_typeof(records)<>'array' or jsonb_array_length(records) not between 1 and 500 then raise exception 'Supply 1 to 500 subjects'; end if;
 for item in select * from jsonb_array_elements(records) loop
  if trim(coalesce(item->>'code',''))='' or trim(coalesce(item->>'name',''))='' then raise exception 'Subject code and name are required'; end if;
  update subjects set code=upper(trim(item->>'code')),name=upper(trim(item->>'name')) where id=(item->>'id')::uuid and active;
  if not found then raise exception 'Subject no longer exists'; end if;
 end loop;
end $$;
revoke all on function public.save_subjects(jsonb) from public,anon;
grant execute on function public.save_subjects(jsonb) to authenticated;
-- Keep unchanged assignments so retired dropdown choices remain valid on historical records.
create or replace function public.update_staff(target uuid, new_name text, new_role public.app_role, assignments jsonb)
returns void language plpgsql security definer set search_path=public as $$
begin
 if current_user_role() is distinct from 'Admin' then raise exception 'Admin required'; end if;
 if target=auth.uid() then raise exception 'Use another administrator to change your own permissions'; end if;
 if new_role not in ('Admin','Teacher') or coalesce(trim(new_name),'') !~ '^[[:alpha:]][[:alpha:][:space:].’''-]*$' then raise exception 'Enter a valid staff name and role'; end if;
 if new_role='Teacher' and (jsonb_typeof(assignments) is distinct from 'array' or jsonb_array_length(assignments)=0) then raise exception 'Teaching assignments required'; end if;
 update profiles set full_name=upper(trim(new_name)),role=new_role where id=target and role in ('Admin','Teacher');
 if not found then raise exception 'Staff account not found'; end if;
 delete from teacher_assignments t where t.teacher_id=target and (new_role<>'Teacher' or not exists (
  select 1 from jsonb_array_elements(assignments) a where (a->>'subject_id')::uuid=t.subject_id and a->>'grade_level'=t.grade_level and a->>'section'=t.section));
 if new_role='Teacher' then
  insert into teacher_assignments(teacher_id,subject_id,grade_level,section)
  select distinct target,(a->>'subject_id')::uuid,a->>'grade_level',a->>'section' from jsonb_array_elements(assignments) a
  where not exists(select 1 from teacher_assignments t where t.teacher_id=target and t.subject_id=(a->>'subject_id')::uuid and t.grade_level=a->>'grade_level' and t.section=a->>'section');
 end if;
end $$;
create or replace function public.save_staff(records jsonb) returns void language plpgsql security definer set search_path=public as $$
declare item jsonb;
begin
 if current_user_role() is distinct from 'Admin' then raise exception 'Admin required'; end if;
 if jsonb_typeof(records)<>'array' or jsonb_array_length(records) not between 1 and 500 then raise exception 'Supply 1 to 500 staff accounts'; end if;
 for item in select * from jsonb_array_elements(records) loop
  perform update_staff((item->>'id')::uuid,upper(trim(item->>'fullName')),(item->>'role')::app_role,item->'assignments');
 end loop;
end $$;
revoke all on function public.save_staff(jsonb) from public,anon;
grant execute on function public.save_staff(jsonb) to authenticated;

-- The caller cannot edit loan lifecycle columns; only this admin operation clears a timing sample.
create or replace function public.delete_transaction_time(target uuid, transaction_type text) returns void language plpgsql security definer set search_path=public as $$
begin
 if current_user_role() is distinct from 'Admin' then raise exception 'Admin required'; end if;
 if transaction_type='attendance' then update attendance_logs set duration_ms=null where id=target;
 elsif transaction_type='borrowing' then update borrowing_logs set borrow_duration_ms=null where id=target;
 elsif transaction_type='return' then update borrowing_logs set return_duration_ms=null where id=target;
 else raise exception 'Choose a valid transaction type'; end if;
end $$;
revoke all on function public.delete_transaction_time(uuid,text) from public,anon;
grant execute on function public.delete_transaction_time(uuid,text) to authenticated;

-- Inactive/scheduled sessions are selectable, as requested. Keep section checks and audit timestamps.
create or replace function public.validate_attendance_session() returns trigger language plpgsql security definer set search_path=public as $$
declare pupil public.students; lesson public.class_sessions;
begin
 select * into pupil from students where id=new.student_id;
 if pupil.role='Student' then
  select * into lesson from class_sessions where id=new.session_id for share;
  if not found then raise exception 'Choose an existing class session'; end if;
  if lesson.subject_id is distinct from new.subject_id or upper(lesson.grade_level) is distinct from upper(pupil.grade_level) or upper(lesson.section) is distinct from upper(pupil.section)
   or upper(lesson.grade_level) is distinct from upper(new.class_grade_level) or upper(lesson.section) is distinct from upper(new.class_section) then raise exception 'Class session does not match this student'; end if;
  new.status:=case when now()>lesson.started_at+make_interval(mins=>lesson.late_after_minutes) then 'Late' else 'Present' end;
 end if;
 return new;
end $$;
grant delete on class_sessions to authenticated;

-- Student accounts expire three years after their original creation, regardless of activity.
create or replace function public.dinumero_maintenance() returns void language plpgsql security definer set search_path=public as $$
declare local_date date:=(now() at time zone 'Asia/Manila')::date;
begin
 delete from students where role='Student' and created_at<=now()-interval '3 years';
 delete from attendance_logs where scanned_at<now()-interval '3 years';
 delete from borrowing_logs where borrowed_at<now()-interval '3 years' and returned_at is not null;
 delete from request_limits where started_at<now()-interval '1 day';
 if extract(month from local_date)=5 then
  update students set status='Inactive',last_may_deactivation=extract(year from local_date)::integer where qr_registered and role='Student' and last_may_deactivation is distinct from extract(year from local_date)::integer;
 end if;
end $$;
revoke all on function public.dinumero_maintenance() from public,anon,authenticated;
grant execute on function public.dinumero_maintenance() to service_role;
commit;
