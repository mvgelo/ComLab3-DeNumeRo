create extension if not exists pgcrypto;

create type public.app_role as enum ('Admin', 'Teacher', 'Student');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role public.app_role not null default 'Student',
  approval_code uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now()
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  student_number text not null unique,
  full_name text not null,
  course text not null,
  year_level text not null,
  role text not null default 'Student',
  grade_level text,
  section text,
  strand text,
  phone text,
  email text,
  facebook text,
  status text not null default 'Active' check (status in ('Active', 'Inactive')),
  created_at timestamptz not null default now()
);

create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  asset_code text not null unique,
  status text not null default 'Available' check (status in ('Available', 'Borrowed', 'Maintenance')),
  device_type text,
  model text,
  manufacturer_serial text,
  condition text not null default 'Good',
  laboratory text not null default 'CL3',
  created_at timestamptz not null default now()
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  grade_level text not null,
  section text not null,
  created_at timestamptz not null default now(),
  unique (teacher_id, subject_id, grade_level, section)
);

create table public.attendance_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id),
  scanned_at timestamptz not null default now(),
  status text not null default 'Present' check (status in ('Present', 'Late')),
  subject_id uuid references public.subjects(id),
  class_grade_level text,
  class_section text,
  submission_key uuid unique,
  scanned_by uuid not null references auth.users(id)
);

create table public.borrowing_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id),
  equipment_id uuid not null references public.equipment(id),
  borrowed_at timestamptz not null default now(),
  returned_at timestamptz,
  due_at date,
  contact_phone text,
  contact_email text,
  contact_facebook text,
  return_approved_by uuid references public.profiles(id),
  recorded_by uuid not null references auth.users(id)
);

create or replace function public.current_user_role()
returns public.app_role
language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.equipment enable row level security;
alter table public.attendance_logs enable row level security;
alter table public.borrowing_logs enable row level security;
alter table public.subjects enable row level security;
alter table public.teacher_assignments enable row level security;

create policy "Users read their own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "Admins manage profiles" on public.profiles for all to authenticated using (public.current_user_role() = 'Admin') with check (public.current_user_role() = 'Admin');
create policy "Staff read students" on public.students for select to authenticated using (public.current_user_role() in ('Admin', 'Teacher'));
create policy "Admins manage students" on public.students for all to authenticated using (public.current_user_role() = 'Admin') with check (public.current_user_role() = 'Admin');
create policy "Teachers add students" on public.students for insert to authenticated with check (public.current_user_role() = 'Teacher');
create policy "Staff read equipment" on public.equipment for select to authenticated using (public.current_user_role() in ('Admin', 'Teacher'));
create policy "Admins manage equipment" on public.equipment for all to authenticated using (public.current_user_role() = 'Admin') with check (public.current_user_role() = 'Admin');
create policy "Staff read attendance" on public.attendance_logs for select to authenticated using (
  public.current_user_role() = 'Admin' or (
    public.current_user_role() = 'Teacher' and exists (
      select 1 from public.teacher_assignments ta where ta.teacher_id = auth.uid()
      and ta.subject_id = attendance_logs.subject_id
      and upper(ta.grade_level) = upper(attendance_logs.class_grade_level)
      and upper(ta.section) = upper(attendance_logs.class_section)
    )
  )
);
create policy "Staff record attendance" on public.attendance_logs for insert to authenticated with check (public.current_user_role() in ('Admin', 'Teacher') and scanned_by = auth.uid());
create policy "Staff read borrowing" on public.borrowing_logs for select to authenticated using (
  public.current_user_role() = 'Admin' or (
    public.current_user_role() = 'Teacher' and exists (
      select 1 from public.students s join public.teacher_assignments ta
        on upper(ta.grade_level) = upper(s.grade_level) and upper(ta.section) = upper(s.section)
      where s.id = borrowing_logs.student_id and ta.teacher_id = auth.uid()
    )
  )
);
create policy "Staff record borrowing" on public.borrowing_logs for insert to authenticated with check (public.current_user_role() in ('Admin', 'Teacher') and recorded_by = auth.uid());
create policy "Staff update borrowing" on public.borrowing_logs for update to authenticated using (public.current_user_role() in ('Admin', 'Teacher')) with check (public.current_user_role() in ('Admin', 'Teacher'));
create policy "Anyone reads active subjects" on public.subjects for select using (active = true);
create policy "Admins manage subjects" on public.subjects for all to authenticated using (public.current_user_role() = 'Admin') with check (public.current_user_role() = 'Admin');
create policy "Staff read assignments" on public.teacher_assignments for select to authenticated using (public.current_user_role() = 'Admin' or teacher_id = auth.uid());
create policy "Admins manage assignments" on public.teacher_assignments for all to authenticated using (public.current_user_role() = 'Admin') with check (public.current_user_role() = 'Admin');

create unique index attendance_student_subject_day_unique on public.attendance_logs(student_id, subject_id, ((scanned_at at time zone 'Asia/Manila')::date)) where subject_id is not null;

insert into public.subjects(code, name) values ('PR2', 'PRACTICAL RESEARCH 2'), ('EMTECH', 'EMPOWERMENT TECHNOLOGIES');
