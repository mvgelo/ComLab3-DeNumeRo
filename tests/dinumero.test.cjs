/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
function load(file) {
  const filename = path.resolve(file);
  const compiled = new Module(filename);
  compiled.paths = Module._nodeModulePaths(path.dirname(filename));
  const originalRequire = compiled.require.bind(compiled);
  compiled.require = id => id.startsWith('@/') ? load(`${id.slice(2)}.ts`) : originalRequire(id);
  compiled._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
  return compiled.exports;
}
const { expandAssignments } = load('lib/assignments.ts');
const { resolveKioskStudent } = load('lib/kiosk-student.ts');
function database(rows) {
  return { from() {
    let filters = [], inserted;
    const q = { select() { return q; }, eq(key, value) { filters.push([key, value]); return q; }, insert(row) { inserted = { id: 'new-student', ...row }; rows.push(inserted); return q; }, async single() { return { data: inserted }; }, async maybeSingle() { return { data: rows.find(row => filters.every(([key,value]) => row[key] === value)) || null }; } };
    return q;
  } };
}
const registered = { id: 'abc', student_number: '123456789012', full_name: 'JUAN CRUZ', role: 'Student', grade_level: 'GRADE 7', section: 'A', status: 'Active', qr_registered: true };
test('multi-section assignments are normalized and deduplicated', () => {
  const result = expandAssignments([{ subjectId: 'math', grade: 'grade 7', section: 'A, B; a\nC' }]);
  assert.deepEqual(result.map(r => r.section), ['A','B','C']);
  assert.equal(result[0].grade_level, 'GRADE 7');
  assert.throws(() => expandAssignments([{ subjectId: 'math', grade: '', section: 'A' }]));
});
test('active registered QR succeeds', async () => assert.equal((await resolveKioskStudent(database([registered]), { personQr: 'STUDENT:abc', fullName: 'Juan Cruz' })).id, 'abc'));
test('inactive, deleted and manual-only records cannot use a QR', async () => {
  for (const rows of [[], [{ ...registered, status: 'Inactive' }], [{ ...registered, qr_registered: false }]]) await assert.rejects(resolveKioskStudent(database(rows), { personQr: 'STUDENT:abc', fullName: 'Juan Cruz' }), /inactive or deleted/);
});
test('inactive students can enter manually without duplicating or reactivating their account', async () => {
  const rows = [{ ...registered, status: 'Inactive' }];
  const result = await resolveKioskStudent(database(rows), { studentNumber: '123456789012', fullName: 'Juan Cruz', grade: 'GRADE 7', section: 'A' });
  assert.equal(result.id, 'abc'); assert.equal(result.grade_level, 'GRADE 7'); assert.equal(rows.length, 1); assert.equal(rows[0].status, 'Inactive');
});
test('manual entry never creates a student account', async () => {
  const rows = [];
  await assert.rejects(resolveKioskStudent(database(rows), { studentNumber: '123456789013', fullName: 'Maria Cruz', grade: 'GRADE 8', section: 'B' }), /No registered account/);
  assert.equal(rows.length, 0);
});
test('mismatched names and incomplete manual details are rejected', async () => {
  await assert.rejects(resolveKioskStudent(database([registered]), { studentNumber: '123456789012', fullName: 'Someone Else', grade: 'GRADE 8', section: 'B' }), /full name/);
  await assert.rejects(resolveKioskStudent(database([]), { studentNumber: '123456789012', fullName: 'Juan Cruz' }), /Manual entry requires/);
});

test('manual entry requires every identity and academic field to match',async()=>{
 const record={...registered,grade_level:'GRADE 11',section:'RIZAL',strand:'STEM'};
 const good={studentNumber:'123456789012',fullName:'Juan Cruz',grade:'GRADE 11',section:'RIZAL',strand:'STEM'};
 assert.equal((await resolveKioskStudent(database([record]),good)).id,'abc');
 for(const field of ['fullName','grade','section','strand'])await assert.rejects(resolveKioskStudent(database([record]),{...good,[field]:'WRONG'}),/do not match/);
 await assert.rejects(resolveKioskStudent(database([record]),{...good,studentNumber:'999999999999'}),/No registered account/);
});
