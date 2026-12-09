// Signed-in end-to-end test against the LIVE Supabase project, driving the built site (dist/) in Chromium.
// Creates a throwaway confirmed user, runs profile -> post (with photo) -> favourite -> saved search -> report ->
// mark sold -> delete-my-data through the real UI, checks the database and storage after each step, then
// deletes the user. Needs the project's SECRET key (bypasses RLS) in the environment; never run it in CI.
//
//   SUPABASE_SECRET_KEY=$(supabase projects api-keys --project-ref <ref> --reveal -o json | python3 -c \
//     'import sys,json;print(next(k["api_key"] for k in json.load(sys.stdin) if k["type"]=="secret"))') \
//   node tests/live-signed-in.mjs          # after `npm run build`
import { chromium } from 'playwright';
import { preview } from 'vite';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert';

const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)));
const url = env.VITE_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) { console.error('Need SUPABASE_SECRET_KEY in the environment.'); process.exit(1); }

const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
const email = `e2e-${randomBytes(4).toString('hex')}@e2e.tech-terminal.invalid`;
const password = randomBytes(12).toString('hex');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const count = async (table, col, val) => (await admin.from(table).select('*', { count: 'exact', head: true }).eq(col, val)).count;
const step = (s) => console.log('  ok -', s);

const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
assert(!created.error, 'create test user: ' + created.error?.message);
const uid = created.data.user.id;
const server = await preview({ preview: { port: 4176, strictPort: true, open: false } });
const b = await chromium.launch();
let failed = false;
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errs.push(m.text()); });
  await p.goto(server.resolvedUrls.local[0]);
  await p.waitForSelector('.r:not(.empty)', { timeout: 15000 });

  // sign in with a password through the UI
  await p.click('#me button');
  await p.click('.modal >> text=Password');
  await p.fill('.modal input[type=email]', email);
  await p.fill('.modal input[type=password]', password);
  await p.click('.modal .btn >> text="Sign in"');
  await p.waitForFunction(() => /Finish profile/.test(document.getElementById('me').textContent), null, { timeout: 15000 });
  step('password sign-in; header offers "Finish profile"');

  // profile -> post form
  await p.click('#sellBtn');
  await p.fill('input[placeholder="Shown on your listings"]', 'E2E Tester');
  await p.fill('input[placeholder="e.g. Quezon City"]', 'Makati');
  await p.fill('input[placeholder="Viber / Messenger / phone"]', 'Viber 0917 555 0000');
  await p.check('.modal input[type=checkbox]');
  await p.click('.modal >> text=Create profile');
  await p.waitForSelector('.modal h2 >> text=Post a phone', { timeout: 10000 });
  assert.equal(await count('profiles', 'id', uid), 1, 'profile row');
  assert.equal(await count('profile_contacts', 'user_id', uid), 1, 'profile contact row');
  step('profile created (+ private contact)');

  await p.fill('input[placeholder="e.g. 32000"]', '45000');
  await p.setInputFiles('.modal input[type=file]', { name: 'phone.png', mimeType: 'image/png', buffer: png });
  await p.waitForSelector('.modal .thumb', { timeout: 10000 });
  await p.click('.modal >> text=Post to the board');
  await p.waitForFunction(() => /Posted!/.test(document.getElementById('toast').textContent), null, { timeout: 20000 });
  const { data: mine } = await admin.from('listings').select('id,price,status,seller_id').eq('seller_id', uid);
  assert.equal(mine.length, 1, 'one listing');
  const lid = mine[0].id;
  assert.equal(mine[0].price, 45000);
  assert.equal(await count('listing_photos', 'listing_id', lid), 1, 'photo row');
  assert.equal(await count('listing_contacts', 'listing_id', lid), 1, 'listing contact row');
  const files = await admin.storage.from('listing-photos').list(`${uid}/${lid}`);
  assert.equal(files.data.length, 1, 'photo object in storage');
  step('listing posted with photo + contact; storage object present');

  // favourite + saved search + report on a demo listing
  await p.keyboard.press('Escape');
  await p.fill('#q', 'galaxy');
  await p.waitForTimeout(700);
  await p.locator('.r:not(.empty)').first().click();
  await p.click('.modal >> text=Save');
  await p.waitForFunction(() => /Saved/.test(document.querySelector('.modal')?.textContent ?? ''), null, { timeout: 10000 });
  await p.waitForTimeout(600);
  assert.equal(await count('favorites', 'user_id', uid), 1, 'favourite row');
  step('favourite saved');
  await p.click('.modal >> text=Report');
  await p.click('.modal >> text=Send report');
  await p.waitForFunction(() => /Thanks/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
  assert.equal(await count('reports', 'reporter_id', uid), 1, 'report row');
  step('report filed');
  await p.click('.back', { position: { x: 5, y: 5 } }).catch(() => {});
  await p.keyboard.press('Escape');
  await p.click('text=☆ Save this search');
  await p.waitForTimeout(1200);
  assert.equal(await count('saved_searches', 'user_id', uid), 1, 'saved search row');
  step('search saved');

  // sell it: own profile -> listing -> Mark sold
  await p.fill('#q', '');
  await p.click('#me button');
  await p.locator('.modal .prow').first().click();
  await p.click('.modal >> text=Mark sold');
  await p.waitForTimeout(1500);
  assert.equal((await admin.from('listings').select('status').eq('id', lid).single()).data.status, 'sold');
  step('marked sold');

  // delete everything of mine through the UI (two-tap confirm), then sign-out happens by itself
  await p.click('#me button');
  await p.click('.modal >> text=Edit profile');
  await p.click('.modal >> text=Delete my profile & data');
  await p.click('.modal >> text=Tap again to confirm');
  await p.waitForFunction(() => /Sign in/.test(document.getElementById('me').textContent), null, { timeout: 15000 });
  assert.equal(await count('profiles', 'id', uid), 0, 'profile deleted');
  assert.equal(await count('listings', 'seller_id', uid), 0, 'listings deleted');
  assert.equal(await count('favorites', 'user_id', uid), 0, 'favourites deleted');
  assert.equal(await count('saved_searches', 'user_id', uid), 0, 'saved searches deleted');
  assert.equal(await count('reports', 'reporter_id', uid), 0, 'reports deleted');
  const left = await admin.storage.from('listing-photos').list(`${uid}/${lid}`);
  assert.equal(left.data.length, 0, 'photo object removed from storage');
  step('delete-my-data erased rows and storage; signed out');

  assert.deepStrictEqual(errs, [], 'no page errors');
  console.log('live signed-in test passed');
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await b.close();
  await server.close();
  await admin.auth.admin.deleteUser(uid);
  const leftover = await count('profiles', 'id', uid);
  console.log('cleanup: test user removed; leftover profile rows =', leftover);
  if (failed) process.exitCode = 1;
}
