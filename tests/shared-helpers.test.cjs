/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');

function load(file, mocks = {}) {
  const filename = path.resolve(file), m = new Module(filename);
  m.paths = Module._nodeModulePaths(path.dirname(filename));
  const original = m.require.bind(m);
  m.require = id => mocks[id] || (id.startsWith('@/') ? load(id.slice(2) + '.ts', mocks) : original(id));
  m._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
  return m.exports;
}

const { isIsoDay, phDayStart, phDay } = load('lib/school.ts');

test('isIsoDay accepts real dates and rejects impossible ones without throwing', () => {
  for (const good of ['2026-11-30', '2028-02-29']) assert.equal(isIsoDay(good), true, good);
  for (const bad of ['2026-02-31', '2026-13-45', '2027-02-29', '2026-1-5', '', '2026-11-30T00:00', 'tomorrow']) assert.equal(isIsoDay(bad), false, bad);
});

test('phDayStart is midnight in Manila (16:00 UTC the day before)', () => {
  assert.equal(phDayStart('2026-11-30'), '2026-11-29T16:00:00.000Z');
  assert.equal(phDayStart(), phDayStart(phDay()));
});

test('pinAttemptAllowed shares one bucket and fails closed', async () => {
  const { pinAttemptAllowed } = load('lib/pin-limit.ts');
  const calls = [];
  const db = result => ({ rpc: async (name, args) => { calls.push({ name, args }); return result; } });
  assert.equal(await pinAttemptAllowed(db({ data: true, error: null })), true);
  assert.equal(await pinAttemptAllowed(db({ data: false, error: null })), false);
  assert.equal(await pinAttemptAllowed(db({ data: null, error: { message: 'missing RPC' } })), false);
  assert.ok(calls.every(call => call.name === 'consume_request_limit' && call.args.maximum === 20));
  assert.equal(new Set(calls.map(call => call.args.bucket)).size, 1);
});

test('fail() builds a JSON error with status and extra fields', async () => {
  const { fail, NO_STORE } = load('lib/api.ts', { 'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } } });
  const response = fail('Nope.', 409, { duplicate: true });
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'Nope.', duplicate: true });
  assert.equal(fail('Bad.').status, 400);
  assert.deepEqual(NO_STORE, { 'Cache-Control': 'no-store' });
});
