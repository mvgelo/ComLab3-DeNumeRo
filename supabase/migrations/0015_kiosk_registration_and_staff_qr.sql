-- Apply after 0014. Adds:
--   * students.registered_at: the date a student was registered. Registered students are grouped by school year from it.
--   * students.qr_print_requested_at: set when a student asks the administrators for a printed QR copy at the kiosk
--   * kiosk_register_student(): lets a student who is new to the system register themselves at the kiosk
begin;

alter table public.students add column if not exists registered_at timestamptz;
alter table public.students add column if not exists qr_print_requested_at timestamptz;
update public.students set registered_at = created_at where qr_registered and role = 'Student' and registered_at is null;

create or replace function public.stamp_registered_at() returns trigger language plpgsql set search_path = public as $$
begin
  if new.qr_registered and new.role = 'Student' and new.registered_at is null then new.registered_at := now(); end if;
  return new;
end $$;
drop trigger if exists stamp_registered_at on public.students;
create trigger stamp_registered_at before insert or update of qr_registered on public.students
  for each row execute function public.stamp_registered_at();

-- Registers one student from the kiosk. A student who only has unregistered attendance or loans (they answered
-- "No" earlier) is upgraded in place so their history stays attached. Field rules are enforced by
-- validate_student_details; the route checks phone and email before calling this.
create or replace function public.kiosk_register_student(item jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare lrn text := trim(coalesce(item->>'student_number', '')); existing public.students; saved public.students;
begin
  if lrn !~ '^[0-9]{12}$' then raise exception 'LRN must contain exactly 12 digits'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kiosk-register:' || lrn, 3));
  select * into existing from public.students where student_number = lrn for update;
  if found then
    if existing.qr_registered or existing.role <> 'Student' then
      raise exception 'This Student ID/LRN is already registered. Scan your QR code or ask an administrator.';
    end if;
    update public.students set
      full_name = item->>'full_name', grade_level = item->>'grade_level', year_level = item->>'grade_level',
      section = item->>'section', course = item->>'section', strand = nullif(item->>'strand', ''),
      phone = nullif(item->>'phone', ''), email = nullif(item->>'email', ''), facebook = nullif(item->>'facebook', ''),
      status = 'Active', qr_registered = true
    where id = existing.id returning * into saved;
  else
    insert into public.students(student_number, full_name, role, qr_registered, grade_level, year_level, section, course, strand, phone, email, facebook, status)
    values (lrn, item->>'full_name', 'Student', true, item->>'grade_level', item->>'grade_level', item->>'section', item->>'section',
      nullif(item->>'strand', ''), nullif(item->>'phone', ''), nullif(item->>'email', ''), nullif(item->>'facebook', ''), 'Active')
    returning * into saved;
  end if;
  return jsonb_build_object('id', saved.id, 'full_name', saved.full_name, 'grade_level', saved.grade_level, 'section', saved.section, 'strand', saved.strand);
end $$;
revoke all on function public.kiosk_register_student(jsonb) from public, anon, authenticated;
grant execute on function public.kiosk_register_student(jsonb) to service_role;

commit;
