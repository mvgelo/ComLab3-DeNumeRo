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
const post = body => new Request('https://school.example/api/kiosk/return', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const { deviceCode } = load('lib/device-code.ts');
const { sessionSchedule, isSessionActive } = load('lib/class-session.ts');
const { studentErrors } = load('lib/student-validation.ts');

test('device QR values reject email, student, approval and sign-in payloads', () => {
  for (const value of ['juan@example.com', 'STUDENT:abc', 'ADMIN:abc', 'STAFF:abc', 'mailto:juan@example.com', '{"email":"juan@example.com"}', '', null]) assert.equal(deviceCode(value), null);
  assert.equal(deviceCode(' cl3-01 '), 'CL3-01');
});
test('scheduled, ended and expired classes are labeled inactive; exact end boundary is inactive', () => {
  const now = Date.parse('2026-11-27T03:00:00Z');
  const session = { started_at: '2026-11-27T02:00:00Z', scheduled_end_at: '2026-11-27T04:00:00Z', ended_at: null };
  assert.equal(isSessionActive(session, now), true);
  assert.equal(isSessionActive({ ...session, started_at: '2026-11-27T04:00:00Z' }, now), false);
  assert.equal(isSessionActive({ ...session, ended_at: '2026-11-27T02:30:00Z' }, now), false);
  assert.equal(isSessionActive({ ...session, scheduled_end_at: '2026-11-27T03:00:00Z' }, now), false);
});
test('PHT schedules are saved in UTC and invalid schedules are rejected', () => {
  const now = Date.parse('2026-11-27T03:00:00Z');
  assert.deepEqual(sessionSchedule('2026-11-27T12:00:00+08:00', '2026-11-27T13:00:00+08:00', now), { started_at: '2026-11-27T04:00:00.000Z', scheduled_end_at: '2026-11-27T05:00:00.000Z' });
  for (const [start, end] of [['bad', 'bad'], [undefined, undefined], ['2026-11-27T12:00+08:00', '2026-11-27T11:00+08:00']]) assert.equal(sessionSchedule(start, end, now), null);
});
test('registration identifies each invalid field and accepts valid optional contacts', () => {
  const good = { name: 'Juan Cruz', studentNumber: '123456789012', grade: 'GRADE 11', section: 'RIZAL', strand: 'STEM', status: 'Active', email: 'juan@example.com', phone: '09171234567' };
  assert.deepEqual(studentErrors(good), {});
  assert.deepEqual(Object.keys(studentErrors({ ...good, phone: '123', email: 'invalid' })).sort(), ['email', 'phone']);
  assert.deepEqual(studentErrors({ ...good, phone: '', email: '' }), {});
  assert.ok(studentErrors({ ...good, grade: 'GRADE 15' }).grade);
});
function returnRoute({ pinApproval = '00000000-0000-0000-0000-000000000002', rpcError = null, rateAllowed = true } = {}) {
  const calls = [];
  const db = { rpc: async (name, args) => { calls.push({ name, args }); return name === 'consume_request_limit' ? { data: rateAllowed, error: null } : { data: null, error: rpcError }; } };
  const route = load('app/api/kiosk/return/route.ts', { '@/lib/staff': { serviceClient: () => db }, '@/lib/approval-pin': { isValidPin: value => /^\d{6}$/.test(value), findApproverByPin: async () => pinApproval } });
  return { route, calls };
}
test('return uses only asset and approval; no student ID or QR is needed', async () => {
  const { route, calls } = returnRoute();
  const response = await route.POST(post({ serialCode: 'cl3-01', approvalQr: 'ADMIN:00000000-0000-0000-0000-000000000002' }));
  assert.equal(response.status, 200);
  assert.deepEqual(calls[0], { name: 'timed_return_device', args: { asset: 'CL3-01', approval: '00000000-0000-0000-0000-000000000002', duration: null } });
});
test('email in asset field is refused before touching the database', async () => {
  const { route, calls } = returnRoute();
  assert.equal((await route.POST(post({ serialCode: 'juan@example.com', approvalPin: '123456' }))).status, 400);
  assert.equal(calls.length, 0);
});
test('PIN returns succeed, while invalid PIN and missing approval cannot return devices', async () => {
  assert.equal((await returnRoute().route.POST(post({ serialCode: 'CL3-01', approvalPin: '123456' }))).status, 200);
  assert.equal((await returnRoute({ pinApproval: null }).route.POST(post({ serialCode: 'CL3-01', approvalPin: '123456' }))).status, 403);
  assert.equal((await returnRoute().route.POST(post({ serialCode: 'CL3-01' }))).status, 403);
  assert.equal((await returnRoute({ rateAllowed: false }).route.POST(post({ serialCode: 'CL3-01', approvalPin: '123456' }))).status, 429);
});
test('returns distinguish a missing device from a missing active loan', async () => {
  for (const [message, status, expected] of [['Device not found', 404, /not registered/], ['No single active loan', 409, /no active borrowing/]]) {
    const response = await returnRoute({ rpcError: { message, code: 'P0001' } }).route.POST(post({ serialCode: 'CL3-01', approvalPin: '123456' }));
    assert.equal(response.status, status);
    assert.match((await response.json()).error, expected);
  }
});
test('admin return rejects teachers before service access', async () => {
  const route = load('app/api/admin/returns/route.ts', { '@/lib/staff': { requireAdmin: async () => ({ error: Response.json({ error: 'Administrator required' }, { status: 403 }) }), serviceClient: () => { throw Error('Must not access service'); } } });
  assert.equal((await route.POST(post({ assetCode: 'CL3-01' }))).status, 403);
});
test('device catalogue can reach records beyond the first six', async () => {
  const all = Array.from({ length: 14 }, (_, i) => ({ asset_code: 'CL3-' + String(i + 1).padStart(2, '0'), name: 'Laptop', status: 'Available' }));
  const query = { select() { return query; }, is() { return query; }, eq() { return query; }, order() { return query; }, async range(a, b) { return { data: all.slice(a, b + 1), count: all.length }; } };
  const route = load('app/api/equipment/route.ts', { '@/lib/staff': { serviceClient: () => ({ from: () => query }) } });
  const pages = [];
  for (let page = 0; page < 3; page++) pages.push(await (await route.GET(new Request('https://school.example/api/equipment?list=true&status=Available&page=' + page))).json());
  assert.deepEqual(pages.map(page => page.devices.length), [6, 6, 2]);
  assert.equal(pages[2].devices[1].assetCode, 'CL3-14');
  assert.equal(pages[2].hasMore, false);
});
