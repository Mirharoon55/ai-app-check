// Runs the check and the attacks on both versions and writes the report a customer gets: index.html.
// Every number on the page comes from this run.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { check } from '../check/cli.mjs';
import { runAll } from './run.mjs';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const [before, after, { attacks, normalUse }] = await Promise.all([check(at('../demo/before')), check(at('../demo/after')), runAll()]);
const count = (rows, side) => rows.filter((r) => r[side]).length;
const level = (findings, name) => findings.filter((f) => f.level === name);

const mark = (good, text) => `<td class="${good ? 'good' : 'bad'}"><span aria-hidden="true">${good ? '✓' : '✕'}</span> ${text}</td>`;
const attackRow = (r) => `<tr><th scope="row">${esc(r.name)}<small>${esc(r.loss)}</small></th>
  ${mark(!r.before, r.before ? 'It worked' : 'Stopped')}${mark(!r.after, r.after ? 'It worked' : 'Stopped')}</tr>`;
const useRow = (r) => `<tr><th scope="row">${esc(r.name)}</th>
  ${mark(r.before, r.before ? 'Works' : 'Broken')}${mark(r.after, r.after ? 'Works' : 'Broken')}</tr>`;
const table = (caption, rows) => `<table><caption>${caption}</caption>
<thead><tr><td></td><th scope="col">Before</th><th scope="col">After</th></tr></thead><tbody>${rows.join('\n')}</tbody></table>`;
const finding = (f) => `<li><h3>${esc(f.title)}</h3><p class="where"><code>${esc(f.where)}</code></p><p>${esc(f.fix)}</p></li>`;

// The same small problem in several places is one line.
const grouped = Object.values(Object.groupBy(level(before, 'warning'), (f) => f.title))
  .map((same) => `<li><strong>${esc(same[0].title)}</strong> <code>${esc([...new Set(same.map((f) => f.where))].join(', '))}</code><br>${esc(same[0].fix)}</li>`);

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Is your AI-built app safe? A Supabase app checked and repaired</title>
<meta name="description" content="Example report: ${attacks.length} attacks on a booking app built with AI on Supabase, what each one got, and the result after the repair.">
<link rel="canonical" href="https://mirharoon55.github.io/ai-app-check/">
<meta property="og:type" content="website">
<meta property="og:url" content="https://mirharoon55.github.io/ai-app-check/">
<meta property="og:title" content="Is your AI-built app safe? A Supabase app checked and repaired">
<meta property="og:description" content="Example report: ${attacks.length} attacks on a booking app built with AI on Supabase, what each one got, and the result after the repair.">
<meta property="og:image" content="https://mirharoon55.github.io/previews/ai-app-check.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<style>
:root { --paper:#fcfdfd; --ink:#17211d; --soft:#55635c; --line:#d9e0dc; --good:#0b7a55; --bad:#c8323a; --tint:#f1f5f3; color-scheme: light; }
@media (prefers-color-scheme: dark) {
  :root { --paper:#121816; --ink:#e8eeeb; --soft:#a3b1aa; --line:#2d3833; --good:#4cc495; --bad:#ff8186; --tint:#1a2320; color-scheme: dark; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 17px/1.6 "Segoe UI", system-ui, sans-serif; }
main { max-width: 820px; margin: 0 auto; padding: 56px 24px 80px; }
h1 { font-size: clamp(30px, 5vw, 44px); line-height: 1.15; margin: 0 0 16px; text-wrap: balance; }
h2 { font-size: 25px; line-height: 1.25; margin: 64px 0 12px; }
h3 { font-size: 18px; line-height: 1.35; margin: 0; }
p { margin: 0 0 14px; max-width: 66ch; }
.lead { font-size: 19px; color: var(--soft); }
.result { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid var(--line); border-radius: 10px; margin: 32px 0 0; }
.result div { padding: 22px 24px; }
.result div + div { border-left: 1px solid var(--line); }
.result b { display: block; font-size: 42px; line-height: 1.1; font-variant-numeric: tabular-nums; }
table { width: 100%; border-collapse: collapse; margin-top: 20px; }
caption { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
th, td { text-align: left; vertical-align: top; padding: 12px 12px 12px 0; border-bottom: 1px solid var(--line); }
thead th { font-size: 15px; color: var(--soft); }
tbody th { font-weight: 600; }
small { display: block; font-size: 15px; font-weight: 400; color: var(--soft); }
tbody td, thead th { white-space: nowrap; width: 116px; }
.good { color: var(--good); } .bad { color: var(--bad); font-weight: 600; }
ol, ul { padding: 0; margin: 20px 0 0; list-style: none; }
ol li { padding: 18px 0; border-bottom: 1px solid var(--line); }
ol p { margin: 6px 0 0; }
.where { color: var(--soft); }
code { font: 14.5px/1.5 Consolas, monospace; background: var(--tint); padding: 2px 6px; border-radius: 4px; overflow-wrap: anywhere; }
.plain li { margin: 0 0 12px; padding-left: 18px; position: relative; }
.plain li::before { content: "•"; position: absolute; left: 0; color: var(--soft); }
a { color: inherit; text-underline-offset: 3px; }
@media (max-width: 560px) { .result b { font-size: 34px; } .result div { padding: 16px; } tbody td, thead th { width: 92px; white-space: normal; } }
</style>
</head>
<body>
<main>
<h1>This booking app looked finished. A stranger could read every invoice.</h1>
<p class="lead">An example of the report you get when I check and repair an app that was built with AI. The app here is made up: a dog
grooming salon that takes bookings and payments, with a Supabase database. I left typical mistakes in the first version on purpose.</p>

<div class="result">
  <div><b class="bad">${count(attacks, 'before')} of ${attacks.length}</b> attacks worked before the repair</div>
  <div><b class="good">${count(attacks, 'after')} of ${attacks.length}</b> attacks work after the repair</div>
</div>

<h2>What a visitor could do</h2>
<p>Each line was tried for real on a copy of the app, with only what a visitor or a signed-in customer has.</p>
${table('Attacks before and after the repair', attacks.map(attackRow))}

<h2>What still works for honest people</h2>
<p>It is easy to make an app safe by locking everybody out. So the everyday steps were tried on both versions as well.</p>
${table('Everyday steps before and after the repair', normalUse.map(useRow))}

<h2>The ${level(before, 'critical').length} critical holes, and how to close each one</h2>
<ol>${level(before, 'critical').map(finding).join('\n')}</ol>

<p style="margin-top:20px">The double booking is not in this list: reading the code did not show it, trying it did. The database now refuses a second booking for the same time.</p>

<h2>Smaller things, repaired as well</h2>
<ul class="plain">${grouped.join('\n')}</ul>

<h2>After the repair</h2>
<p>The same check finds ${level(after, 'critical').length} critical problems and ${level(after, 'warning').length} warnings.
${level(after, 'look').length ? `It leaves ${level(after, 'look').length} question for the owner: ${level(after, 'look').map((f) => `<code>${esc(f.where)}</code> can be read by everybody`).join(', ')}. That is the price list, so the answer here is yes.` : ''}</p>

<h2>What this check does not tell you</h2>
<ul class="plain">
<li>It covers the database rules, payments, keys and the typical mistakes of AI-written code. It is not a full penetration test.</li>
<li>Settings that live only in a dashboard, such as sign-in, email and backups, are looked at by hand.</li>
<li>No check can promise that an app has no holes left. It can show which ones were tried, and that is why the list is here.</li>
</ul>
<h2>Want this done for your app?</h2>
<p>I check and repair apps built with Lovable, Bolt, Cursor or Claude Code, on a copy without real customer data: <a href="http://www.fiverr.com/s/emd4pW3">see the packages</a>.</p>
<p>The code of the check, the attacks and both versions of the app: <a href="https://github.com/Mirharoon55/ai-app-check">github.com/Mirharoon55/ai-app-check</a></p>
</main>
</body>
</html>
`;

await writeFile(at('../index.html'), page);
console.log(`index.html written: ${count(attacks, 'before')} attacks worked before, ${count(attacks, 'after')} after`);
