-- Local source only. Apply after production-hardening.sql to a local database.
begin;
alter table public.attendance_logs add column if not exists duration_ms integer check (duration_ms between 0 and 86400000);
alter table public.borrowing_logs add column if not exists borrow_duration_ms integer check (borrow_duration_ms between 0 and 86400000);
alter table public.borrowing_logs add column if not exists return_duration_ms integer check (return_duration_ms between 0 and 86400000);

-- Wrappers preserve existing approval and locking rules and save timing atomically.
create or replace function public.timed_borrow_device(person uuid,asset text,due date,phone text,email text,facebook text,duration integer)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform public.borrow_device(person,asset,due,phone,email,facebook);
  update public.borrowing_logs set borrow_duration_ms=duration
    where equipment_id=(select id from public.equipment where asset_code=asset) and returned_at is null;
end $$;
revoke all on function public.timed_borrow_device(uuid,text,date,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.timed_borrow_device(uuid,text,date,text,text,text,integer) to service_role;

create or replace function public.timed_return_device(asset text,approval uuid,duration integer)
returns void language plpgsql security definer set search_path=public as $$
declare loan_id uuid;
begin
  -- Match the original approval -> equipment lock ordering.
  perform id from public.profiles where approval_code=approval and role='Admin' for share;
  if not found then raise exception 'Admin approval required'; end if;
  perform id from public.equipment where asset_code=asset for update;
  select b.id into loan_id from public.borrowing_logs b join public.equipment e on e.id=b.equipment_id
    where e.asset_code=asset and b.returned_at is null;
  perform public.return_device(asset,approval);
  update public.borrowing_logs set return_duration_ms=duration where id=loan_id;
end $$;
revoke all on function public.timed_return_device(text,uuid,integer) from public,anon,authenticated;
grant execute on function public.timed_return_device(text,uuid,integer) to service_role;
commit;
