#!/usr/bin/env node
// node check/cli.mjs <folder of a Supabase project> [--json] [--closed-by-default]
import { parseArgs } from 'node:util';
import { openProject } from './project.mjs';
import { checkDatabase } from './database-rules.mjs';
import { checkCode } from './code-rules.mjs';

const ORDER = { critical: 0, warning: 1, look: 2 };

export async function check(folder, options) {
  const project = await openProject(folder, options);
  try {
    const findings = [...await checkDatabase(project), ...await checkCode(folder)];
    return findings.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
  } finally {
    await project.close();
  }
}

if (import.meta.main) {
  const usage = () => { console.error('Usage: node check/cli.mjs <project folder> [--json] [--closed-by-default]'); process.exit(2); };
  let args;
  try {
    args = parseArgs({ allowPositionals: true, options: { json: { type: 'boolean' }, 'closed-by-default': { type: 'boolean' } } });
  } catch { usage(); }
  const [folder] = args.positionals;
  if (!folder) usage();
  const findings = await check(folder, { closedByDefault: args.values['closed-by-default'] });
  if (args.values.json) console.log(JSON.stringify(findings, null, 2));
  else {
    for (const f of findings) console.log(`${f.level.toUpperCase().padEnd(9)}${f.where}\n         ${f.title} (${f.detail})\n         Fix: ${f.fix}\n`);
    const n = (level) => findings.filter((f) => f.level === level).length;
    console.log(`${n('critical')} critical, ${n('warning')} warnings, ${n('look')} to look at`);
  }
  process.exitCode = findings.some((f) => f.level === 'critical') ? 1 : 0;
}
