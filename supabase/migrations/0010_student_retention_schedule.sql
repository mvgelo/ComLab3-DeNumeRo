-- Required to run the three-year student-account expiry automatically.
-- Supabase pg_cron runs this daily at 00:00 Philippine time (16:00 UTC).
-- This named job replaces the same schedule from 0006 if it already exists.
create extension if not exists pg_cron;
select cron.schedule('dinumero-daily-maintenance', '0 16 * * *', 'select public.dinumero_maintenance()');
