/* eslint-disable @typescript-eslint/no-require-imports */
const { PGlite } = require('@electric-sql/pglite');
const fs = require('node:fs'), assert = require('node:assert/strict');
(async () => {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
  for (const name of fs.readdirSync('supabase/migrations').filter(name => name.endsWith('.sql') && !name.startsWith('0006') && name < '0009').sort()) {
    await db.exec(fs.readFileSync('supabase/migrations/' + name, 'utf8').replace('create extension if not exists pgcrypto;', ''));
    if (name.startsWith('0001')) await db.exec('grant usage on schema public to anon,authenticated,service_role; grant all on all tables in schema public to anon,authenticated,service_role;');
  }
  let checks = 0;
  async function test(name, run) { await run(); checks++; console.log('PASS', name); }
  const admin = '00000000-0000-0000-0000-000000000001', teacher = '00000000-0000-0000-0000-000000000002', pupil = '00000000-0000-0000-0000-000000000003';
  await db.exec("insert into auth.users values ('" + admin + "'),('" + teacher + "'); insert into profiles(id,full_name,role) values ('" + admin + "','ADMIN','Admin'),('" + teacher + "','TEACHER','Teacher');");
  await db.query("insert into students(id,student_number,full_name,role,course,year_level,grade_level,section,strand,qr_registered) values ($1,'TEST','JUAN CRUZ','Student','RIZAL','GRADE 11','GRADE 11','RIZAL','STEM',true)", [pupil]);
  const subject = (await db.query("select id from subjects limit 1")).rows[0].id;
  await db.query("insert into teacher_assignments(teacher_id,subject_id,grade_level,section) values ($1,$2,'GRADE 11','RIZAL')", [teacher, subject]);
  const session = (await db.query("insert into class_sessions(teacher_id,subject_id,grade_level,section,started_at,scheduled_end_at) values ($1,$2,'GRADE 11','RIZAL',now()-interval '5 minutes',now()+interval '55 minutes') returning id", [teacher, subject])).rows[0].id;
  const attend = (id = session) => db.query("insert into attendance_logs(student_id,subject_id,session_id,class_grade_level,class_section,scanned_by) values ($1,$2,$3,'GRADE 11','RIZAL',null)", [pupil, subject, id]);
  await test('migration 0008 can be applied twice', async () => { await db.exec(fs.readFileSync('supabase/migrations/0008_requested_workflow_fixes.sql', 'utf8')); });
  await test('staff sign-in tokens are removed from the database', async () => assert.equal((await db.query("select to_regclass('public.staff_login_codes') as value")).rows[0].value, null));
  await test('staff permissions still update after token table removal', async () => {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [admin]);
    await db.query("select update_staff($1,'UPDATED TEACHER','Teacher',$2::jsonb)", [teacher, JSON.stringify([{ subject_id: subject, grade_level: 'GRADE 11', section: 'RIZAL' }])]);
    assert.equal((await db.query("select full_name from profiles where id=$1", [teacher])).rows[0].full_name, 'UPDATED TEACHER');
  });
  await test('school options expose labels without student identities', async () => {
    const value = (await db.query('select school_options() as value')).rows[0].value;
    assert.deepEqual(value.sections, [{ grade: 'GRADE 11', section: 'RIZAL' }]);
    assert.deepEqual(value.strands, ['STEM']);
    assert.ok(!JSON.stringify(value).includes('JUAN'));
  });
  await test('school options RPC remains server-only', async () => {
    for (const role of ['anon', 'authenticated']) assert.equal((await db.query("select has_function_privilege($1,'public.school_options()','EXECUTE') as allowed", [role])).rows[0].allowed, false);
  });
  await test('subject-only attendance cannot bypass the class requirement', async () => { await assert.rejects(attend(null), /active class/); });
  await test('scheduled classes reject early attendance', async () => {
    await db.query("update class_sessions set started_at=now()+interval '10 minutes' where id=$1", [session]);
    await assert.rejects(attend(), /active class/);
  });
  await test('expired classes reject attendance without needing a cron job', async () => {
    await db.query("update class_sessions set started_at=now()-interval '60 minutes',scheduled_end_at=now()-interval '1 second' where id=$1", [session]);
    await assert.rejects(attend(), /active class/);
  });
  await test('ended classes reject attendance', async () => {
    await db.query("update class_sessions set started_at=now()-interval '5 minutes',scheduled_end_at=now()+interval '55 minutes',ended_at=now() where id=$1", [session]);
    await assert.rejects(attend(), /active class/);
  });
  await test('active class records attendance and the correct status', async () => {
    await db.query("update class_sessions set ended_at=null where id=$1", [session]);
    await attend();
    assert.equal((await db.query("select status from attendance_logs where session_id=$1", [session])).rows[0].status, 'Present');
  });
  await test('invalid schedule order is rejected by the database', async () => { await assert.rejects(db.query("update class_sessions set scheduled_end_at=started_at where id=$1", [session]), /class_session_time_order/); });
  await test('device returns still work after the workflow migration', async () => {
    await db.exec("insert into equipment(name,asset_code) values ('Laptop','CL3-01');");
    await db.query("select timed_borrow_device($1,'CL3-01',(now() at time zone 'Asia/Manila')::date,'09171234567','juan@example.com',null,1000)", [pupil]);
    const approval = (await db.query("select approval_code from profiles where id=$1", [admin])).rows[0].approval_code;
    await db.query("select timed_return_device('CL3-01',$1,500)", [approval]);
    assert.equal((await db.query("select status from equipment where asset_code='CL3-01'")).rows[0].status, 'Available');
    assert.equal((await db.query("select return_approved_by from borrowing_logs")).rows[0].return_approved_by, admin);
  });
  console.log(checks + ' workflow database checks passed in isolated local PostgreSQL');
  await db.close();
})().catch(error => { console.error(error); process.exitCode = 1; });
