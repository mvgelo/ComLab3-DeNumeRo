-- Teacher-run class sessions (drives kiosk attendance and automatic "Late") and a hashed return-approval PIN.
begin;

create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid not null references public.subjects(id),
  grade_level text not null,
  section text not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  late_after_minutes integer not null default 15 check (late_after_minutes between 0 and 240)
);

-- A teacher can only run one class at a time.
create unique index if not exists one_open_session_per_teacher on public.class_sessions(teacher_id) where ended_at is null;
create index if not exists class_sessions_open_idx on public.class_sessions(started_at desc) where ended_at is null;

alter table public.class_sessions enable row level security;
drop policy if exists "Admins manage sessions" on public.class_sessions;
drop policy if exists "Teachers read own sessions" on public.class_sessions;
drop policy if exists "Teachers start assigned sessions" on public.class_sessions;
drop policy if exists "Teachers end own sessions" on public.class_sessions;
create policy "Admins manage sessions" on public.class_sessions for all to authenticated
  using (public.current_user_role() = 'Admin') with check (public.current_user_role() = 'Admin');
create policy "Teachers read own sessions" on public.class_sessions for select to authenticated
  using (teacher_id = auth.uid());
create policy "Teachers start assigned sessions" on public.class_sessions for insert to authenticated
  with check (
    public.current_user_role() = 'Teacher' and teacher_id = auth.uid() and exists (
      select 1 from public.teacher_assignments ta
      where ta.teacher_id = auth.uid() and ta.subject_id = class_sessions.subject_id
        and upper(ta.grade_level) = upper(class_sessions.grade_level) and upper(ta.section) = upper(class_sessions.section)));
create policy "Teachers end own sessions" on public.class_sessions for update to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());

revoke all on public.class_sessions from anon, authenticated;
grant select, insert, update on public.class_sessions to authenticated;
grant all on public.class_sessions to service_role;

-- Attendance remembers which session it belongs to.
alter table public.attendance_logs add column if not exists session_id uuid references public.class_sessions(id) on delete set null;
create index if not exists attendance_logs_session_idx on public.attendance_logs(session_id);

-- Salted scrypt hash of the administrator's 6-digit return-approval PIN (never the PIN itself).
alter table public.profiles add column if not exists approval_pin_hash text;

commit;
