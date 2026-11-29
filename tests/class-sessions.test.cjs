/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test');const assert=require('node:assert/strict');const ts=require('typescript');const fs=require('fs');const path=require('path');const Module=require('module');
function load(file,mocks={}){const filename=path.resolve(file),m=new Module(filename);m.paths=Module._nodeModulePaths(path.dirname(filename));const original=m.require.bind(m);m.require=id=>mocks[id]||(id.startsWith("@/") ? load(id.slice(2)+".ts",mocks) : original(id));m._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);return m.exports}
const {hashPin,pinMatches,isValidPin}=load('lib/approval-pin.ts');

test('approval PINs are 6 digits, salted, and verified without storing the PIN',()=>{
  assert.equal(isValidPin('123456'),true);
  for(const bad of ['12345','1234567','12345a','',null,123456])assert.equal(isValidPin(bad),false);
  const first=hashPin('482916'),second=hashPin('482916');
  assert.notEqual(first,second);
  assert.equal(first.includes('482916'),false);
  assert.equal(pinMatches('482916',first),true);
  assert.equal(pinMatches('482917',first),false);
  assert.equal(pinMatches('482916',null),false);
  assert.equal(pinMatches('482916','garbage'),false);
});

function attendanceRoute(session,captured){
  const db={from(table){
    if(table==='class_sessions'){const q={select(){return q},eq(){return q},is(){return q},async maybeSingle(){return {data:session,error:null}}};return q}
    if(table==='subjects'){const q={select(){return q},eq(c,v){if(c==='id')captured.subject=v;return q},async maybeSingle(){return {data:{id:'subject-from-session'}}}};return q}
    return {insert(row){captured.row=row;return {select(){return {async single(){return {data:{scanned_at:'2026-10-23T04:05:06Z'},error:null}}}}}}};
  }};
  return load('app/api/kiosk/attendance/route.ts',{'next/server':{NextResponse:{json:(body,init)=>Response.json(body,init)}},'@/lib/staff':{serviceClient:()=>db},'@/lib/transaction-timing':{transactionDuration:()=>null},'@/lib/validation':load('lib/validation.ts'),'@/lib/kiosk-student':{resolveKioskStudent:async()=>({id:'student',full_name:'MARIA SANTOS',grade_level:'GRADE 11',section:'A'})}});
}
const post=(route,body)=>route.POST(new Request('https://school.example/api/kiosk/attendance',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({role:'Student',fullName:'Maria Santos',personQr:'STUDENT:x',submissionKey:'k',...body})}));

test('a student scanning in during the grace period is Present and recorded against the session',async()=>{
  const captured={};const session={id:'s1',subject_id:'subject-from-session',started_at:new Date(Date.now()-5*60000).toISOString(),late_after_minutes:15,grade_level:'GRADE 11',section:'A'};
  const response=await post(attendanceRoute(session,captured),{sessionId:'s1'});const body=await response.json();
  assert.equal(response.status,200);assert.equal(body.status,'Present');assert.equal(captured.row.status,'Present');assert.equal(captured.row.session_id,'s1');assert.equal(captured.subject,'subject-from-session');
});

test('a student scanning in after the Late-after time is marked Late automatically',async()=>{
  const captured={};const session={id:'s1',subject_id:'subject-from-session',started_at:new Date(Date.now()-20*60000).toISOString(),late_after_minutes:15,grade_level:'GRADE 11',section:'A'};
  const response=await post(attendanceRoute(session,captured),{sessionId:'s1'});const body=await response.json();
  assert.equal(response.status,200);assert.equal(body.status,'Late');assert.equal(captured.row.status,'Late');
});

test('a session for another section is refused and a deleted session cannot be used',async()=>{
  const other={id:'s1',subject_id:'x',started_at:new Date().toISOString(),late_after_minutes:15,grade_level:'GRADE 12',section:'B'};
  assert.equal((await post(attendanceRoute(other,{}),{sessionId:'s1'})).status,403);
  assert.equal((await post(attendanceRoute(null,{}),{sessionId:'gone'})).status,409);
});

test('ended and scheduled classes allow attendance when the registered section matches', async()=>{
 for(const offset of [-120,60]) {
  const session={id:'s1',subject_id:'subject-from-session',started_at:new Date(Date.now()+offset*60000).toISOString(),ended_at:offset<0?new Date().toISOString():null,scheduled_end_at:new Date(Date.now()+(offset+60)*60000).toISOString(),late_after_minutes:15,grade_level:'GRADE 11',section:'A'};
  assert.equal((await post(attendanceRoute(session,{}),{sessionId:'s1'})).status,200);
 }
});

test('subject-only attendance saves without an old session ID', async () => {
  const captured = {};
  const response = await post(attendanceRoute(null, captured), { subjectId: 'subject-from-session', attendanceMode: 'subject' });
  assert.equal(response.status, 200);
  assert.equal(captured.row.session_id, null);
  assert.equal(captured.row.status, 'Present');
});

test('weekly repeat dates use the Philippine start day and include the final matching weekday', () => {
  const { weeklyOccurrences } = load('lib/class-session.ts');
  assert.equal(weeklyOccurrences('2027-01-10T16:30:00.000Z', '2027-02-01'), 4);
  assert.equal(weeklyOccurrences('2027-01-10T16:30:00.000Z', '2027-01-17'), 0);
  assert.equal(weeklyOccurrences('2027-01-10T16:30:00.000Z', '2027-02-31'), 0);
});
