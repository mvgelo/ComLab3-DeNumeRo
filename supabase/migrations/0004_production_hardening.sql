-- Apply AFTER dinumero-migration.sql. This file has not been applied to production.
-- Transactional: duplicate active loans abort the migration rather than deleting data.
begin;
create unique index if not exists one_active_loan_per_device on public.borrowing_logs(equipment_id) where returned_at is null;

create table if not exists public.request_limits (
  bucket text primary key,
  started_at timestamptz not null,
  requests integer not null
);
alter table public.request_limits enable row level security;
revoke all on public.request_limits from public,anon,authenticated;
grant all on public.request_limits to service_role;
create or replace function public.consume_request_limit(bucket text, maximum integer)
returns boolean language plpgsql security definer set search_path=public as $$
declare count_now integer;
begin
  if maximum not between 1 and 1000 or length(bucket) <> 64 then return false; end if;
  insert into public.request_limits as counters values(bucket,now(),1)
  on conflict on constraint request_limits_pkey do update set
    requests=case when counters.started_at < now()-interval '1 minute' then 1 else least(counters.requests+1,1001) end,
    started_at=case when counters.started_at < now()-interval '1 minute' then now() else counters.started_at end
  returning requests into count_now;
  return count_now <= maximum;
end $$;
revoke all on function public.consume_request_limit(text,integer) from public,anon,authenticated;
grant execute on function public.consume_request_limit(text,integer) to service_role;

create or replace function public.borrow_device(person uuid,asset text,due date,phone text,email text,facebook text)
returns void language plpgsql security definer set search_path=public as $$
declare device public.equipment;
begin
  if due is null or due < (now() at time zone 'Asia/Manila')::date then raise exception 'Invalid return date'; end if;
  if not exists(select 1 from public.students where id=person and role='Student') then raise exception 'Student required'; end if;
  select * into device from public.equipment where asset_code=asset for update;
  if not found or device.status <> 'Available' then raise exception 'Device unavailable'; end if;
  insert into public.borrowing_logs(student_id,equipment_id,recorded_by,due_at,contact_phone,contact_email,contact_facebook)
  values(person,device.id,null,due,phone,email,facebook);
  update public.equipment set status='Borrowed' where id=device.id;
end $$;
revoke all on function public.borrow_device(uuid,text,date,text,text,text) from public,anon,authenticated;
grant execute on function public.borrow_device(uuid,text,date,text,text,text) to service_role;

create or replace function public.return_device(asset text,approval uuid)
returns void language plpgsql security definer set search_path=public as $$
declare device public.equipment; approver uuid; changed integer;
begin
  select id into approver from public.profiles where approval_code=approval and role='Admin' for share;
  if not found then raise exception 'Admin approval required'; end if;
  select * into device from public.equipment where asset_code=asset for update;
  if not found then raise exception 'Device not found'; end if;
  update public.borrowing_logs set returned_at=now(),return_approved_by=approver
    where equipment_id=device.id and returned_at is null;
  get diagnostics changed=row_count;
  if changed <> 1 then raise exception 'No single active loan'; end if;
  update public.equipment set status='Available' where id=device.id;
end $$;
revoke all on function public.return_device(text,uuid) from public,anon,authenticated;
grant execute on function public.return_device(text,uuid) to service_role;

-- Staff must use the approved server workflows, not bypass approval via REST writes.
revoke insert,update,delete on public.borrowing_logs from anon,authenticated;
revoke insert,update,delete on public.attendance_logs from anon,authenticated;

create or replace function public.check_equipment_loan_status()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status <> 'Borrowed' and exists(select 1 from public.borrowing_logs where equipment_id=new.id and returned_at is null) then
    raise exception 'Return the device before changing its availability';
  end if;
  if new.status='Borrowed' and not exists(select 1 from public.borrowing_logs where equipment_id=new.id and returned_at is null) then
    raise exception 'An active loan is required';
  end if;
  return new;
end $$;
drop trigger if exists check_equipment_loan_status on public.equipment;
create trigger check_equipment_loan_status before insert or update of status on public.equipment
  for each row execute function public.check_equipment_loan_status();

-- Losing an open loan record is not proof that the physical device was returned.
create or replace function public.release_deleted_borrowing()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if old.returned_at is null then
    update public.equipment set status='Maintenance' where id=old.equipment_id and status='Borrowed'
      and not exists(select 1 from public.borrowing_logs where equipment_id=old.equipment_id and returned_at is null);
  end if;
  return old;
end $$;
create or replace function public.dinumero_maintenance()
returns void language plpgsql security definer set search_path=public as $$
declare local_date date := (now() at time zone 'Asia/Manila')::date;
begin
  delete from public.attendance_logs where scanned_at < now()-interval '3 years';
  -- Preserve unresolved loans even when older than the historical retention window.
  delete from public.borrowing_logs where borrowed_at < now()-interval '3 years' and returned_at is not null;
  delete from public.request_limits where started_at < now()-interval '1 day';
  if extract(month from local_date)=5 then
    update public.students set status='Inactive',last_may_deactivation=extract(year from local_date)::integer
    where qr_registered and role='Student' and last_may_deactivation is distinct from extract(year from local_date)::integer;
  end if;
end $$;
revoke all on function public.dinumero_maintenance() from public,anon,authenticated;
grant execute on function public.dinumero_maintenance() to service_role;
commit;
