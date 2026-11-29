/* eslint-disable @typescript-eslint/no-require-imports */
const {test}=require('node:test');const assert=require('node:assert/strict');const ts=require('typescript');const fs=require('fs');const path=require('path');const Module=require('module');
function load(file,mocks={}){const filename=path.resolve(file),m=new Module(filename);m.paths=Module._nodeModulePaths(path.dirname(filename));const original=m.require.bind(m);m.require=id=>mocks[id]||(id.startsWith("@/") ? load(id.slice(2)+".ts",mocks) : original(id));m._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,filename);return m.exports}
let rpcResult={data:true,error:null};
const security=load('lib/request-security.ts',{'@/lib/staff':{serviceClient:()=>({rpc:async()=>rpcResult})}});
const {csvCell}=load('lib/csv.ts');
const request=(body,headers={})=>new Request('https://school.example/api/kiosk/attendance',{method:'POST',headers:{'content-type':'application/json',origin:'https://school.example',...headers},body});
test('valid same-origin request accepted',async()=>assert.equal(await security.validateApiRequest(request(JSON.stringify({fullName:'Juan',records:[{name:'Maria'}]}))),null));
test('cross-site writes rejected',async()=>assert.equal((await security.validateApiRequest(request('{}',{origin:'https://attacker.example'}))).status,403));
test('form content types and invalid JSON rejected',async()=>{assert.equal((await security.validateApiRequest(request('{}',{'content-type':'text/plain'}))).status,415);assert.equal((await security.validateApiRequest(request('{'))).status,400)});
test('oversized streaming body rejected without trusting content-length',async()=>assert.equal((await security.validateApiRequest(request(JSON.stringify({name:'a'.repeat(600000)})))).status,413));
test('arrays, object-valued names and prototype keys rejected',async()=>{for(const body of ['[]','{"fullName":{}}','{"__proto__":"x"}','{"records":{}}','{"regenerateQr":"yes"}'])assert.equal((await security.validateApiRequest(request(body))).status,400)});
test('rate limiter rejects excess and fails closed on unavailable database',async()=>{rpcResult={data:false,error:null};assert.equal((await security.limitPublicRequest(request('{}'))).status,429);rpcResult={data:null,error:{message:'missing RPC'}};assert.equal((await security.limitPublicRequest(request('{}'))).status,503)});
test('CSV cells do not execute spreadsheet formulas',()=>{for(const v of ['=1+1','+SUM(A1)','-1+2','@SUM(1)','  =cmd','\tcmd'])assert.ok(csvCell(v).startsWith('"\''));assert.equal(csvCell('Juan "Cruz"'),'"Juan ""Cruz"""')});
test('public student lookup only returns contacts for possession of an active registration QR',async()=>{let columns='';const q={select(c){columns=c;return q},eq(){return q},async maybeSingle(){return {data:{full_name:'TEST',student_number:'123',role:'Student',status:'Active',phone:'SECRET',email:'SECRET',facebook:'SECRET'}}}};const route=load('app/api/student/route.ts',{'@/lib/staff':{serviceClient:()=>({from:()=>q})}});assert.equal((await route.GET(new Request('https://school.example/api/student?code=123'))).status,400);const response=await route.GET(new Request('https://school.example/api/student?code=STUDENT:00000000-0000-0000-0000-000000000003'));assert.equal(response.status,200);const body=await response.json();for(const key of ['phone','email','facebook']){assert.equal(body[key],'SECRET');assert.ok(columns.includes(key))}assert.equal(response.headers.get('cache-control'),'no-store')});

test('admin guard rejects anonymous and non-admin accounts',async()=>{for(const [user,role,status] of [[null,null,401],[{id:'teacher'},'Teacher',403],[{id:'student'},'Student',403]]){const chain={select(){return chain},eq(){return chain},async maybeSingle(){return {data:{role}}}};const staff=load('lib/staff.ts',{'@/lib/supabase/server':{createClient:async()=>({auth:{getUser:async()=>({data:{user}})},from:()=>chain})}});assert.equal((await staff.requireAdmin()).error.status,status)}});
test('retired staff QR rejects all tokens before touching the database',async()=>{const route=load('app/api/auth/staff-qr/route.ts',{'@/lib/staff':{serviceClient:()=>{throw new Error('must not query')}},'@/lib/supabase/server':{}});for(const code of ['ADMIN:abc','STAFF:short','STUDENT:abc','STAFF:'+'a'.repeat(43)])assert.equal((await route.POST(request(JSON.stringify({code})))).status,410)});

const timing=load('lib/transaction-timing.ts');
test('timing rejects invalid values and preserves missing samples',()=>{
  for(const value of [undefined,null,'','-1','1.2','Infinity','86400001','text',{},42]) assert.equal(timing.transactionDuration(value),null);
  assert.equal(timing.transactionDuration('0'),0);assert.equal(timing.transactionDuration('62000'),62000);
  assert.equal(timing.formatDuration(62000),'1 min 2.0 sec');
});
test('inactive and deleted QR lookups never disclose contacts',async()=>{
  for(const row of [null,{status:'Inactive',full_name:'PRIVATE',phone:'SECRET'}]) {
    const q={select(){return q},eq(){return q},async maybeSingle(){return {data:row}}};
    const route=load('app/api/student/route.ts',{'@/lib/staff':{serviceClient:()=>({from:()=>q})}});
    const response=await route.GET(new Request('https://school.example/api/student?code=STUDENT:00000000-0000-0000-0000-000000000003'));
    assert.equal(response.status,404); const body=await response.json();assert.match(body.error,/administrator/);assert.equal(body.phone,undefined);
  }
});
test('public availability response strips all borrower details',async()=>{
  const q={select(){return q},is(){return q},order(){return q},async range(){return {data:[{asset_code:'CL3-01',name:'Laptop',status:'Borrowed',student_id:'PRIVATE',borrowing_logs:[{due_at:'2026-11-01',student_id:'PRIVATE',contact_phone:'SECRET'}]}]}}};
  const route=load('app/api/equipment/route.ts',{'@/lib/staff':{serviceClient:()=>({from:()=>q})}});
  const response=await route.GET(new Request('https://school.example/api/equipment?list=true'));
  const body=await response.json();assert.equal(body.devices[0].estimatedReturn,'2026-11-01');assert.equal(body.devices[0].status,'Borrowed');assert.ok(!JSON.stringify(body).includes('PRIVATE'));assert.ok(!JSON.stringify(body).includes('SECRET'));
});

test('attendance confirmation uses the saved timestamp and verified name',async()=>{
  let inserted;
  const db={from(table){if(table==='class_sessions'){const q={select(){return q},eq(){return q},is(){return q},async maybeSingle(){return {data:{id:'session',subject_id:'subject',grade_level:'GRADE 7',section:'A',started_at:new Date().toISOString(),late_after_minutes:15}}}};return q}if(table==='subjects'){const q={select(){return q},eq(){return q},async maybeSingle(){return {data:{id:'subject'}}}};return q}
    return {insert(row){inserted=row;return {select(){return {async single(){return {data:{scanned_at:'2026-10-23T04:05:06Z'},error:null}}}}}}};
  }};
  const route=load('app/api/kiosk/attendance/route.ts',{'@/lib/staff':{serviceClient:()=>db},'@/lib/transaction-timing':timing,'@/lib/validation':load('lib/validation.ts'),'@/lib/kiosk-student':{resolveKioskStudent:async()=>({id:'student',full_name:'VERIFIED NAME',grade_level:'GRADE 7',section:'A'})}});
  const response=await route.POST(request(JSON.stringify({role:'Student',fullName:'Provided Name',personQr:'STUDENT:abc',sessionId:'session',submissionKey:'unique',durationMs:'2500'})));
  const body=await response.json();assert.equal(response.status,200);assert.equal(body.fullName,'VERIFIED NAME');assert.equal(body.recordedAt,'2026-10-23T04:05:06Z');assert.equal(inserted.duration_ms,2500);
});
