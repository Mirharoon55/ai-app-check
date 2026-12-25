import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAll } from '../proof/run.mjs';

const names = (rows) => rows.map((r) => r.name);

test('every attack works on the weak app, none on the repaired one, and nobody is locked out', async () => {
  const { attacks, normalUse } = await runAll();
  assert.deepEqual(names(attacks.filter((r) => !r.before)), [], 'attacks that prove nothing');
  assert.deepEqual(names(attacks.filter((r) => r.after)), [], 'attacks that still work');
  assert.deepEqual(names(normalUse.filter((r) => !r.before || !r.after)), [], 'everyday steps that broke');
});
