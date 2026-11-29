-- Run only against the intended database after dinumero-migration.sql.
-- Requires pg_cron. The named schedule is updated on repeat execution.
create extension if not exists pg_cron;
select cron.schedule('dinumero-daily-maintenance', '0 16 * * *', 'select public.dinumero_maintenance()');
