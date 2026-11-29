-- Run once in the Supabase SQL Editor before deploying this branch.
-- This migration preserves existing records while normalizing new data.

alter table public.students
  add column if not exists role text not null default 'Student',
  add column if not exists grade_level text,
  add column if not exists section text,
  add column if not exists strand text,
  add column if not exists phone text,
  add column if not exists email text,
  add column if not exists facebook text;

alter table public.profiles
  add column if not exists approval_code uuid not null default gen_random_uuid();
create unique index if not exists profiles_approval_code_unique on public.profiles(approval_code);

update public.students
set grade_level = coalesce(grade_level, year_level),
    section = coalesce(section, case when position(' | ' in course) = 0 then course else null end)
where grade_level is null or section is null;

alter table public.equipment
  add column if not exists device_type text,
  add column if not exists model text,
  add column if not exists manufacturer_serial text,
  add column if not exists condition text not null default 'Good',
  add column if not exists laboratory text not null default 'CL3';

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  grade_level text not null,
  section text not null,
  created_at timestamptz not null default now(),
  unique (teacher_id, subject_id, grade_level, section)
);

alter table public.attendance_logs
  add column if not exists subject_id uuid references public.subjects(id),
  add column if not exists class_grade_level text,
  add column if not exists class_section text,
  add column if not exists submission_key uuid;

create unique index if not exists attendance_submission_key_unique
  on public.attendance_logs(submission_key) where submission_key is not null;

create unique index if not exists attendance_student_subject_day_unique
  on public.attendance_logs(student_id, subject_id, ((scanned_at at time zone 'Asia/Manila')::date))
  where subject_id is not null;

alter table public.borrowing_logs
  add column if not exists due_at date,
  add column if not exists contact_phone text,
  add column if not exists contact_email text,
  add column if not exists contact_facebook text,
  add column if not exists return_approved_by uuid references public.profiles(id);

alter table public.subjects enable row level security;
alter table public.teacher_assignments enable row level security;

drop policy if exists "Anyone reads active subjects" on public.subjects;
create policy "Anyone reads active subjects" on public.subjects for select using (active = true);
drop policy if exists "Admins manage subjects" on public.subjects;
create policy "Admins manage subjects" on public.subjects for all to authenticated
using (public.current_user_role() = 'Admin') with check (public.current_user_role() = 'Admin');

drop policy if exists "Staff read assignments" on public.teacher_assignments;
create policy "Staff read assignments" on public.teacher_assignments for select to authenticated
using (public.current_user_role() = 'Admin' or teacher_id = auth.uid());
drop policy if exists "Admins manage assignments" on public.teacher_assignments;
create policy "Admins manage assignments" on public.teacher_assignments for all to authenticated
using (public.current_user_role() = 'Admin') with check (public.current_user_role() = 'Admin');

drop policy if exists "Staff read attendance" on public.attendance_logs;
create policy "Staff read attendance" on public.attendance_logs for select to authenticated using (
  public.current_user_role() = 'Admin' or (
    public.current_user_role() = 'Teacher' and exists (
      select 1 from public.teacher_assignments ta
      where ta.teacher_id = auth.uid()
        and ta.subject_id = attendance_logs.subject_id
        and upper(ta.grade_level) = upper(attendance_logs.class_grade_level)
        and upper(ta.section) = upper(attendance_logs.class_section)
    )
  )
);

drop policy if exists "Staff read borrowing" on public.borrowing_logs;
create policy "Staff read borrowing" on public.borrowing_logs for select to authenticated using (
  public.current_user_role() = 'Admin' or (
    public.current_user_role() = 'Teacher' and exists (
      select 1 from public.students s join public.teacher_assignments ta
        on upper(ta.grade_level) = upper(s.grade_level) and upper(ta.section) = upper(s.section)
      where s.id = borrowing_logs.student_id and ta.teacher_id = auth.uid()
    )
  )
);

insert into public.subjects(code, name) values
  ('PR2', 'PRACTICAL RESEARCH 2'),
  ('EMTECH', 'EMPOWERMENT TECHNOLOGIES')
on conflict do nothing;
