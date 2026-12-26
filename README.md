# ai-app-check

Checks an app that was built with AI (Lovable, Bolt, Cursor, Claude Code) on Supabase and Stripe, and tries the attacks for real.

**[See the example report](https://mirharoon55.github.io/ai-app-check/)**: the same booking app before and after the repair.

| | Before | After |
|---|---|---|
| Attacks that work | 10 of 10 | 0 of 10 |
| Everyday steps that work | 8 of 8 | 8 of 8 |
| Critical findings | 9 | 0 |

The app is made up: a dog grooming salon with bookings and payments. I left typical mistakes in the first version on purpose, so these numbers show how the check and the repair work. They say nothing about how often real apps have these mistakes. The salon started before Supabase changed its default rights (see below), like every project from before May 2026.

## Try it

You need Node.js 22.18 or newer. There is no database to install: the migrations run in [PGlite](https://pglite.dev), a PostgreSQL inside Node.js.

```bash
npm ci
npm run attack                           # 10 attacks and 8 everyday steps on both versions
node check/cli.mjs demo/before           # the findings, each with a place and a fix
node check/cli.mjs path/to/your/project  # your own project
npm test
```

The check reads your files and loads your migrations into a database in memory. It never connects to your real database and sends nothing anywhere.

## What it looks for

- **Database:** tables without row level security, policies that let everybody through, users who can change their own role, views and functions that go around the rules, slow policies, missing indexes.
- **Code:** secret keys in the website or in the code, a price that comes from the browser, payment messages without a signature check, user text shown as HTML, swallowed errors, no tests.

It looks at the database after all migrations have run, so a hole that a later migration closes is not reported.

**Old and new tables:** since 30 October 2026, Supabase [no longer opens new tables to the browser by itself](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically). Tables from before keep their open rights. The check reads the date in the migration's file name and treats each table the right way. If your project started after 30 May 2026 it may have been closed from the first day: add `--closed-by-default`.

## What is in here

| Folder | |
|---|---|
| `check/` | the check |
| `demo/before`, `demo/after` | the weak app and the repaired one. The database repair is one file, `002_lock_down.sql` |
| `proof/` | the attacks, the everyday steps and the report |
| `test/` | tests, also for harmless code that must not be reported |

## What it does not do

- It is not a full penetration test, and an empty list does not prove that an app is safe.
- The code rules search for known patterns. They can miss a mistake that is written in another way.
- Settings that live only in a dashboard (sign-in, email, backups, storage) have to be looked at by hand.
- Migrations that need special Supabase extensions may not load. The report then says which one was not checked.
- Double bookings, in the example, were found by trying them and not by the check.

MIT licence. Written with Claude Code.
