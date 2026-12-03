/* eslint-disable @typescript-eslint/no-require-imports */
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const db=new PGlite();
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;");
 for(const name of fs.readdirSync('supabase/migrations').filter(name=>name.endsWith('.sql')&&name<'0012'&&!/^(0006|0010)/.test(name)).sort()) {await db.exec(fs.readFileSync('supabase/migrations/'+name,'utf8').replace('create extension if not exists pgcrypto;',''));if(name.startsWith('0001'))await db.exec('grant usage on schema public to anon,authenticated,service_role;grant all on all tables in schema public to anon,authenticated,service_role;');}
 let count=0;async function test(name,fn){await fn();count++;console.log('PASS',name);}
 const admin='00000000-0000-0000-0000-000000000001',teacher='00000000-0000-0000-0000-000000000002';
 await db.query("insert into auth.users values($1),($2)",[admin,teacher]);
 await db.query("insert into profiles(id,full_name,role) values($1,'TEST ADMIN','Admin'),($2,'TEST TEACHER','Teacher')",[admin,teacher]);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[admin]);
 const subject=(await db.query('select id from subjects limit 1')).rows[0].id;
 const pupil=(await db.query("insert into students(student_number,full_name,role,course,year_level,grade_level,section,strand,qr_registered) values('123456789012','JUAN CRUZ','Student','RIZAL','GRADE 11','GRADE 11','RIZAL','STEM',true) returning id")).rows[0].id;
 await test('registered student validation rejects numeric names, malformed LRNs, missing section; strand is optional',async()=>{
  for(const patch of ["full_name='JUAN 123'","student_number='123'","section=''","facebook='juan.cruz'"])await assert.rejects(db.exec('update students set '+patch));
  await db.exec("update students set strand=''"); // optional for every grade
  await db.exec("update students set facebook='https://www.facebook.com/juan.cruz'");
 });
 await test('sections belong to their own grade',async()=>{
  await db.query("insert into teacher_assignments(teacher_id,subject_id,grade_level,section) values($1,$2,'GRADE 12','RIZAL')",[teacher,subject]);
  const options=(await db.query('select school_options() as value')).rows[0].value;
  assert.deepEqual(options.sections,[{grade:'GRADE 11',section:'RIZAL'},{grade:'GRADE 12',section:'RIZAL'}]);
 });
 await test('deleted choices stay removed after migration reruns and retain historical records',async()=>{
  await db.exec("update school_choices set active=false where kind='section' and grade='GRADE 12' and label='RIZAL';update school_choices set active=false where kind='strand' and label='ABM'");
  await db.exec(fs.readFileSync('supabase/migrations/0009_school_management.sql','utf8'));
  await db.exec(fs.readFileSync('supabase/migrations/0011_class_and_kiosk_workflows.sql','utf8'));
  const options=(await db.query('select school_options() as value')).rows[0].value;
  assert.equal(options.sections.some(x=>x.grade==='GRADE 12'),false);assert.equal(options.strands.includes('ABM'),false);
  assert.equal((await db.query("select count(*)::int as n from teacher_assignments where grade_level='GRADE 12'")).rows[0].n,1);
 });
 await test('bulk student editing changes name and LRN and rolls back every row on an invalid record',async()=>{
  const row={id:pupil,name:'MARIA CRUZ',studentNumber:'123456789013',grade:'GRADE 11',section:'RIZAL',strand:'STEM',status:'Active'};
  await db.query('select save_registered_students($1::jsonb)',[JSON.stringify([row])]);
  assert.equal((await db.query('select full_name,student_number from students')).rows[0].student_number,'123456789013');
  await assert.rejects(db.query('select save_registered_students($1::jsonb)',[JSON.stringify([{...row,name:'CHANGED NAME'},{...row,studentNumber:'bad'}])]));
  assert.equal((await db.query('select full_name from students')).rows[0].full_name,'MARIA CRUZ');
 });
 await test('student contact edits save and can clear a contact without replacing other fields',async()=>{
  const row={id:pupil,name:'MARIA CRUZ',studentNumber:'123456789013',grade:'GRADE 11',section:'RIZAL',strand:'STEM',status:'Active'};
  const save=patch=>db.query('select save_registered_students($1::jsonb)',[JSON.stringify([{...row,...patch}])]);
  await save({phone:'+639171234567',email:'maria@example.test',facebook:'https://www.facebook.com/maria'});
  await save({facebook:''});
  assert.deepEqual((await db.query('select phone,email,facebook from students where id=$1',[pupil])).rows[0],
    {phone:'+639171234567',email:'maria@example.test',facebook:null});
 });
 let device;
 await test('equipment asset codes are deterministically derived and reject invalid types/numbers',async()=>{
  device=(await db.query("insert into equipment(name,asset_code,device_type,model,manufacturer_serial) values('wrong','WRONG','TABLET','tab1','01') returning id,asset_code")).rows[0];assert.equal(device.asset_code,'TAB1-01');
  await assert.rejects(db.query("update equipment set manufacturer_serial='PF1234'"));await assert.rejects(db.query("update equipment set manufacturer_serial='00'"));await assert.rejects(db.query("update equipment set device_type='HEADSET'"));
 });
 await test('bulk equipment edits derive the updated QR code and roll back failed lists',async()=>{
  const row={id:device.id,type:'TABLET',model:'TAB2',serial:'02',laboratory:'CL3',condition:'Good',status:'Available'};
  await db.query('select save_equipment($1::jsonb)',[JSON.stringify([row])]);assert.equal((await db.query('select asset_code from equipment')).rows[0].asset_code,'TAB2-02');
  await assert.rejects(db.query('select save_equipment($1::jsonb)',[JSON.stringify([{...row,model:'TAB3'},{...row,serial:'bad'}])]));assert.equal((await db.query('select asset_code from equipment')).rows[0].asset_code,'TAB2-02');
 });
 await test('a teacher can have more than two sections',async()=>{
  const assignments=['A','B','C','D'].map(section=>({subject_id:subject,grade_level:'GRADE 11',section}));
  await db.query('select save_staff($1::jsonb)',[JSON.stringify([{id:teacher,fullName:'TEACHER UPDATED',role:'Teacher',assignments}])]);
  assert.equal((await db.query('select count(*)::int as n from teacher_assignments')).rows[0].n,4);
 });
 await test('retired sections do not block name edits on existing staff assignments',async()=>{
  await db.exec("update school_choices set active=false where kind='section' and grade='GRADE 11' and label='A'");
  await db.query('select save_staff($1::jsonb)',[JSON.stringify([{id:teacher,fullName:'RENAMED TEACHER',role:'Teacher',assignments:['A','B','C','D'].map(section=>({subject_id:subject,grade_level:'GRADE 11',section}))}])]);
  assert.equal((await db.query('select count(*)::int as n from teacher_assignments')).rows[0].n,4);
  await assert.rejects(db.query('select save_staff($1::jsonb)',[JSON.stringify([{id:teacher,fullName:'123',role:'Teacher',assignments:[]}])]));
 });
 await test('subjects support atomic list editing',async()=>{
  await db.query('select save_subjects($1::jsonb)',[JSON.stringify([{id:subject,code:'NEW',name:'NEW SUBJECT'}])]);assert.equal((await db.query('select code from subjects where id=$1',[subject])).rows[0].code,'NEW');
 });
 let session;
 await test('inactive sessions accept attendance while mismatched sections are rejected',async()=>{
  session=(await db.query("insert into class_sessions(teacher_id,subject_id,grade_level,section,started_at,ended_at,scheduled_end_at) values($1,$2,'GRADE 11','RIZAL',now()-interval '2 hours',now()-interval '1 hour',now()-interval '1 hour') returning id",[teacher,subject])).rows[0].id;
  await db.query("insert into attendance_logs(student_id,subject_id,session_id,class_grade_level,class_section,scanned_by,duration_ms) values($1,$2,$3,'GRADE 11','RIZAL',null,2000)",[pupil,subject,session]);
  assert.equal((await db.query('select status from attendance_logs')).rows[0].status,'Late');
  await assert.rejects(db.query("insert into attendance_logs(student_id,subject_id,session_id,class_grade_level,class_section,scanned_by) values($1,$2,$3,'GRADE 11','WRONG',null)",[pupil,subject,session]),/does not match/);
 });
 await test('deleting timing data preserves attendance and deleting class history preserves the log',async()=>{
  const log=(await db.query('select id from attendance_logs')).rows[0].id;
  await db.exec('set role authenticated');await db.query("select delete_transaction_time($1,'attendance')",[log]);await db.exec('reset role');
  assert.equal((await db.query('select duration_ms from attendance_logs')).rows[0].duration_ms,null);
  assert.equal((await db.query('select count(*)::int as n from attendance_logs')).rows[0].n,1);
  await db.query('delete from class_sessions where id=$1',[session]);assert.equal((await db.query('select session_id from attendance_logs')).rows[0].session_id,null);
 });
 await test('teachers cannot call bulk editing or modify dropdown choices',async()=>{
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[teacher]);await db.exec('set role authenticated');
  for(const name of ['save_equipment','save_subjects','save_staff','save_registered_students'])await assert.rejects(db.query('select '+name+'($1::jsonb)',['[]']),/Admin required/);
  await assert.rejects(db.query("select delete_transaction_time($1,'attendance')",[pupil]),/Admin required/);
  await assert.rejects(db.exec("insert into school_choices(kind,grade,label) values('section','GRADE 7','FORBIDDEN')"));await db.exec('reset role');
 });
 await test('authenticated admins can delete borrowing and return timing samples without editing loans',async()=>{
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[admin]);
  await db.query("select timed_borrow_device($1,'TAB2-02',(now() at time zone 'Asia/Manila')::date,'09171234567','juan@example.com',null,1000)",[pupil]);
  const loan=(await db.query('select id from borrowing_logs')).rows[0].id;
  await db.exec('set role authenticated');
  await db.query("select delete_transaction_time($1,'borrowing')",[loan]);
  await db.query("select delete_transaction_time($1,'return')",[loan]);
  await db.exec('reset role');
  const record=(await db.query('select borrow_duration_ms,returned_at from borrowing_logs')).rows[0];
  assert.equal(record.borrow_duration_ms,null);assert.equal(record.returned_at,null);
 });
 await test('three-year expiry removes accounts and dependent data without falsely returning devices',async()=>{
  await db.query("update students set created_at=now()-interval '3 years'-interval '1 day' where id=$1",[pupil]);await db.exec('select dinumero_maintenance()');
  assert.equal((await db.query('select count(*)::int as n from students')).rows[0].n,0);assert.equal((await db.query('select count(*)::int as n from attendance_logs')).rows[0].n,0);assert.equal((await db.query('select count(*)::int as n from borrowing_logs')).rows[0].n,0);assert.equal((await db.query('select status from equipment')).rows[0].status,'Maintenance');
 });
 await test('one weekly schedule creates each selected section on each Philippine weekday and rejects overlaps atomically',async()=>{
  const schedule="select schedule_classes($1,'GRADE 11',$2::text[],now()+interval '1 day',now()+interval '1 day 2 hours',15,3) as ids";
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[teacher]);
  await db.exec('set role authenticated');
  const result=await db.query(schedule,[subject,['A','B']]);
  assert.equal(result.rows[0].ids.length,6);
  await assert.rejects(db.query(schedule,[subject,['B']]),/overlaps/);
  await assert.rejects(db.query(schedule,[subject,['RIZAL']]),/not assigned/);
  assert.equal((await db.query('select count(*)::int as total from class_sessions')).rows[0].total,6);
  const dates=(await db.query("select distinct (started_at at time zone 'Asia/Manila')::date::text as day from class_sessions order by day")).rows.map(row=>Date.parse(row.day));
  assert.deepEqual(dates.slice(1).map((day,i)=>(day-dates[i])/86400000),[7,7]);
  await db.exec('reset role');
 });
 await test('subject attendance records Present without an active session, while validating the student section and subject',async()=>{
  const fresh=(await db.query("insert into students(student_number,full_name,role,course,year_level,grade_level,section,strand,qr_registered) values('123456789022','JOSE M. REYES','Student','RIZAL','GRADE 11','GRADE 11','RIZAL','STEM',true) returning id")).rows[0].id;
  const insert="insert into attendance_logs(student_id,subject_id,class_grade_level,class_section,status) values($1,$2,'GRADE 11',$3,'Late') returning status,session_id";
  await assert.rejects(db.query(insert,[fresh,subject,'B']),/does not match/);
  await assert.rejects(db.query(insert,[fresh,null,'RIZAL']),/official subject/);
  assert.deepEqual((await db.query(insert,[fresh,subject,'RIZAL'])).rows[0],{status:'Present',session_id:null});
 });
 await test('guest loan creation is atomic and retry-safe, records the approver, and uses normal returns',async()=>{
  await db.exec("update equipment set status='Available' where asset_code='TAB2-02'");
  const approval=(await db.query('select approval_code from profiles where id=$1',[admin])).rows[0].approval_code;
  const submission='00000000-0000-0000-0000-000000000070';
  const issue="select borrow_as_guest($1,'ANA L. REYES','EXAMPLE SCHOOL','TAB2-02',(now() at time zone 'Asia/Manila')::date,'+639181234567','ana@example.test',null,$2,900)";
  await assert.rejects(db.query(issue,[submission,teacher]),/approval/);
  await db.query(issue,[submission,approval]);
  await db.query(issue,[submission,approval]);
  await assert.rejects(db.query(issue,['00000000-0000-0000-0000-000000000071',approval]),/unavailable/);
  const guests=(await db.query("select role,course from students where role='Guest'")).rows;
  assert.deepEqual(guests,[{role:'Guest',course:'EXAMPLE SCHOOL'}]);
  assert.equal((await db.query('select recorded_by from borrowing_logs')).rows[0].recorded_by,admin);
  await db.query("select timed_return_device('TAB2-02',$1,800)",[approval]);
  assert.equal((await db.query('select status from equipment')).rows[0].status,'Available');
 });
 console.log(count+' management database checks passed');await db.close();
})().catch(error=>{console.error(error);process.exitCode=1;});
