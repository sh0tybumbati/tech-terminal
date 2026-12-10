#!/usr/bin/env node
// Check a backup, or load it into an EMPTY database.
//
//   BACKUP_PASSPHRASE=... node tools/restore.mjs backup-DATE.tar.gz.enc --verify
//       Opens the archive and checks it (counts, links between tables, photo files). Needs no database. Exit 1 if it is not sound.
//
//   BACKUP_PASSPHRASE=... node tools/restore.mjs backup-DATE.tar.gz.enc --db "postgresql://postgres:PASSWORD@HOST:5432/postgres"
//       Loads it into a database whose tables already exist (create a new Supabase project, then run `supabase db push`
//       against it first). Needs `psql`. It refuses a database that already has data, and it refuses the live store.
//       Photos: add  --storage-url https://NEW-REF.supabase.co  with  RESTORE_SECRET_KEY=<that project's secret key>.
//
// People get their accounts back with the same ids and emails; they sign in with an email code (passwords are never
// in a backup). Two-step sign-in has to be set up again (the authenticator secrets are not in a backup either).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkArchive, openArchive, restoreSql, ORDER } from './archive.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n), opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const path = args.find((a) => !a.startsWith('--') && a !== opt('--db') && a !== opt('--storage-url'));
const pass = process.env.BACKUP_PASSPHRASE;
if (!path || (!pass && /\.enc$/.test(path))) { console.error('Usage: BACKUP_PASSPHRASE=... node tools/restore.mjs <backup.tar.gz.enc | folder> (--verify | --db <postgres url>)'); process.exit(2); }

let archive;
try { archive = openArchive(path, pass ?? ''); } catch (e) { console.error('Could not open the archive:', e.message.split('\n')[0], '\n(Is BACKUP_PASSPHRASE the right one?)'); process.exit(1); }
const counts = Object.fromEntries(Object.entries(archive.tables).map(([k, v]) => [k, v.length]));
console.log(`Archive made ${archive.manifest.made ?? '?'}: ` + Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(' ') + ` | photo files=${archive.photoFiles.length}`);
const { problems, warnings } = checkArchive(archive);
for (const w of warnings) console.log('warning:', w);
for (const p of problems) console.error('PROBLEM:', p);
if (problems.length) { console.error(`\nThe archive has ${problems.length} problem(s). Do not trust it.`); process.exit(1); }
console.log('The archive is sound: counts match, every link between tables resolves, every photo file is there.');
if (flag('--verify') || !opt('--db')) { if (!opt('--db')) console.log('(Nothing was restored. Give --db <postgres url> to load it.)'); process.exit(0); }

// ----- restore -----
const db = opt('--db');
const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)));
const liveRef = (env.VITE_SUPABASE_URL ?? '').match(/https:\/\/([a-z0-9]+)\./)?.[1];
if (liveRef && db.includes(liveRef) && !flag('--allow-production')) { console.error(`That database belongs to the LIVE store (${liveRef}). A restore is for a new, empty project. Refusing.`); process.exit(1); }
const psql = (sqlOrFile, { file = false, quiet = true } = {}) => {
  const a = ['-X', '-v', 'ON_ERROR_STOP=1', '-A', '-t', db, ...(file ? ['-f', sqlOrFile] : ['-c', sqlOrFile])];
  const r = spawnSync('psql', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error) { console.error('Could not run psql:', r.error.message, '(install the PostgreSQL client)'); process.exit(1); }
  if (r.status !== 0) { console.error(r.stderr.trim()); process.exit(1); }
  return r.stdout.trim();
};
const here = psql("select count(*) from auth.users").trim(), phones = psql('select count(*) from public.listings'), profs = psql('select count(*) from public.profiles');
if ((+here > 0 || +phones > 0 || +profs > 0) && !flag('--force-nonempty')) { console.error(`The target database is not empty (users=${here}, phones=${phones}, profiles=${profs}). Restore into a fresh project. Refusing.`); process.exit(1); }
console.log('Loading into the target database (one transaction, triggers off)…');
const dir = mkdtempSync(join(tmpdir(), 'tt-sql-')), file = join(dir, 'restore.sql');
writeFileSync(file, restoreSql(archive.tables), { mode: 0o600 });
psql(file, { file: true });

// compare what is in the database with what the archive says
const checks = ORDER.filter((t) => archive.tables[t]).map((t) => [t, `public.${t}`]).concat([['auth_users', 'auth.users']]);
let bad = 0;
for (const [name, rel] of checks) {
  const n = +psql(`select count(*) from ${rel}`), want = counts[name];
  const ok = n === want; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${n} of ${want}`);
}
if (bad) { console.error(`\n${bad} table(s) do not match. The restore is NOT complete.`); process.exit(1); }

// photo files (optional)
const storageUrl = opt('--storage-url'), skey = process.env.RESTORE_SECRET_KEY;
if (storageUrl && skey) {
  let up = 0, fail = 0;
  for (const f of archive.photoFiles) {
    const objectPath = f.replaceAll('__', '/'), type = /\.webp$/.test(f) ? 'image/webp' : /\.png$/.test(f) ? 'image/png' : 'image/jpeg';
    const r = await fetch(`${storageUrl}/storage/v1/object/listing-photos/${objectPath.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', headers: { apikey: skey, Authorization: `Bearer ${skey}`, 'Content-Type': type, 'x-upsert': 'true' }, body: readFileSync(join(archive.dir, 'photos', f)) });
    if (r.ok) up++; else { fail++; console.error('photo not uploaded:', f, r.status); }
  }
  console.log(`photos: ${up} uploaded, ${fail} failed`);
  if (fail) process.exit(1);
} else if (archive.photoFiles.length) console.log(`photos: ${archive.photoFiles.length} file(s) were NOT uploaded (give --storage-url and RESTORE_SECRET_KEY to upload them).`);
console.log('\nRestore finished. Everyone signs in again with an email code; team members set up two-step sign-in again.');
