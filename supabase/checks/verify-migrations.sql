-- Verification only: no data or schema changes. Run in Supabase SQL Editor.
-- Copy the result back for comparison. Function definitions contain code, not staff QR tokens.
begin transaction read only;
select jsonb_build_object(
  'columns', (select jsonb_agg(to_jsonb(c)) from (
    select table_name,column_name,data_type,is_nullable,column_default
    from information_schema.columns where table_schema='public'
    and table_name in ('students','profiles','equipment','subjects','teacher_assignments','attendance_logs','borrowing_logs','class_sessions','school_choices','teacher_requests','class_repeats','guest_organizations')
    order by table_name,ordinal_position) c),
  'constraints', (select jsonb_agg(to_jsonb(c)) from (
    select conrelid::regclass::text as table_name,conname,pg_get_constraintdef(oid) as definition,convalidated
    from pg_constraint where connamespace='public'::regnamespace) c),
  'indexes', (select jsonb_agg(to_jsonb(i)) from (
    select tablename,indexname,indexdef from pg_indexes where schemaname='public') i),
  'policies', (select jsonb_agg(to_jsonb(p)) from (
    select tablename,policyname,roles,cmd,qual,with_check from pg_policies where schemaname='public') p),
  'row_security', (select jsonb_agg(to_jsonb(t)) from (
    select relname,relrowsecurity,relforcerowsecurity from pg_class where relnamespace='public'::regnamespace and relkind='r') t),
  'functions', (select jsonb_agg(to_jsonb(f)) from (
    select p.proname,pg_get_functiondef(p.oid) as definition,p.proacl::text as permissions
    from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in
    ('page_attendance_records','review_teacher_request','record_visitor_visit','save_class_schedule','remember_guest_organization','register_students','save_registered_students','update_staff','save_staff','save_equipment','save_subjects','delete_transaction_time','school_options','validate_student_details','validate_device_code','validate_attendance_session','schedule_classes','borrow_as_guest','release_deleted_borrowing','dinumero_maintenance','current_user_role','consume_request_limit','borrow_device','return_device','check_equipment_loan_status')) f),
  'triggers', (select jsonb_agg(to_jsonb(t)) from (
    select tgname,tgenabled,pg_get_triggerdef(oid) as definition from pg_trigger
    where not tgisinternal and tgrelid in ('public.borrowing_logs'::regclass,'public.attendance_logs'::regclass,'public.equipment'::regclass,'public.students'::regclass,'public.teacher_assignments'::regclass)) t),
  'protected_table_grants', (select jsonb_agg(to_jsonb(g)) from (
    select table_name,grantee,privilege_type from information_schema.role_table_grants
    where table_schema='public' and table_name in ('staff_login_codes','request_limits','borrowing_logs','attendance_logs')) g),
  'cron_installed', exists(select 1 from pg_extension where extname='pg_cron')
) as migration_audit;
commit;

-- Run the following separately only if cron_installed above is true.
-- Expected: one active row; schedule 0 16 * * *; command select public.dinumero_maintenance().
select jobid,jobname,schedule,command,active
from cron.job where jobname='dinumero-daily-maintenance';
-- Recent outcomes (no rows is normal before the first scheduled execution).
select d.status,d.start_time,d.end_time,d.return_message
from cron.job_run_details d join cron.job j using(jobid)
where j.jobname='dinumero-daily-maintenance'
order by d.start_time desc limit 5;

