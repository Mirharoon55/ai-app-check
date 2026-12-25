// Runs the same attacks and the same everyday steps against both versions of the app.
import { openSalon } from './scenario.mjs';
import { attacks } from './attacks.mjs';
import { normalUse } from './normal-use.mjs';

async function results(version) {
  const salon = await openSalon(version);
  const done = [];
  try {
    for (const step of [...attacks, ...normalUse]) { await salon.reset(); done.push(await step.run(salon)); }
  } finally { await salon.close(); }
  return done;
}

export async function runAll() {
  const [before, after] = await Promise.all([results('before'), results('after')]);
  const rows = [...attacks, ...normalUse].map(({ name, loss }, i) => ({ name, loss, before: before[i], after: after[i] }));
  return { attacks: rows.slice(0, attacks.length), normalUse: rows.slice(attacks.length) };
}

if (import.meta.main) {
  const { attacks: a, normalUse: n } = await runAll();
  const show = (rows, yes, no) => rows.forEach((r) => console.log(`  ${(r.before ? yes : no).padEnd(9)}${(r.after ? yes : no).padEnd(9)}${r.name}`));
  console.log('Attacks\n  before   after'); show(a, 'WORKED', 'stopped');
  console.log('\nEveryday use\n  before   after'); show(n, 'works', 'BROKEN');
  process.exitCode = a.some((r) => r.after) || n.some((r) => !r.after) ? 1 : 0;
}
