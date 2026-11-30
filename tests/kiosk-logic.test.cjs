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
const json = { 'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } } };
const post = (url, body) => new Request('https://school.example' + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const KEY = '3f2c1b0a-0000-4000-8000-0000000000aa';

test('CSV import keeps quoted commas together and ignores the Excel byte-order mark', () => {
  const { parseCsv } = load('lib/csv.ts');
  const rows = parseCsv('\uFEFFfull_name,lrn,grade\r\n"Dela Cruz, Juan",123456789012,GRADE 11\r\n\r\n"Santos ""MJ"" Maria",210987654321,GRADE 7\r\n');
  assert.deepEqual(rows, [
    { full_name: 'Dela Cruz, Juan', lrn: '123456789012', grade: 'GRADE 11' },
    { full_name: 'Santos "MJ" Maria', lrn: '210987654321', grade: 'GRADE 7' },
  ]);
  assert.deepEqual(parseCsv('only,a,header'), []);
  assert.equal(parseCsv('a,b\n1').at(0).b, '');
});

test('only the kiosk pages and read-only lookups are public', () => {
  const { isPublicPath, isRateLimitedPublicRequest } = load('lib/routes.ts');
  for (const open of ['/', '/user', '/user/', '/api/kiosk/attendance', '/api/equipment', '/api/subjects', '/api/auth/staff-qr', '/api/auth/staff-pin']) assert.equal(isPublicPath(open), true, open);
  for (const closed of ['/username', '/users', '/admin', '/api/admin/records', '/api/admin/staff-sign-in', '/login']) assert.equal(isPublicPath(closed), false, closed);
  assert.equal(isRateLimitedPublicRequest('/api/kiosk/return', 'POST'), true);
  assert.equal(isRateLimitedPublicRequest('/api/subjects', 'DELETE'), false);
});

function borrowRoute({ overdue = [], rpcError = null, calls = [] } = {}) {
  const query = { select() { return query; }, eq() { return query; }, is() { return query; }, lt() { return query; }, async limit() { return { data: overdue, error: null }; } };
  const db = { from: () => query, rpc: async (name, args) => { calls.push([name, args]); return { data: null, error: rpcError }; } };
  return load('app/api/kiosk/borrowing/route.ts', {
    ...json,
    '@/lib/staff': { serviceClient: () => db },
    '@/lib/kiosk-student': { resolveKioskStudent: async () => ({ id: 'student-1', full_name: 'MARIA SANTOS' }) },
    '@/lib/approval-pin': { isValidPin: value => /^\d{6}$/.test(value), findApproverByPin: async () => 'approver' },
  });
}
const loan = (extra = {}) => ({ fullName: 'Maria Santos', studentNumber: '123456789012', serialCode: 'CL3-01', phone: '09171234567', email: 'maria@example.com', returnDate: new Date(Date.now() + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' }), submissionKey: KEY, ...extra });

test('borrowing refuses past and far-future return dates before touching the database', async () => {
  const calls = [];
  const route = borrowRoute({ calls });
  const day = offset => new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  assert.equal((await route.POST(post('/api/kiosk/borrowing', loan({ returnDate: day(-1) })))).status, 400);
  assert.equal((await route.POST(post('/api/kiosk/borrowing', loan({ returnDate: day(31) })))).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await route.POST(post('/api/kiosk/borrowing', loan({ returnDate: day(30) })))).status, 200);
  assert.equal(calls.length, 1);
});

test('a student with an overdue device cannot borrow another one', async () => {
  const calls = [];
  const response = await borrowRoute({ overdue: [{ equipment: { asset_code: 'CL3-07' } }], calls }).POST(post('/api/kiosk/borrowing', loan()));
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /overdue device \(CL3-07\)/);
  assert.equal(calls.length, 0);
});

test('borrowing maps database failures to readable messages without leaking internals', async () => {
  const unavailable = await borrowRoute({ rpcError: { code: 'P0001', message: 'Device unavailable' } }).POST(post('/api/kiosk/borrowing', loan()));
  assert.equal(unavailable.status, 409);
  assert.match((await unavailable.json()).error, /not available/);
  const broken = await borrowRoute({ rpcError: { code: 'XX000', message: 'relation "borrowing_logs" is broken' } }).POST(post('/api/kiosk/borrowing', loan()));
  assert.equal(broken.status, 503);
  assert.doesNotMatch((await broken.json()).error, /relation/);
});

test('attendance requires a real submission key and hides unexpected database errors', async () => {
  const build = insertError => {
    const query = { select() { return query; }, eq() { return query; }, async maybeSingle() { return { data: { id: 'x', subject_id: 'subject', grade_level: 'GRADE 7', section: 'A', started_at: new Date().toISOString(), late_after_minutes: 15 } }; } };
    const db = { from: table => table === 'attendance_logs' ? { insert: () => ({ select: () => ({ single: async () => ({ data: null, error: insertError }) }) }) } : query };
    return load('app/api/kiosk/attendance/route.ts', {
      ...json, '@/lib/staff': { serviceClient: () => db }, '@/lib/transaction-timing': { transactionDuration: () => null },
      '@/lib/kiosk-student': { resolveKioskStudent: async () => ({ id: 'student', full_name: 'MARIA SANTOS', grade_level: 'GRADE 7', section: 'A' }) },
    });
  };
  const body = extra => ({ role: 'Student', fullName: 'Maria Santos', personQr: 'STUDENT:x', sessionId: '11111111-1111-4111-8111-111111111111', submissionKey: KEY, ...extra });
  assert.equal((await build(null).POST(post('/api/kiosk/attendance', body({ submissionKey: 'not-a-uuid' })))).status, 400);
  const hidden = await build({ code: '42P01', message: 'relation "attendance_logs" does not exist' }).POST(post('/api/kiosk/attendance', body()));
  assert.equal(hidden.status, 503);
  assert.doesNotMatch((await hidden.json()).error, /relation/);
  const rule = await build({ code: 'P0001', message: 'Class section does not match this student' }).POST(post('/api/kiosk/attendance', body()));
  assert.equal(rule.status, 409);
  assert.match((await rule.json()).error, /does not match/);
});

test('Philippine day helper rolls over at Manila midnight, not UTC midnight', () => {
  const { phDay } = load('lib/school.ts');
  assert.equal(phDay(0, Date.parse('2026-11-29T15:59:00Z')), '2026-11-29');
  assert.equal(phDay(0, Date.parse('2026-11-29T16:01:00Z')), '2026-11-30');
  assert.equal(phDay(30, Date.parse('2026-11-29T10:00:00Z')), '2026-12-29');
});
