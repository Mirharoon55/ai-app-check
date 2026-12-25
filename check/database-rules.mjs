// Questions to the database's own catalog. It answers for the finished schema, after every migration,
// so a hole that a later migration closed is not reported.
const TABLES = `select c.oid, c.relname, c.relrowsecurity as rls from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')`;

const RULES = [
  {
    id: 'table-open', level: 'critical', title: 'Anyone can read or change this table',
    why: 'Row level security is off, and the public key in your website is allowed to use the table.',
    fix: 'Turn row level security on, take back the default rights, add one policy per action.',
    sql: `select t.relname as subject, string_agg(distinct r.role || ' can ' || p.priv, ', ') as detail
      from (${TABLES}) t cross join (values ('anon'), ('authenticated')) r(role)
      cross join (values ('select'), ('insert'), ('update'), ('delete')) p(priv)
      where not t.rls and has_table_privilege(r.role, t.oid, p.priv) group by 1`,
  },
  {
    id: 'policy-always-true', level: 'critical', title: 'The policy lets everybody through',
    why: 'The table looks protected, but the rule is simply "true", so one customer can use the rows of another.',
    fix: 'Compare the owner column with (select auth.uid()).',
    sql: `select tablename as subject, 'policy "' || policyname || '" for ' || cmd as detail from pg_policies
      where schemaname = 'public' and permissive = 'PERMISSIVE' and cmd <> 'SELECT'
        and coalesce(with_check, qual) = 'true' and roles && '{public,anon,authenticated}'::name[]`,
  },
  {
    id: 'public-read', level: 'look', title: 'Everybody can read all rows. Is that intended?',
    why: 'Right for a price list, wrong for anything personal.',
    fix: 'If the rows belong to somebody, compare the owner with (select auth.uid()).',
    sql: `select tablename as subject, 'policy "' || policyname || '"' as detail from pg_policies
      where schemaname = 'public' and cmd = 'SELECT' and qual = 'true' and roles && '{public,anon,authenticated}'::name[]`,
  },
  {
    id: 'user-sets-own-rights', level: 'critical', title: 'A user can give themselves more rights',
    why: 'Users may update their own row, and that row also holds a column that decides what they may do.',
    fix: 'Grant update on the harmless columns only.',
    sql: `select t.relname as subject, 'column "' || a.attname || '"' as detail from (${TABLES}) t
      join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
      where t.rls and a.attname ~* '^(role|roles|user_role|is_admin|admin|is_staff|plan|tier|credits?|balance|subscription.*|is_pro|verified)$'
        and has_column_privilege('authenticated', t.oid, a.attnum, 'update')
        and exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.relname and p.cmd in ('UPDATE', 'ALL'))`,
  },
  {
    id: 'view-skips-rules', level: 'critical', title: 'This view shows what the tables hide',
    why: 'A view runs with the rights of its owner, so the policies of the tables behind it are not used.',
    fix: 'alter view ... set (security_invoker = true)',
    sql: `select c.relname as subject, 'readable by ' || string_agg(r.role, ' and ') as detail from pg_class c
      cross join (values ('anon'), ('authenticated')) r(role)
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' and has_table_privilege(r.role, c.oid, 'select')
        and not coalesce((select option_value::boolean from pg_options_to_table(c.reloptions) where option_name = 'security_invoker'), false)
      group by 1`,
  },
  {
    id: 'function-skips-rules', level: 'critical', title: 'Visitors who are not signed in can run this function with full rights',
    why: 'A "security definer" function ignores the policies, and nobody has to sign in to call it.',
    fix: 'Take the right to run it from public and anon, and check the owner inside the function.',
    sql: `select p.proname as subject, 'security definer, callable without signing in' as detail from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prorettype <> 'trigger'::regtype
        and has_function_privilege('anon', p.oid, 'execute')`,
  },
  {
    id: 'function-search-path', level: 'warning', title: 'The function does not fix where it looks for tables',
    why: 'With full rights and an open search path, it can be led to a table with the same name.',
    fix: "Add: set search_path = ''",
    sql: `select p.proname as subject, 'security definer without search_path' as detail from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.prosecdef
        and not exists (select 1 from unnest(p.proconfig) s where s like 'search_path=%')`,
  },
  {
    id: 'policy-reads-user-metadata', level: 'critical', title: 'The policy trusts something the user can edit',
    why: 'Users can change their own user_metadata at any time.',
    fix: 'Read the role from a table, or from app_metadata.',
    sql: `select tablename as subject, 'policy "' || policyname || '"' as detail from pg_policies
      where schemaname = 'public' and coalesce(qual, '') || coalesce(with_check, '') ~ 'user_metadata'`,
  },
  {
    id: 'no-policy', level: 'look', title: 'The table is locked and has no policy',
    why: 'Only the server can use it. Right for internal tables; if a page needs it, that page shows nothing.',
    fix: 'Add a policy if the app reads this table from the browser.',
    sql: `select t.relname as subject, 'row level security on, 0 policies' as detail from (${TABLES}) t
      where t.rls and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.relname)`,
  },
  {
    id: 'slow-policy', level: 'warning', title: 'The policy asks who you are again for every row',
    why: 'Fine with 100 rows, slow with 100,000.',
    fix: 'Write (select auth.uid()) instead of auth.uid().',
    sql: `select tablename as subject, 'policy "' || policyname || '"' as detail from pg_policies
      where schemaname = 'public'
        and regexp_replace(coalesce(qual, '') || coalesce(with_check, ''), 'SELECT auth\\.(uid|jwt|role)\\(\\)', '', 'gi') ~ 'auth\\.(uid|jwt|role)\\(\\)'`,
  },
  {
    id: 'missing-index', level: 'warning', title: 'No index on a column that points to another table',
    why: 'Every lookup reads the whole table, and the page gets slower with every new row.',
    fix: 'create index on the_table (the_column)',
    sql: `select t.relname as subject, 'column "' || a.attname || '"' as detail from (${TABLES}) t
      join pg_constraint k on k.conrelid = t.oid and k.contype = 'f'
      join pg_attribute a on a.attrelid = t.oid and a.attnum = k.conkey[1]
      where not exists (select 1 from pg_index i where i.indrelid = t.oid and i.indkey[0] = k.conkey[1])`,
  },
];

export async function checkDatabase(project) {
  const findings = project.notLoaded.map(({ file, message }) => ({
    id: 'migration-failed', level: 'look', title: 'This migration could not be loaded, so it was not checked',
    why: 'Often it needs an extension that only the hosted database has.', fix: 'Check it by hand.',
    where: `supabase/migrations/${file}`, detail: message,
  }));
  for (const { sql, ...rule } of RULES) {
    const { rows } = await project.pg.query(`${sql} order by 1, 2`);
    for (const { subject, detail } of rows) findings.push({ ...rule, where: subject, detail });
  }
  return findings;
}
