-- Apply after 0007. Existing records are retained; old staff sign-in tokens are retired.
begin;
alter table public.class_sessions add column if not exists scheduled_end_at timestamptz;
-- Legacy sessions had a twelve-hour kiosk window. Preserve that expiry on upgrade.
update public.class_sessions set scheduled_end_at = started_at + interval '12 hours' where scheduled_end_at is null;
alter table public.class_sessions drop constraint if exists class_session_time_order;
alter table public.class_sessions add constraint class_session_time_order check (scheduled_end_at is null or scheduled_end_at > started_at);

-- Enforce the active class rule at the final insert, including a class closed during scanning.
create or replace function public.validate_attendance_session()
returns trigger language plpgsql security definer set search_path=public as $$
declare pupil public.students; lesson public.class_sessions;
begin
  select * into pupil from public.students where id=new.student_id;
  if pupil.role = 'Student' then
    select * into lesson from public.class_sessions where id=new.session_id for share;
    if not found or lesson.ended_at is not null or lesson.started_at > now()
      or (lesson.scheduled_end_at is not null and lesson.scheduled_end_at <= now()) then
      raise exception 'Choose an active class session';
    end if;
    if lesson.subject_id is distinct from new.subject_id
      or upper(lesson.grade_level) is distinct from upper(new.class_grade_level)
      or upper(lesson.section) is distinct from upper(new.class_section) then
      raise exception 'Class session does not match this student';
    end if;
    new.status := case when now() > lesson.started_at + make_interval(mins => lesson.late_after_minutes) then 'Late' else 'Present' end;
  end if;
  return new;
end $$;
drop trigger if exists validate_attendance_session on public.attendance_logs;
create trigger validate_attendance_session before insert on public.attendance_logs for each row execute function public.validate_attendance_session();

-- Publish only academic labels, never student identities or contact information.
create or replace function public.school_options()
returns jsonb language sql security definer set search_path=public as $$
 select jsonb_build_object(
   'sections', coalesce((select jsonb_agg(x order by x.grade, x.section) from (
     select distinct upper(grade_level) as grade, upper(section) as section from public.students where role='Student' and trim(coalesce(section,'')) <> ''
     union select distinct upper(grade_level), upper(section) from public.teacher_assignments
   ) x), '[]'::jsonb),
   'strands', coalesce((select jsonb_agg(x.strand order by x.strand) from (select distinct upper(strand) as strand from public.students where trim(coalesce(strand,'')) <> '') x), '[]'::jsonb)
 );
$$;
revoke all on function public.school_options() from public,anon,authenticated;
grant execute on function public.school_options() to service_role;
create or replace function public.update_staff(target uuid, new_name text, new_role public.app_role, assignments jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.current_user_role() is distinct from 'Admin' then raise exception 'Admin required'; end if;
  if target = auth.uid() then raise exception 'Use another administrator to change your own permissions'; end if;
  if new_role not in ('Admin','Teacher') or trim(new_name) = '' then raise exception 'Invalid staff details'; end if;
  if new_role = 'Teacher' and jsonb_array_length(assignments) = 0 then raise exception 'Teaching assignments required'; end if;
  update public.profiles set full_name = trim(new_name), role = new_role where id = target and role in ('Admin','Teacher');
  if not found then raise exception 'Staff account not found'; end if;
  delete from public.teacher_assignments where teacher_id = target;
  if new_role = 'Teacher' then
    insert into public.teacher_assignments(teacher_id,subject_id,grade_level,section)
    select target,(a->>'subject_id')::uuid,a->>'grade_level',a->>'section' from jsonb_array_elements(assignments) a;
  end if;
end $$;
revoke all on function public.update_staff(uuid,text,public.app_role,jsonb) from public;
grant execute on function public.update_staff(uuid,text,public.app_role,jsonb) to authenticated;


drop table if exists public.staff_login_codes;
commit;
