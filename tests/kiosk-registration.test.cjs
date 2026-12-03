/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

function load(file, stubs = {}) {
  const filename = path.resolve(file);
  const compiled = new Module(filename);
  compiled.paths = Module._nodeModulePaths(path.dirname(filename));
  const originalRequire = compiled.require.bind(compiled);
  compiled.require = id => id in stubs ? stubs[id] : id.startsWith('@/') ? load(`${id.slice(2)}.ts`, stubs) : originalRequire(id);
  compiled._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
  return compiled.exports;
}

// A small in-memory stand-in for the Supabase query builder: enough for select / eq / update / insert.
function database(rows) {
  return {
    from() {
      const filters = [];
      let change = null, added = null;
      const matching = () => rows.filter(row => filters.every(([key, value]) => row[key] === value));
      const finish = () => {
        if (added) { const row = { id: 'new-' + (rows.length + 1), ...added }; rows.push(row); return [row]; }
        if (change) { const hit = matching(); hit.forEach(row => Object.assign(row, change)); return hit; }
        return matching();
      };
      const q = {
        select() { return q; },
        eq(key, value) { filters.push([key, value]); return q; },
        update(values) { change = values; return q; },
        insert(values) { added = values; return q; },
        async single() { const hit = finish(); return { data: hit[0] ?? null, error: hit[0] ? null : { message: 'none' } }; },
        async maybeSingle() { const hit = finish(); return { data: hit[0] ?? null, error: null }; },
      };
      return q;
    },
  };
}

const { resolveKioskStudent, unregisteredStudent } = load('lib/kiosk-student.ts');
const { schoolYear } = load('lib/school.ts');
const details = { studentNumber: '123456789012', fullName: 'Juan Cruz', grade: 'GRADE 7', section: 'Rizal', strand: '' };
const registered = { id: 'abc', student_number: '123456789012', full_name: 'JUAN CRUZ', role: 'Student', grade_level: 'GRADE 7', section: 'A', status: 'Active', qr_registered: true };

test('school year starts in June and May still belongs to the year that is ending', () => {
  assert.equal(schoolYear('2026-06-15T04:00:00Z'), 'S.Y. 2026-2027');
  assert.equal(schoolYear('2027-04-30T04:00:00Z'), 'S.Y. 2026-2027');
  assert.equal(schoolYear('2027-05-20T04:00:00Z'), 'S.Y. 2026-2027');
  assert.equal(schoolYear('2027-06-10T04:00:00Z'), 'S.Y. 2027-2028');
  assert.equal(schoolYear('2027-01-02T04:00:00Z'), 'S.Y. 2026-2027');
});

test('school year follows Philippine time at the June boundary', () => {
  // 17:00 UTC on 31 May is already 1 June in Manila.
  assert.equal(schoolYear('2026-05-31T17:00:00Z'), 'S.Y. 2026-2027');
  assert.equal(schoolYear('2026-05-31T15:00:00Z'), 'S.Y. 2025-2026');
});

test('choosing No logs the visit under an unregistered row, never a registered one', async () => {
  const rows = [];
  const student = await resolveKioskStudent(database(rows), { ...details, unregistered: 'true' });
  assert.equal(rows.length, 1);
  assert.equal(student.id, rows[0].id);
  assert.equal(rows[0].qr_registered, false);
  assert.equal(rows[0].full_name, 'JUAN CRUZ');
  assert.equal(rows[0].section, 'RIZAL');
});

test('a second visit with No reuses the same row', async () => {
  const rows = [];
  const db = database(rows);
  await resolveKioskStudent(db, { ...details, unregistered: 'true' });
  await resolveKioskStudent(db, { ...details, section: 'Luna', unregistered: 'true' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].section, 'LUNA');
});

test('No cannot be used to skip the checks on a registered Student ID', async () => {
  await assert.rejects(resolveKioskStudent(database([registered]), { ...details, unregistered: 'true' }), /already registered/);
});

test('pending-loan lookups never create a row', async () => {
  const rows = [];
  assert.equal(await unregisteredStudent(database(rows), details, false), null);
  assert.equal(rows.length, 0);
});

test('No still needs valid details', async () => {
  await assert.rejects(resolveKioskStudent(database([]), { ...details, studentNumber: '12', unregistered: 'true' }), /12-digit/);
  await assert.rejects(resolveKioskStudent(database([]), { ...details, section: '', unregistered: 'true' }), /grade level and section/);
});

test('registered students still need matching details without the No flag', async () => {
  await assert.rejects(resolveKioskStudent(database([]), details), /No registered account/);
});

test('strand is optional when typing details, and only compared when one is given', async () => {
  const senior = { ...registered, grade_level: 'GRADE 11', section: 'RIZAL', strand: 'STEM' };
  const typed = { studentNumber: '123456789012', fullName: 'Juan Cruz', grade: 'GRADE 11', section: 'Rizal' };
  assert.equal((await resolveKioskStudent(database([senior]), typed)).id, 'abc');
  await assert.rejects(resolveKioskStudent(database([senior]), { ...typed, strand: 'ABM' }), /strand/);
  const created = [];
  await resolveKioskStudent(database(created), { ...typed, unregistered: 'true' });
  assert.equal(created.length, 1);
});

test('a guest who is a student from another school needs an LRN, grade and section', () => {
  const { guestDetailsError } = load('lib/guest.ts');
  const base = { fullName: 'Ana Reyes', organization: 'Laguna State Polytechnic University', visitorKind: 'Student from another school', visitorLrn: '123456789012', visitorGrade: '1st Year', visitorSection: 'BSIT 1A' };
  assert.equal(guestDetailsError(base), '');
  assert.match(guestDetailsError({ ...base, visitorSection: '' }), /section/);
  assert.match(guestDetailsError({ ...base, visitorGrade: '' }), /section/);
  assert.equal(guestDetailsError({ ...base, visitorKind: 'Parent', visitorLrn: '', visitorGrade: '', visitorSection: '' }), '');
});
