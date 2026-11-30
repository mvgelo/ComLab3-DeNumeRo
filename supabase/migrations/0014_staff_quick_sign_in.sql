-- Apply after 0013. Brings back quick sign-in for staff:
--   * a personal QR code for administrators and teachers
--   * a 6-digit sign-in PIN for administrators (used together with the email address)
-- Only hashes are stored, never the QR secret or the PIN, and only the server can read the table.
-- A new QR replaces the old one. Changing a staff role or deleting the account revokes both.
-- These are separate from the return-approval QR and PIN used at the kiosk.
create table if not exists public.staff_login_codes (
  staff_id uuid primary key references public.profiles(id) on delete cascade,
  token_hash text unique,
  pin_hash text,
  created_at timestamptz not null default now()
);
alter table public.staff_login_codes add column if not exists pin_hash text;
alter table public.staff_login_codes alter column token_hash drop not null;
alter table public.staff_login_codes enable row level security;
revoke all on public.staff_login_codes from public, anon, authenticated;
grant all on public.staff_login_codes to service_role;

-- Finds a staff profile by the email on its sign-in account. Server only.
create or replace function public.staff_id_by_email(address text)
returns uuid language sql stable security definer set search_path = public, auth as $$
  select p.id from public.profiles p join auth.users u on u.id = p.id
  where lower(u.email) = lower(trim(address)) and p.role in ('Admin','Teacher') limit 1
$$;
revoke all on function public.staff_id_by_email(text) from public, anon, authenticated;
grant execute on function public.staff_id_by_email(text) to service_role;

create or replace function public.revoke_staff_login_codes_on_role_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role then
    delete from public.staff_login_codes where staff_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists revoke_staff_login_codes_on_role_change on public.profiles;
create trigger revoke_staff_login_codes_on_role_change after update of role on public.profiles
  for each row execute function public.revoke_staff_login_codes_on_role_change();
