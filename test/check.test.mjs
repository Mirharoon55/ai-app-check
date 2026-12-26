import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from '../check/cli.mjs';

const demo = (version) => fileURLToPath(new URL(`../demo/${version}`, import.meta.url));
const ids = (findings) => findings.map((f) => f.id).sort();

async function checkFiles(t, files, options) {
  const folder = await mkdtemp(join(tmpdir(), 'ai-app-check-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, name)), { recursive: true });
    await writeFile(join(folder, name), text);
  }
  return check(folder, options);
}

test('the weak app: every planted hole is found', async () => {
  const critical = (await check(demo('before'))).filter((f) => f.level === 'critical');
  assert.deepEqual([...new Set(ids(critical))], ['function-skips-rules', 'policy-always-true', 'price-from-browser', 'raw-html',
    'secret-in-browser', 'table-open', 'user-sets-own-rights', 'view-skips-rules', 'webhook-not-checked']);
});

test('the repaired app: only the public price list is left to look at', async () => {
  assert.deepEqual(ids(await check(demo('after'))), ['public-read']);
});

test('new tables are closed since 30 October 2026, older ones stay open', async (t) => {
  const table = (name) => `create table ${name} (id int primary key);`;
  const open = async (files, options) => (await checkFiles(t, files, options)).filter((f) => f.id === 'table-open').map((f) => f.where).sort();
  const dir = 'supabase/migrations/';

  assert.deepEqual(await open({
    [`${dir}20261029120000_a.sql`]: table('before_the_change'),
    [`${dir}20261030120000_b.sql`]: table('after_the_change'),
    [`${dir}20261101120000_c.sql`]: `${table('granted_by_hand')} grant select on granted_by_hand to anon;`,
  }), ['before_the_change', 'granted_by_hand']);

  const noDate = { [`${dir}001_init.sql`]: table('notes') };
  assert.deepEqual(await open(noDate), ['notes']);
  assert.deepEqual(await open(noDate, { closedByDefault: true }), []);
});

test('harmless code is not reported', async (t) => {
  const findings = await checkFiles(t, {
    'src/note.jsx': "import DOMPurify from 'dompurify';\nexport const N = ({ t }) => <p dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(t) }} />;",
    'src/total.js': 'export const total = ({ price }) => price;\nif (invoice.paid) show();',
    'supabase/functions/admin.js': 'const key = process.env.SUPABASE_SERVICE_ROLE_KEY;\ntry { run(key); } catch (e) { report(e); }\nif (invoice.paid) show();',
    'src/total.test.js': '',
  });
  assert.deepEqual(findings, []);
});

test('a key in the code is found, and the report does not repeat it', async (t) => {
  // Put together here, so that nothing in this repository looks like a key.
  const key = ['sk', 'live', 'x'.repeat(24)].join('_');
  const findings = await checkFiles(t, { 'src/pay.js': `const a = 1;\nconst key = '${key}';`, 'src/pay.test.js': '' });
  assert.deepEqual(ids(findings), ['secret-in-code']);
  assert.ok(!JSON.stringify(findings).includes(key));
});

test('a hole that a later migration closes is not reported', async (t) => {
  const findings = await checkFiles(t, {
    'supabase/migrations/001.sql': 'create table notes (id serial primary key, body text);',
    'supabase/migrations/002.sql': 'alter table notes enable row level security;',
  });
  assert.ok(!ids(findings).includes('table-open'));
  assert.ok(ids(findings).includes('no-policy'));
});

test('a migration that cannot be loaded is reported, not skipped in silence', async (t) => {
  const findings = await checkFiles(t, { 'supabase/migrations/001.sql': 'create extension some_hosted_extension;' });
  assert.ok(ids(findings).includes('migration-failed'));
});
