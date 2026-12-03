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

const { hashPin } = load('lib/approval-pin.ts');
const { staffByLoginPin, loginPinInUse } = load('lib/staff-sign-in.ts', { '@/lib/supabase/server': { createClient: async () => ({}) } });

// staff_login_codes rows, as the select(...).not('pin_hash','is',null) query returns them.
const database = rows => ({ from: () => ({ select: () => ({ not: async () => ({ data: rows.filter(row => row.pin_hash) }) }) }) });
const rows = [
  { staff_id: 'admin-a', pin_hash: hashPin('482917') },
  { staff_id: 'admin-b', pin_hash: hashPin('730256') },
  { staff_id: 'teacher-c', pin_hash: null },
];

test('a PIN on its own identifies exactly one administrator', async () => {
  assert.deepEqual(await staffByLoginPin(database(rows), '482917'), ['admin-a']);
  assert.deepEqual(await staffByLoginPin(database(rows), '730256'), ['admin-b']);
});

test('a wrong PIN identifies nobody', async () => {
  assert.deepEqual(await staffByLoginPin(database(rows), '111222'), []);
});

test('a PIN already used by another administrator is refused, but your own is not', async () => {
  assert.equal(await loginPinInUse(database(rows), '482917', 'admin-b'), true);
  assert.equal(await loginPinInUse(database(rows), '482917', 'admin-a'), false);
  assert.equal(await loginPinInUse(database(rows), '999123', 'admin-a'), false);
});

test('two administrators who already share a PIN are both reported, so the sign-in can refuse', async () => {
  const shared = [{ staff_id: 'x', pin_hash: hashPin('555123') }, { staff_id: 'y', pin_hash: hashPin('555123') }];
  assert.deepEqual((await staffByLoginPin(database(shared), '555123')).sort(), ['x', 'y']);
});

test('staff QR secrets are sealed, can be opened again, and reject tampering or another key', () => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key-one';
  const staff = load('lib/staff-sign-in.ts', { '@/lib/supabase/server': { createClient: async () => ({}) } });
  const token = staff.newToken();
  const sealed = staff.sealToken(token);
  assert.ok(sealed && !sealed.includes(token));
  assert.equal(staff.openToken(sealed), token);
  assert.equal(staff.openToken(sealed.slice(0, -2) + 'AA'), null);
  assert.equal(staff.openToken(null), null);
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key-two';
  assert.equal(staff.openToken(sealed), null);
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  assert.equal(staff.sealToken(token), null);
});

test('the QR staff already have (ADMIN: + profile code) is accepted for sign-in, and look-alikes are not', () => {
  const staff = load('lib/staff-sign-in.ts', { '@/lib/supabase/server': { createClient: async () => ({}) } });
  const code = '3f2c9a10-5b7e-4c1d-9a0e-1234567890ab';
  assert.equal(staff.isApprovalQr('ADMIN:' + code), true);
  assert.equal(staff.isApprovalQr('ADMIN:' + code.toUpperCase()), true);
  for (const bad of ['STAFF:' + code, 'ADMIN:', 'ADMIN:abc', 'ADMIN:' + code + 'x', ' ADMIN:' + code, null, undefined, 42]) assert.equal(staff.isApprovalQr(bad), false, String(bad));
  assert.equal(staff.APPROVAL_QR_PREFIX, 'ADMIN:');
});
