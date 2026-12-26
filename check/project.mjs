// Opens a Supabase project folder as a real Postgres (PGlite) that behaves like Supabase:
// the same three roles, auth.uid(), and the rights a project gives to every visitor by default.
import { PGlite } from '@electric-sql/pglite';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create schema extensions;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text,
    raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}');
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;

// Since 30 October 2026 a new table is closed until a migration grants it. Tables from before stay open.
// Projects started from 30 May 2026 on can have this from their first table: { closedByDefault: true }.
// https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
const CLOSED_SINCE = '20261030';
const CLOSE_NEW_TABLES = `
  alter default privileges in schema public revoke select, insert, update, delete on tables from anon, authenticated, service_role;
  alter default privileges in schema public revoke usage, select on sequences from anon, authenticated, service_role;
`;
// Supabase names a migration after its time: 20261104093000_add_reviews.sql
const isAfterTheChange = (file) => /^\d{14}_/.test(file) && file.slice(0, 8) >= CLOSED_SINCE;

export async function openProject(folder, { closedByDefault = false } = {}) {
  const pg = await PGlite.create();
  await pg.exec(SUPABASE);

  const dir = join(folder, 'supabase', 'migrations');
  const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.sql')).sort();
  const notLoaded = [];
  let closed = false;
  for (const file of files) {
    if (!closed && (closedByDefault || isAfterTheChange(file))) {
      await pg.exec(CLOSE_NEW_TABLES);
      closed = true;
    }
    try {
      await pg.transaction(async (tx) => tx.exec(await readFile(join(dir, file), 'utf8')));
    } catch (error) {
      notLoaded.push({ file, message: error.message });
    }
  }

  // Runs one statement the way Supabase does for a visitor, a signed-in user, or the server.
  const as = (role, userId) => async (sql, params = []) =>
    pg.transaction(async (tx) => {
      const claims = JSON.stringify(userId ? { sub: userId, role } : { role });
      await tx.query("select set_config('request.jwt.claims', $1, true), set_config('role', $2, true)", [claims, role]);
      return (await tx.query(sql, params)).rows;
    });

  return {
    pg, files, notLoaded,
    visitor: as('anon'),
    user: (id) => as('authenticated', id),
    server: as('service_role'),
    close: () => pg.close(),
  };
}
