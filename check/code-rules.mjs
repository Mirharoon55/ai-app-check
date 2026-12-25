// Reads the source files. These rules find places to look at; the attacks in proof/ show what they are worth.
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const SKIP = /^(node_modules|dist|build|coverage|\.git|\.next|\.vercel)$/;
const CODE = /\.(m?[jt]sx?|vue|svelte|astro|html)$/;
const TEST = /(^|\/)(tests?|__tests__|e2e)\/|\.(test|spec)\.[mc]?[jt]sx?$/;
// Code that runs on a server and never reaches the browser.
const SERVER = /(^|\/)(supabase\/functions|api|server|pages\/api)\/|route\.[jt]s$|\.server\.[jt]sx?$/;

const RULES = [
  {
    id: 'secret-in-browser', level: 'critical', title: 'A secret key is sent to every visitor',
    why: 'Variables that start with VITE_, NEXT_PUBLIC_ or REACT_APP_ are written into the website. This key opens the whole database or account.',
    fix: 'Use it on the server only, remove it from the website, and replace the key: it must count as known.',
    find: /\b(?:VITE|NEXT_PUBLIC|REACT_APP|PUBLIC|EXPO_PUBLIC)_\w*(?:SERVICE_ROLE|SECRET|PRIVATE_KEY|OPENAI|ANTHROPIC)\w*/g,
  },
  {
    id: 'secret-in-code', level: 'critical', title: 'A secret key is written in the code',
    why: 'Everybody with the code has the key, and it stays in the history of the repository.',
    fix: 'Replace the key, then read the new one from the environment.',
    find: /\b(?:sk_live_|rk_live_|whsec_|sb_secret_|sk-ant-|sk-proj-)[\w-]{12,}/g, hide: true,
  },
  {
    id: 'price-from-browser', level: 'critical', server: true, title: 'The price comes from the browser',
    why: 'Whoever pays can change it to 1 cent before sending.',
    fix: 'Send only the id, and read the price from the database.',
    find: /\{[^{}]*\b(?:amount|price|total|unit_amount|price_cents|discount)\b[^{}]*\}\s*=\s*await\s+\w+\.json\(\)/g,
  },
  {
    id: 'webhook-not-checked', level: 'critical', server: true, title: 'Anyone can send "this was paid"',
    why: 'The webhook believes every message. Stripe signs its messages, and the signature is not checked.',
    fix: 'stripe.webhooks.constructEventAsync(body, signature, secret)',
    find: /['"`](?:checkout\.session\.completed|payment_intent\.succeeded|invoice\.paid)['"`]/g,
    unless: /constructEvent(Async)?\s*\(/, once: true,
  },
  {
    id: 'raw-html', level: 'critical', title: 'Text from a user is shown as HTML',
    why: 'A customer can type a script, and it runs when the owner opens the page.',
    fix: 'Show it as text. If it must be HTML, clean it with DOMPurify first.',
    find: /dangerouslySetInnerHTML|\bv-html\b|\{@html\b|\.innerHTML\s*=/g, unless: /DOMPurify|sanitize/i,
  },
  {
    id: 'hidden-error', level: 'warning', title: 'An error is swallowed',
    why: 'Something fails, the user sees nothing, and you never hear about it.',
    fix: 'Tell the user, and record it.',
    find: /catch\s*(?:\([^)]*\))?\s*\{\s*(?:\/\/[^\n]*\s*)?\}|\.catch\(\s*\(\s*\w*\s*\)\s*=>\s*\{\s*\}\s*\)/g,
  },
];

async function files(folder, at = folder) {
  const found = [];
  for (const entry of await readdir(at, { withFileTypes: true })) {
    const path = join(at, entry.name);
    if (entry.isDirectory()) { if (!SKIP.test(entry.name)) found.push(...await files(folder, path)); }
    else if (CODE.test(entry.name)) found.push(relative(folder, path).split(sep).join('/'));
  }
  return found.sort();
}

export async function checkCode(folder) {
  const all = await files(folder);
  const findings = [];
  for (const file of all.filter((f) => !TEST.test(f))) {
    const text = await readFile(join(folder, file), 'utf8');
    for (const { find, unless, once, hide, server, ...rule } of RULES) {
      if (server && !SERVER.test(file)) continue;
      if (rule.id === 'secret-in-browser' && SERVER.test(file)) continue;
      if (unless?.test(text)) continue;
      for (const match of [...text.matchAll(find)].slice(0, once ? 1 : 50)) {
        const line = text.slice(0, match.index).split('\n').length;
        const detail = hide ? `${match[0].slice(0, 8)}...` : match[0].replace(/\s+/g, ' ').slice(0, 100);
        findings.push({ ...rule, where: `${file}:${line}`, detail });
      }
    }
  }
  if (all.length && !all.some((f) => TEST.test(f))) {
    findings.push({
      id: 'no-tests', level: 'warning', title: 'There are no tests',
      why: 'The next change by the AI can break sign-in or payment, and a customer is the first to notice.',
      fix: 'Start with sign-in, payment, and "one customer cannot see another".', where: 'whole project', detail: '0 test files',
    });
  }
  return findings;
}
