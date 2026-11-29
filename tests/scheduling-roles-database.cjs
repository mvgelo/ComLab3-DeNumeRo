/* eslint-disable @typescript-eslint/no-require-imports */
const { PGlite } = require("@electric-sql/pglite");
const fs = require("node:fs");
const assert = require("node:assert/strict");

async function run() {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    for (const file of fs.readdirSync("supabase/migrations").filter(name => name.endsWith(".sql") && !/^(0006|0010)/.test(name)).sort()) {
      await db.exec(fs.readFileSync("supabase/migrations/" + file, "utf8").replace("create extension if not exists pgcrypto;",""));
      if (file.startsWith("0001")) await db.exec("grant usage on schema public to anon,authenticated,service_role; grant all on all tables in schema public to authenticated,service_role;");
    }
    const id = number => "00000000-0000-0000-0000-" + String(number).padStart(12,"0");
    const [admin,teacher,other,pupil] = [1,2,3,4].map(id);
    await db.query("insert into auth.users values($1),($2),($3),($4)",[admin,teacher,other,pupil]);
    await db.query("insert into profiles(id,full_name,role) values($1,'ADMIN','Admin'),($2,'TEACHER','Teacher'),($3,'OTHER TEACHER','Teacher'),($4,'STUDENT','Student')",[admin,teacher,other,pupil]);
    const subject = (await db.query("select id from subjects where active limit 1")).rows[0].id;
    const students = (await db.query(`insert into students(student_number,full_name,course,year_level,grade_level,section,qr_registered) values
      ('123456789010','JUAN M. CRUZ','RIZAL','GRADE 7','GRADE 7','RIZAL',true),
      ('123456789011','MARA B. REYES','LUNA','GRADE 7','GRADE 7','LUNA',true) returning id`)).rows;
    const as = async (role, who = "") => { await db.exec("reset role"); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who]); if(role) await db.exec("set role " + role); };
    const check = async (label, test) => { await test(); console.log("PASS",label); };
    const start = new Date(Date.now() + 2 * 86400000).toISOString();
    const end = new Date(Date.parse(start) + 3600000).toISOString();
    const schedule = "select save_class_schedule($1,$2,$3,$4,$5,$6,15,$7,$8) as ids";
    const submit = "select submit_teacher_request($1,'GRADE 7','RIZAL','Please add this section') as id";
    const visit = "select record_visitor_visit($1,$2,$3,$4,$5,$6,$7,$8,500) as recorded";
    let weekly, general;

    await check("Teacher requests stay private, and an admin can approve an assignment exactly once", async () => {
      await as("authenticated",teacher);
      const request = (await db.query(submit,[subject])).rows[0].id;
      await assert.rejects(db.query("select review_teacher_request($1,'Approved','')",[request]),/Admin required/);
      await as("authenticated",other);
      assert.equal((await db.query("select id from teacher_requests")).rows.length,0);
      await as("authenticated",admin);
      await db.query("select review_teacher_request($1,'Approved','Assigned')",[request]);
      await assert.rejects(db.query("select review_teacher_request($1,'Approved','')",[request]),/already been/);
      assert.equal((await db.query("select count(*)::int as n from teacher_assignments where teacher_id=$1",[teacher])).rows[0].n,1);
    });
    await check("Only authorized staff can create sessions, and an admin can choose another teacher and all grades", async () => {
      await as("authenticated",pupil);
      await assert.rejects(db.query(schedule,[teacher,subject,"",[],start,end,[],null]),/cannot manage/);
      await as("authenticated",teacher);
      await assert.rejects(db.query(schedule,[other,subject,"",[],start,end,[],null]),/cannot manage/);
      await assert.rejects(db.query(schedule,[teacher,subject,"GRADE 7",["LUNA"],start,end,[],null]),/assigned/);
      await as("authenticated",admin);
      general = (await db.query(schedule,[other,subject,"",[],start,end,[],null])).rows[0].ids[0];
      assert.deepEqual((await db.query("select teacher_id,grade_level,section from class_sessions where id=$1",[general])).rows[0],
        {teacher_id:other,grade_level:"",section:""});
    });
    await check("All seven repeat days materialize once, keep PHT time, and block future overlaps", async () => {
      await as("authenticated",teacher);
      weekly = (await db.query(schedule,[teacher,subject,"GRADE 7",["RIZAL"],start,end,[1,2,3,4,5,6,7],null])).rows[0].ids;
      assert.ok(weekly.length >= 7);
      const far = new Date(Date.parse(start) + 35*86400000).toISOString();
      const farEnd = new Date(Date.parse(far) + 3600000).toISOString();
      await assert.rejects(db.query(schedule,[teacher,subject,"GRADE 7",["RIZAL"],far,farEnd,[],null]),/overlap/);
      await as("service_role");
      await db.exec("select refresh_class_schedule(); select refresh_class_schedule();");
      const result = await db.query("select count(distinct extract(isodow from started_at at time zone 'Asia/Manila'))::int as days,count(distinct (started_at at time zone 'Asia/Manila')::time)::int as times from class_sessions where repeat_id is not null");
      assert.deepEqual(result.rows[0],{days:7,times:1});
    });
    await check("Upcoming sessions can be edited and deleted, and deleted repeats stay removed", async () => {
      await as("authenticated",other);
      await assert.rejects(db.query("select manage_class_sessions($1,'delete')",[[weekly[0]]]),/Access denied/);
      await as("authenticated",teacher);
      const newStart = new Date(Date.parse(start) + 2*3600000).toISOString();
      const newEnd = new Date(Date.parse(newStart) + 1800000).toISOString();
      await db.query(schedule,[teacher,subject,"GRADE 7",["RIZAL"],newStart,newEnd,[],weekly[0]]);
      await db.query("select manage_class_sessions($1,'delete')",[[weekly[0]]]);
      await as("service_role");
      await db.exec("select refresh_class_schedule()");
      assert.equal((await db.query("select id from class_sessions where id=$1",[weekly[0]])).rows.length,0);
      await as("");
      assert.equal((await db.query("select count(*)::int as n from skipped_class_occurrences")).rows[0].n,1);
      await as("authenticated",teacher);
      await db.query("select manage_class_sessions($1,'stop-repeat')",[[weekly[1]]]);
      await as("service_role"); await db.exec("select refresh_class_schedule()");
      assert.equal((await db.query("select id from class_sessions where repeat_id is not null")).rows.length,0);
    });
    await check("Guests can record attendance, parents save child names, and retries do not duplicate a visit", async () => {
      await as("service_role");
      await db.query(visit,[id(20),"Parent","MARIA R. CRUZ","","JUAN M. CRUZ","GRADE 7","RIZAL",null]);
      await db.query(visit,[id(20),"Parent","MARIA R. CRUZ","","JUAN M. CRUZ","GRADE 7","RIZAL",null]);
      await db.query(visit,[id(21),"Guest","ROMEO R. DIAZ","VISITING SCHOOL","","","",general]);
      const rows=(await db.query("select child_name,session_id from attendance_logs order by submission_key")).rows;
      assert.deepEqual(rows,[{child_name:"JUAN M. CRUZ",session_id:null},{child_name:null,session_id:general}]);
      await as("anon");
      await assert.rejects(db.query(visit,[id(22),"Guest","GUEST","SCHOOL","","","",general]),/permission denied/);
    });
    await check("A verified student can use a general session and the selected teacher can read its attendees", async () => {
      await as("service_role");
      await db.query("insert into attendance_logs(student_id,subject_id,session_id,class_grade_level,class_section) values($1,$2,$3,'GRADE 7','RIZAL')",[students[0].id,subject,general]);
      await as("authenticated",other);
      assert.equal((await db.query("select id from attendance_logs where session_id=$1",[general])).rows.length,2);
      assert.equal((await db.query("select id from students")).rows.length,2);
      await as("authenticated",teacher);
      assert.equal((await db.query("select id from students where id=$1",[students[1].id])).rows.length,0);
    });
    await check("Attendance pages filter parents by role and child name and respect the signed-in teacher", async () => {
      const query = "select page_attendance_records($1,$2,null,null,null,$3,$4) as page";
      await as("authenticated",admin);
      const parent=(await db.query(query,["juan parent","Parent",0,1])).rows[0].page;
      assert.equal(parent.total,1);
      assert.equal(parent.rows[0].child_name,"JUAN M. CRUZ");
      assert.equal(parent.rows[0].student.student_number,null);
      const second=(await db.query(query,["","",1,1])).rows[0].page;
      assert.equal(second.total,3); assert.equal(second.rows.length,1);
      await as("authenticated",other);
      assert.equal((await db.query(query,["","",0,1])).rows[0].page.total,2);
      await as("authenticated",pupil);
      await assert.rejects(db.query(query,["","",0,1]),/Staff access required/);
    });
    await check("Only admins can delete attendance in bulk; deleting a session preserves its attendance", async () => {
      await as("authenticated",other);
      await assert.rejects(db.query("select delete_record_rows('attendance',$1)",[[id(20)]]),/Admin required/);
      await db.query("select manage_class_sessions($1,'delete')",[[general]]);
      await as("authenticated",admin);
      assert.equal((await db.query("select count(*)::int as n from attendance_logs where session_id is null")).rows[0].n,3);
      const ids = (await db.query("select id from attendance_logs order by id limit 2")).rows.map(row=>row.id);
      await db.query("select delete_record_rows('attendance',$1)",[ids]);
      assert.equal((await db.query("select count(*)::int as n from attendance_logs")).rows[0].n,1);
    });
    await check("Review decisions carry the administrator's saved name and decision time",async () => {
      await as("authenticated",teacher);
      const row=(await db.query("select reviewed_by,reviewer_name,reviewed_at from teacher_requests")).rows[0];
      assert.equal(row.reviewed_by,admin); assert.equal(row.reviewer_name,"ADMIN"); assert.ok(row.reviewed_at);
    });
    await check("Visitor attendance requires the external student's 12-digit LRN and deduplicates organizations",async () => {
      await as("service_role");
      const entry = "select record_visitor_visit($1,'Guest','LUIS M. CRUZ',$2,'','','',null,1,'Student from another school',$3)";
      for (const invalid of ["","123","12345678901A"]) await assert.rejects(db.query(entry,[id(31),"NEW SCHOOL",invalid]),/visitor_lrn_valid/);
      await db.query(entry,[id(31)," new  School ","012345678901"]);
      await db.query(entry,[id(32),"NEW SCHOOL","012345678901"]);
      assert.deepEqual((await db.query("select name from guest_organizations where name='NEW SCHOOL'")).rows,[{name:"NEW SCHOOL"}]);
      await as("anon");
      await assert.rejects(db.query("select * from guest_organizations"),/permission denied/);
    });
    await check("Student and visitor attendance are independently filtered and counted",async () => {
      await as("authenticated",admin);
      const report = "select page_attendance_records('NEW SCHOOL',$1,null,null,null,0,1,$2) as report";
      const guests=(await db.query(report,["Student from another school","visitors"])).rows[0].report;
      assert.equal(guests.total,2);assert.equal(guests.rows.length,1);assert.equal(guests.rows[0].student.visitor_lrn,"012345678901");
      assert.equal((await db.query(report,["","students"])).rows[0].report.total,0);
    });
    await check("Teacher scheduling requires a current assignment even for a school-wide session",async () => {
      await as("authenticated",other);
      assert.equal((await db.query("select has_table_privilege(current_user,'public.class_sessions','INSERT') as direct")).rows[0].direct,false);
      await assert.rejects(db.query(schedule,[other,subject,"",[],start,end,[],null]),/assigned/);
    });
    await check("An approved visitor loan stores the external role and LRN and remembers the school",async () => {
      await as("");
      const approval=(await db.query("select approval_code from profiles where id=$1",[admin])).rows[0].approval_code;
      await db.exec("insert into equipment(name,device_type,model,manufacturer_serial,asset_code,status) values('Tablet','Tablet','TAB9','01','TAB9-01','Available')");
      await as("service_role");
      const args=[id(50),"SOFIA M. DIAZ","RIVER SCHOOL","TAB9-01","2099-02-01","09171234567","guest@example.com",null,approval,100,"Student from another school","001234567890"];
      const borrow = "select borrow_as_guest($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)";
      await assert.rejects(db.query(borrow,[...args.slice(0,-1),"123"]),/visitor_lrn_valid/);
      await db.query(borrow,args); await db.query(borrow,args);
      const rows=(await db.query("select s.visitor_lrn,s.visitor_kind from borrowing_logs b join students s on s.id=b.student_id where s.course='RIVER SCHOOL'")).rows;
      assert.deepEqual(rows,[{visitor_lrn:"001234567890",visitor_kind:"Student from another school"}]);
    });
    console.log("13 scheduling, record, and role database checks passed");
  } finally { await db.close(); }
}
run().catch(error => { console.error(error); process.exitCode=1; });
