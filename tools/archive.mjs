// Reading, checking and turning a backup archive (made by tools/backup.mjs) into restore SQL. No network. Used by
// tools/restore.mjs and unit tested in tests/archive.test.ts.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Parents before children. Tables the archive may lack (they were added later, or an old archive predates them) are in OPTIONAL. */
export const ORDER = ['listings', 'listing_photos', 'listing_private', 'listing_costs', 'profiles', 'profile_contacts', 'alert_prefs', 'threads', 'messages',
  'favorites', 'saved_searches', 'warranty_slips', 'warranty_claims', 'admins', 'admin_log', 'shop_info', 'team_settings'];
export const OPTIONAL = new Set(['listing_costs', 'alert_prefs', 'warranty_claims', 'team_settings', 'shop_info', 'profile_contacts']);
/** Tables a fresh schema already has a row in (the migrations seed them): cleared before the archive's rows go in. */
export const SEEDED = ['shop_info'];

/** Decrypt and unpack a `.tar.gz.enc` (or use a folder as it is). Returns the folder that holds manifest.json. */
export function openArchive(path, passphrase) {
  let dir = path;
  if (/\.enc$/.test(path)) {
    const work = mkdtempSync(join(tmpdir(), 'tt-restore-'));
    execFileSync('openssl', ['enc', '-d', '-aes-256-cbc', '-pbkdf2', '-iter', '200000', '-in', path, '-out', join(work, 'a.tar.gz'), '-pass', 'env:BACKUP_PASSPHRASE'], { env: { ...process.env, BACKUP_PASSPHRASE: passphrase }, stdio: ['ignore', 'ignore', 'pipe'] });
    execFileSync('tar', ['-xzf', join(work, 'a.tar.gz'), '-C', work]);
    dir = work;
  }
  if (!existsSync(join(dir, 'manifest.json'))) { const sub = readdirSync(dir).find((d) => existsSync(join(dir, d, 'manifest.json'))); if (sub) dir = join(dir, sub); }
  if (!existsSync(join(dir, 'manifest.json'))) throw new Error('This is not a backup: manifest.json is missing.');
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const tables = {};
  for (const f of readdirSync(join(dir, 'tables'))) tables[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(dir, 'tables', f), 'utf8'));
  const photoFiles = existsSync(join(dir, 'photos')) ? readdirSync(join(dir, 'photos')) : [];
  return { dir, manifest, tables, photoFiles };
}

const ids = (rows) => new Set((rows ?? []).map((r) => r.id ?? r.user_id ?? r.listing_id));
/** Everything that can be checked without a database. Returns { problems, warnings }; an archive with problems must not be trusted. */
export function checkArchive({ manifest, tables, photoFiles = [] }) {
  const problems = [], warnings = [];
  for (const t of ['listings', 'profiles', 'admins', 'auth_users']) if (!tables[t]) problems.push(`The table file ${t}.json is missing.`);
  for (const t of ORDER) if (!tables[t] && !OPTIONAL.has(t)) problems.push(`The table file ${t}.json is missing.`);
  for (const [t, n] of Object.entries(manifest?.counts ?? {})) {
    if (!tables[t]) { problems.push(`${t}: listed in the manifest but its file is missing.`); continue; }
    if (tables[t].length !== n) problems.push(`${t}: the manifest says ${n} rows but the file has ${tables[t].length}.`);
  }
  for (const [t, rows] of Object.entries(tables)) {
    if (!Array.isArray(rows)) { problems.push(`${t}: not a list of rows.`); continue; }
    const key = t === 'listing_photos' || t === 'listing_private' || t === 'listing_costs' ? null : 'id';
    if (key && rows.length && 'id' in rows[0]) { const seen = new Set(); for (const r of rows) { if (seen.has(r.id)) { problems.push(`${t}: the id ${r.id} appears twice.`); break; } seen.add(r.id); } }
  }
  const T = (n) => tables[n] ?? [];
  const L = new Set(T('listings').map((r) => r.id)), U = new Set(T('auth_users').map((r) => r.id)), P = new Set(T('profiles').map((r) => r.id));
  const TH = new Set(T('threads').map((r) => r.id)), S = new Set(T('warranty_slips').map((r) => r.id));
  const orphan = (table, col, set, nullable = false) => {
    const bad = T(table).filter((r) => (nullable && r[col] == null ? false : !set.has(r[col])));
    if (bad.length) problems.push(`${table}: ${bad.length} row(s) point to a missing ${col} (for example ${bad[0][col]}).`);
  };
  orphan('listing_photos', 'listing_id', L); orphan('listing_private', 'listing_id', L); orphan('listing_costs', 'listing_id', L);
  orphan('profiles', 'id', U); orphan('profile_contacts', 'user_id', P); orphan('alert_prefs', 'user_id', P);
  orphan('threads', 'listing_id', L); orphan('threads', 'buyer_id', P); orphan('messages', 'thread_id', TH);
  orphan('favorites', 'user_id', P); orphan('favorites', 'listing_id', L); orphan('saved_searches', 'user_id', P);
  orphan('warranty_slips', 'listing_id', L, true); orphan('warranty_slips', 'customer_id', P, true); orphan('warranty_claims', 'slip_id', S);
  orphan('admins', 'user_id', U);
  if (!T('admins').some((a) => a.role === 'owner')) problems.push('admins: there is no owner, so nobody could manage the store after a restore.');
  const have = new Set(photoFiles);
  const missing = T('listing_photos').filter((p) => p.path && !have.has(String(p.path).replaceAll('/', '__')));
  if (missing.length) (manifest?.photos?.skipped ? warnings : problems).push(`${missing.length} photo file(s) listed in the database are not in the archive${manifest?.photos?.skipped ? ' (the backup skipped some on purpose)' : ''}.`);
  if (!T('listings').length) warnings.push('There are no phones in this archive.');
  return { problems, warnings };
}

/** The tables as { name, rows } in restore order, only the ones the archive has. */
export const restoreTables = (tables) => ORDER.filter((t) => Array.isArray(tables[t])).map((t) => ({ name: t, rows: tables[t] }));

/** One SQL script that loads the archive in a single transaction with triggers off (so nothing is logged twice or recomputed). */
export function restoreSql(tables) {
  const all = JSON.stringify(tables);
  let tag = 'tt';
  while (all.includes('$' + tag + '$')) tag += 'x';
  const lit = (v) => `$${tag}$${JSON.stringify(v)}$${tag}$::jsonb`;
  const out = [
    'begin;', 'set local session_replication_role = replica;',
    `create function pg_temp.tt_load(tbl text, j jsonb) returns int language plpgsql as $f$
declare cols text; n int;
begin
  if jsonb_array_length(j) = 0 then return 0; end if;
  -- only the columns the archive has AND this database has, so a newer or older schema still loads
  select string_agg(quote_ident(k.c), ', ') into cols from (select jsonb_object_keys(j -> 0) c) k
    join information_schema.columns ic on ic.table_schema = 'public' and ic.table_name = tbl and ic.column_name = k.c;
  execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1)', tbl, cols, cols, tbl) using j;
  get diagnostics n = row_count; return n;
end $f$;`,
    `insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at, last_sign_in_at, raw_app_meta_data, raw_user_meta_data)
select '00000000-0000-0000-0000-000000000000', x.id, 'authenticated', 'authenticated', x.email, x.email_confirmed_at, x.created_at, coalesce(x.created_at, now()), x.last_sign_in_at,
       jsonb_build_object('provider', 'email', 'providers', coalesce(x.providers, '["email"]'::jsonb)), '{}'::jsonb
  from jsonb_to_recordset(${lit(tables.auth_users ?? [])}) as x(id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, email_confirmed_at timestamptz, providers jsonb);`,
    `insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
select u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', u.created_at, now() from auth.users u where u.email is not null;`,
    ...SEEDED.filter((t) => tables[t]).map((t) => `delete from public.${t};`),
    ...restoreTables(tables).map((t) => `select pg_temp.tt_load('${t.name}', ${lit(t.rows)});`),
    // counters of generated ids continue after the highest restored id
    `do $do$ declare r record; begin
  for r in select c.table_name t, c.column_name col from information_schema.columns c where c.table_schema = 'public' and (c.is_identity = 'YES' or c.column_default like 'nextval%') loop
    execute format('select setval(pg_get_serial_sequence(%L, %L), greatest(1, coalesce((select max(%I) from public.%I), 0)), (select count(*) > 0 from public.%I))', 'public.' || r.t, r.col, r.col, r.t, r.t);
  end loop;
end $do$;`,
    'commit;',
  ];
  return out.join('\n') + '\n';
}
