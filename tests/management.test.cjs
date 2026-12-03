/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module'), ts = require('typescript');
function load(file, mocks = {}) {
  const filename = path.resolve(file), m = new Module(filename);
  m.paths = Module._nodeModulePaths(path.dirname(filename));
  const original = m.require.bind(m);
  m.require = id => mocks[id] || (id.startsWith('@/') ? load(id.slice(2) + '.ts', mocks) : id.startsWith('./') ? load(path.join(path.dirname(filename), id + '.ts'), mocks) : original(id));
  m._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
  return m.exports;
}
const {isValidName,isValidLrn,isFacebookLink}=load('lib/validation.ts');
const {studentErrors}=load('lib/student-validation.ts');
const {equipmentAsset,equipmentErrors}=load('lib/equipment-validation.ts');
const {matchesSearch,inDateRange}=load('lib/search.ts');
const request=body=>new Request('https://school.test/api/admin/equipment',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
test('names accept accents and punctuation but no numbers; LRNs preserve leading zeroes',()=>{
 for(const name of ['José Dela Cruz',"Anne-Marie O’Neil",'JUAN JR.'])assert.equal(isValidName(name),true);
 for(const name of ['123','Juan 12','','@JUAN'])assert.equal(isValidName(name),false);
 assert.equal(isValidLrn('001234567890'),true);
 for(const lrn of ['12345678901','1234567890123','12345678901A'])assert.equal(isValidLrn(lrn),false);
});
test('grade-specific student rules and Facebook URL validation return precise fields',()=>{
 const base={studentNumber:'001234567890',name:'JUAN CRUZ',grade:'GRADE 7',section:'A',status:'Active'};
 assert.deepEqual(studentErrors(base),{});
 assert.deepEqual(studentErrors({...base,grade:'GRADE 12'}),{}); // strand is optional
 assert.ok(studentErrors({...base,section:''}).section);
 assert.ok(studentErrors({...base,facebook:'Juan Cruz'}).facebook);
 for(const url of ['https://www.facebook.com/juan','https://facebook.com/profile.php?id=123'])assert.equal(isFacebookLink(url),true);
 for(const url of ['juan','https://facebook.com.evil.test/juan','https://facebook.com','javascript:alert(1)'])assert.equal(isFacebookLink(url),false);
});
test('batch and two-digit number produce one canonical asset code',()=>{
 assert.equal(equipmentAsset('cl1','01'),'CL1-01');
 for(const number of ['1','00','001','AB'])assert.equal(equipmentAsset('CL1',number),'');
 const base={type:'Tablet',model:'TAB1',serial:'02',laboratory:'CL3',condition:'Good',status:'Available'};
 assert.deepEqual(equipmentErrors(base),{});
 for(const type of ['Headset','Desktop'])assert.ok(equipmentErrors({...base,type}).type);
});
test('search uses all words and date filters include the Philippine day boundaries',()=>{
 assert.equal(matchesSearch(['JUAN CRUZ','GRADE 11','RIZAL'],' rizal   juan '),true);
 assert.equal(matchesSearch(['JUAN','RIZAL'],'Juan STEM'),false);
 assert.equal(inDateRange('2026-11-27T16:00:00Z','2026-11-28','2026-11-28'),true);
 assert.equal(inDateRange('2026-11-28T16:00:00Z','2026-11-28','2026-11-28'),false);
});
test('equipment registration ignores supplied asset codes and returns the persisted QR value',async()=>{
 let saved;
 const supabase={from:()=>({insert:rows=>{saved=rows;return {select:async()=>({data:rows.map(row=>({id:'device',...row}))})};}})};
 const api=load('app/api/admin/equipment/route.ts',{'@/lib/staff':{requireAdmin:async()=>({supabase})}});
 const result=await api.POST(request({type:'Laptop',model:'cl1',serial:'01',assetCode:'WRONG',laboratory:'CL3',condition:'Good',status:'Available'}));
 assert.equal(result.status,201);assert.equal(saved[0].asset_code,'CL1-01');assert.equal((await result.json()).asset_code,'CL1-01');
});
test('deleting transaction measurements calls the restricted RPC',async()=>{
 const calls=[];
 const api=load('app/api/admin/transaction-times/route.ts',{'@/lib/staff':{requireAdmin:async()=>({supabase:{rpc:async(name,args)=>{calls.push([name,args]);return {error:null};}}})}});
 for(const type of ['attendance','borrowing','return'])assert.equal((await api.DELETE(request({id:'record',type}))).status,200);
 assert.equal(calls.length,3);assert.equal(calls[1][0],'delete_transaction_time');
 assert.equal((await api.DELETE(request({id:'record',type:'unknown'}))).status,400);
});
