-- Local implementation only. Apply after schema.sql (and priority-fixes-migration.sql for older databases).
begin;
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'students' and column_name = 'qr_registered') then
    alter table public.students add column qr_registered boolean not null default false;
    -- Legacy rows lack reliable provenance. Review this one-time backfill before applying.
    update public.students set qr_registered = true
    where role = 'Student' and student_number not like 'VISITOR-%' and student_number not like 'MANUAL-%';
  end if;
end $$;
alter table public.students add column if not exists last_may_deactivation integer;

alter table public.attendance_logs drop constraint if exists attendance_logs_student_id_fkey;
alter table public.attendance_logs add constraint attendance_logs_student_id_fkey foreign key(student_id) references public.students(id) on delete cascade;
alter table public.borrowing_logs drop constraint if exists borrowing_logs_student_id_fkey;
alter table public.borrowing_logs add constraint borrowing_logs_student_id_fkey foreign key(student_id) references public.students(id) on delete cascade;
alter table public.borrowing_logs drop constraint if exists borrowing_logs_equipment_id_fkey;
alter table public.borrowing_logs add constraint borrowing_logs_equipment_id_fkey foreign key(equipment_id) references public.equipment(id) on delete cascade;
alter table public.attendance_logs alter column scanned_by drop not null;
alter table public.attendance_logs drop constraint if exists attendance_logs_scanned_by_fkey;
alter table public.attendance_logs add constraint attendance_logs_scanned_by_fkey foreign key(scanned_by) references auth.users(id) on delete set null;
alter table public.borrowing_logs alter column recorded_by drop not null;
alter table public.borrowing_logs drop constraint if exists borrowing_logs_recorded_by_fkey;
alter table public.borrowing_logs add constraint borrowing_logs_recorded_by_fkey foreign key(recorded_by) references auth.users(id) on delete set null;
alter table public.borrowing_logs drop constraint if exists borrowing_logs_return_approved_by_fkey;
alter table public.borrowing_logs add constraint borrowing_logs_return_approved_by_fkey foreign key(return_approved_by) references public.profiles(id) on delete set null;

create table if not exists public.staff_login_codes (
  staff_id uuid primary key references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table public.staff_login_codes enable row level security;
revoke all on public.staff_login_codes from anon, authenticated;
grant all on public.staff_login_codes to service_role;

create or replace function public.register_students(records jsonb)
returns setof public.students language plpgsql security definer set search_path = public as $$
declare item jsonb; existing public.students;
begin
  if public.current_user_role() is null or public.current_user_role() not in ('Admin','Teacher') then raise exception 'Staff required'; end if;
  if jsonb_typeof(records) <> 'array' or jsonb_array_length(records) not between 1 and 500 then raise exception 'Supply 1 to 500 students'; end if;
  for item in select * from jsonb_array_elements(records) loop
    select * into existing from public.students where student_number = item->>'student_number' for update;
    if found then
      if existing.qr_registered or existing.role <> 'Student' or upper(existing.full_name) <> upper(item->>'full_name') then raise exception 'Student ID already registered or belongs to a different person'; end if;
      update public.students set qr_registered = true, grade_level = item->>'grade_level', year_level = item->>'year_level', section = item->>'section', course = item->>'course', strand = item->>'strand', phone = item->>'phone', email = item->>'email', facebook = item->>'facebook', status = item->>'status' where id = existing.id;
    else
      insert into public.students(student_number,full_name,role,qr_registered,grade_level,year_level,section,course,strand,phone,email,facebook,status)
      values(item->>'student_number',item->>'full_name','Student',true,item->>'grade_level',item->>'year_level',item->>'section',item->>'course',item->>'strand',item->>'phone',item->>'email',item->>'facebook',item->>'status');
    end if;
    return query select * from public.students where student_number = item->>'student_number';
  end loop;
end $$;
revoke all on function public.register_students(jsonb) from public;
grant execute on function public.register_students(jsonb) to authenticated;

create or replace function public.save_registered_students(records jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare item jsonb; changed integer;
begin
  if public.current_user_role() is distinct from 'Admin' then raise exception 'Admin required'; end if;
  if jsonb_typeof(records) <> 'array' or jsonb_array_length(records) not between 1 and 500 then raise exception 'Supply 1 to 500 students'; end if;
  for item in select * from jsonb_array_elements(records) loop
    if coalesce(item->>'grade','') !~ '^GRADE (7|8|9|10|11|12)$' or trim(coalesce(item->>'section','')) = '' or coalesce(item->>'status','') not in ('Active','Inactive') then raise exception 'Invalid student details'; end if;
    update public.students set grade_level = item->>'grade', year_level = item->>'grade', section = upper(trim(item->>'section')), course = upper(trim(item->>'section')), strand = nullif(upper(trim(item->>'strand')), ''), status = item->>'status'
    where id = (item->>'id')::uuid and qr_registered and role = 'Student';
    get diagnostics changed = row_count;
    if changed <> 1 then raise exception 'Student registration no longer exists'; end if;
  end loop;
end $$;
revoke all on function public.save_registered_students(jsonb) from public;
grant execute on function public.save_registered_students(jsonb) to authenticated;

create or replace function public.update_staff(target uuid, new_name text, new_role public.app_role, assignments jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.current_user_role() is distinct from 'Admin' then raise exception 'Admin required'; end if;
  if target = auth.uid() then raise exception 'Use another administrator to change your own permissions'; end if;
  if new_role not in ('Admin','Teacher') or trim(new_name) = '' then raise exception 'Invalid staff details'; end if;
  if new_role = 'Teacher' and jsonb_array_length(assignments) = 0 then raise exception 'Teaching assignments required'; end if;
  update public.profiles set full_name = trim(new_name), role = new_role where id = target and role in ('Admin','Teacher');
  if not found then raise exception 'Staff account not found'; end if;
  delete from public.teacher_assignments where teacher_id = target;
  if new_role = 'Teacher' then
    insert into public.teacher_assignments(teacher_id,subject_id,grade_level,section)
    select target,(a->>'subject_id')::uuid,a->>'grade_level',a->>'section' from jsonb_array_elements(assignments) a;
  end if;
  -- Permission changes revoke the old sign-in QR.
  delete from public.staff_login_codes where staff_id = target;
end $$;
revoke all on function public.update_staff(uuid,text,public.app_role,jsonb) from public;
grant execute on function public.update_staff(uuid,text,public.app_role,jsonb) to authenticated;

create or replace function public.release_deleted_borrowing()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.returned_at is null then
    update public.equipment set status = 'Available' where id = old.equipment_id and status = 'Borrowed'
      and not exists(select 1 from public.borrowing_logs where equipment_id = old.equipment_id and returned_at is null);
  end if;
  return old;
end $$;
drop trigger if exists release_deleted_borrowing on public.borrowing_logs;
create trigger release_deleted_borrowing after delete on public.borrowing_logs for each row execute function public.release_deleted_borrowing();

create or replace function public.dinumero_maintenance()
returns void language plpgsql security definer set search_path = public as $$
declare local_date date := (now() at time zone 'Asia/Manila')::date;
begin
  delete from public.attendance_logs where scanned_at < now() - interval '3 years';
  delete from public.borrowing_logs where borrowed_at < now() - interval '3 years';
  if extract(month from local_date) = 5 then
    update public.students set status = 'Inactive', last_may_deactivation = extract(year from local_date)::integer
    where qr_registered and role = 'Student' and last_may_deactivation is distinct from extract(year from local_date)::integer;
  end if;
end $$;
revoke all on function public.dinumero_maintenance() from public, anon, authenticated;
grant execute on function public.dinumero_maintenance() to service_role;
commit;

-- Schedule separately in a PostgreSQL installation with pg_cron enabled.
-- Daily at 00:00 Philippine time. Run once after applying the migration.
-- select cron.schedule('dinumero-daily-maintenance', '0 16 * * *', 'select public.dinumero_maintenance()');
