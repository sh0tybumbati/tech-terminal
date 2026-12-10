// Backup of the live store: every table in `public`, the sign-in accounts (id, email, when created, how they sign in; never
// passwords), and the photo files, written as one encrypted archive. Runs nightly in CI; can be run by hand.
//
//   SUPABASE_SECRET_KEY=... BACKUP_PASSPHRASE=... node tools/backup.mjs [out-folder]
//
// The repository is public and so are its workflow logs and artifacts, so:
//   * the archive is encrypted (AES-256, passphrase from BACKUP_PASSPHRASE) before it leaves this script;
//   * the log shows row counts only, never data.
// To read an archive:  openssl enc -d -aes-256-cbc -pbkdf2 -in backup-DATE.tar.gz.enc -out backup.tar.gz -pass env:BACKUP_PASSPHRASE
import { mkdirSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const TABLES = ['listings', 'listing_photos', 'listing_private', 'listing_costs', 'profiles', 'profile_contacts', 'alert_prefs', 'threads', 'messages', 'favorites', 'saved_searches',
  'warranty_slips', 'warranty_claims', 'admins', 'admin_log', 'shop_info', 'team_settings'];
const BUCKET = 'listing-photos';
const MAX_PHOTO_BYTES = 300 * 1024 * 1024; // stop copying photos past this; the rows still say which exist

const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)));
const url = process.env.SUPABASE_URL || env.VITE_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY, pass = process.env.BACKUP_PASSPHRASE;
if (!url || !key || !pass) { console.error('Need SUPABASE_SECRET_KEY and BACKUP_PASSPHRASE in the environment.'); process.exit(1); }
if (pass.length < 16) { console.error('BACKUP_PASSPHRASE is too short (use at least 16 characters).'); process.exit(1); }
const H = { apikey: key, Authorization: 'Bearer ' + key };
const stamp = new Date().toISOString().slice(0, 10);
const out = process.argv[2] || '.';
const work = join(out, `backup-${stamp}`);
rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, 'tables'), { recursive: true }); mkdirSync(join(work, 'photos'), { recursive: true });

async function get(path, init = {}) {
  const r = await fetch(url + path, { ...init, headers: { ...H, ...(init.headers ?? {}) } });
  if (!r.ok) throw new Error(`${path.split('?')[0]} answered ${r.status}`);
  return r;
}

// ----- tables, a page at a time (the API returns at most 1000 rows) -----
const counts = {};
for (const t of TABLES) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = await (await get(`/rest/v1/${t}?select=*`, { headers: { Range: `${from}-${from + 999}`, 'Range-Unit': 'items' } })).json();
    rows.push(...page);
    if (page.length < 1000) break;
  }
  writeFileSync(join(work, 'tables', t + '.json'), JSON.stringify(rows));
  counts[t] = rows.length;
}

// ----- sign-in accounts (no passwords or tokens: the admin API never returns them) -----
const users = [];
for (let page = 1; ; page++) {
  const body = await (await get(`/auth/v1/admin/users?page=${page}&per_page=200`)).json();
  const list = body.users ?? [];
  users.push(...list.map((u) => ({ id: u.id, email: u.email, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at, providers: u.app_metadata?.providers ?? [], email_confirmed_at: u.email_confirmed_at })));
  if (list.length < 200) break;
}
writeFileSync(join(work, 'tables', 'auth_users.json'), JSON.stringify(users));
counts.auth_users = users.length;

// ----- photo files -----
const photos = JSON.parse(readFileSync(join(work, 'tables', 'listing_photos.json'), 'utf8'));
let bytes = 0, copied = 0, skipped = 0;
for (const p of photos) {
  if (!p.path) continue;
  if (bytes > MAX_PHOTO_BYTES) { skipped++; continue; }
  try {
    const buf = Buffer.from(await (await get(`/storage/v1/object/${BUCKET}/${p.path.split('/').map(encodeURIComponent).join('/')}`)).arrayBuffer());
    const file = join(work, 'photos', p.path.replaceAll('/', '__'));
    writeFileSync(file, buf); bytes += buf.length; copied++;
  } catch (e) { skipped++; console.error('photo not copied:', e.message); }
}
writeFileSync(join(work, 'manifest.json'), JSON.stringify({ made: new Date().toISOString(), counts, photos: { copied, skipped, bytes } }, null, 1));

// ----- pack and encrypt -----
const tgz = join(out, `backup-${stamp}.tar.gz`), enc = tgz + '.enc';
execFileSync('tar', ['-czf', tgz, '-C', out, `backup-${stamp}`]);
execFileSync('openssl', ['enc', '-aes-256-cbc', '-salt', '-pbkdf2', '-iter', '200000', '-in', tgz, '-out', enc, '-pass', 'env:BACKUP_PASSPHRASE'], { env: { ...process.env } });
rmSync(tgz); rmSync(work, { recursive: true, force: true });
console.log('backup written:', enc, `(${(statSync(enc).size / 1024).toFixed(0)} KB)`);
console.log('rows:', Object.entries(counts).map(([k, v]) => `${k}=${v}`).join(' '), `| photos copied=${copied} skipped=${skipped}`);
