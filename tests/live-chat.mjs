// Two-user chat test against the LIVE Supabase project, driving the built site (dist/) in two separate browsers.
// Seller A has a listing; buyer B messages it. Checks realtime delivery, unread badge, mark-read, replies appearing
// live in an open thread, the review gate (needs the seller's reply), blocking, and cleanup. Needs the SECRET key
// (see tests/live-signed-in.mjs for how to fetch it); never run in CI.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert';

const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)));
const url = env.VITE_SUPABASE_URL, secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) { console.error('Need SUPABASE_SECRET_KEY in the environment.'); process.exit(1); }
const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
const tag = randomBytes(3).toString('hex');
const model = 'ZZ Chat Test ' + tag;
const pw = randomBytes(12).toString('hex');
const mk = (who) => ({ who, email: `e2e-${who}-${tag}@e2e.tech-terminal.invalid` });
const A = mk('seller'), B = mk('buyer');
const step = (s) => console.log('  ok -', s);
const count = async (table, build) => (await build(admin.from(table).select('*', { count: 'exact', head: true }))).count;

for (const u of [A, B]) {
  const r = await admin.auth.admin.createUser({ email: u.email, password: pw, email_confirm: true });
  assert(!r.error, 'create ' + u.who + ': ' + r.error?.message);
  u.id = r.data.user.id;
  const p = await admin.from('profiles').insert({ id: u.id, name: u.who === 'seller' ? 'Seller E2E' : 'Buyer E2E', agreed_terms_at: new Date().toISOString() });
  assert(!p.error, 'profile ' + u.who + ': ' + p.error?.message);
}
const lst = await admin.from('listings').insert({ seller_id: A.id, brand: 'Other', model, year: 2024, storage: '128 GB', price: 12345, condition: 'B', battery: 90, city: 'Makati', tested: true, unlocked: true, has_box: false }).select('id').single();
assert(!lst.error, 'listing: ' + lst.error?.message);

const server = await preview({ preview: { port: 4178, strictPort: true, open: false } });
const b = await chromium.launch();
let failed = false;
const errs = [];
async function login(u) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(u.who + ': ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|favicon/.test(m.text())) errs.push(u.who + ': ' + m.text().slice(0, 200)); });
  await p.goto(server.resolvedUrls.local[0]);
  await p.waitForSelector('.r:not(.empty)', { timeout: 20000 });
  await p.click('#me button');
  await p.click('.modal >> text=Password');
  await p.fill('.modal input[type=email]', u.email);
  await p.fill('.modal input[type=password]', pw);
  await p.click('.modal .btn >> text="Sign in"');
  await p.waitForFunction(() => /Seller E2E|Buyer E2E/.test(document.getElementById('me').textContent), null, { timeout: 20000 });
  return p;
}
try {
  const pa = await login(A), pb = await login(B);
  step('both users signed in, in separate browsers');
  assert.equal(await pa.textContent('#msgN'), '0');

  // B finds the listing and starts a chat
  await pb.fill('#q', model);
  await pb.waitForTimeout(800);
  await pb.locator('.r:not(.empty)').first().click();
  await pb.click('.modal >> text=Message seller');
  await pb.fill('.modal textarea', 'Hi, is it still available?');
  await pb.click('.modal button:text-is("Send")');
  await pb.waitForSelector('.modal .bub.me >> text=still available');
  assert.equal(await count('threads', (q) => q.eq('listing_id', lst.data.id).eq('buyer_id', B.id)), 1, 'thread row');
  assert.equal(await count('messages', (q) => q.eq('sender_id', B.id)), 1, 'message row');
  step('buyer opened a thread and sent a message');

  // A sees it arrive live (no reload): badge + tab title
  await pa.waitForFunction(() => document.getElementById('msgN').textContent === '1', null, { timeout: 20000 });
  assert.match(await pa.title(), /^\(1\)/, 'unread count in the tab title');
  step('seller got it live: badge shows 1');

  // A reads and replies
  await pa.click('#msgBtn');
  assert.match(await pa.textContent('.modal .chatrow'), /Buyer E2E[\s\S]*still available/);
  await pa.click('.modal .chatrow');
  await pa.waitForSelector('.modal .bub >> text=still available');
  await pa.waitForFunction(() => document.getElementById('msgN').textContent === '0', null, { timeout: 10000 });
  await pa.waitForTimeout(800);
  assert.equal(await count('messages', (q) => q.eq('sender_id', B.id).not('read_at', 'is', null)), 1, 'message marked read in the database');
  step('seller opened it: badge cleared, read receipt stored');
  await pa.fill('.modal textarea', 'Yes! Still available.');
  await pa.press('.modal textarea', 'Enter');
  await pa.waitForSelector('.modal .bub.me >> text=Still available');

  // B sees the reply appear in the thread that is already open
  await pb.waitForSelector('.modal .bub >> text=Still available', { timeout: 20000 });
  step('reply appeared live in the buyer\'s open thread');

  // review gate: the seller has replied, so B can now review
  await pb.click('.modal .linkbtn'); // listing link in the thread header
  await pb.click('.modal .seller');
  await pb.waitForSelector('.modal >> text=Leave a review', { timeout: 8000 }).catch(async (e) => { console.error('buyer dialog shows:', (await pb.textContent('.modal')).replace(/\s+/g, ' ').slice(0, 600)); throw e; });
  await pb.click('.modal .starpick button >> nth=3');
  await pb.click('.modal >> text=Post review');
  await pb.waitForFunction(() => /Thanks for the review/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
  assert.equal(await count('reviews', (q) => q.eq('reviewer_id', B.id).eq('seller_id', A.id)), 1, 'review row');
  step('buyer reviewed the seller after the reply');

  // A blocks B; B can no longer send
  await pa.click('.modal button:text-is("Block Buyer E2E")');
  await pa.click('.modal button:text-is("Tap again to confirm")');
  await pa.waitForSelector('.modal >> text=You blocked this person');
  assert.equal(await count('blocks', (q) => q.eq('blocker_id', A.id).eq('blocked_id', B.id)), 1, 'block row');
  await pb.keyboard.press('Escape');
  await pb.click('#msgBtn');
  await pb.click('.modal .chatrow');
  await pb.fill('.modal textarea', 'hello??');
  await pb.click('.modal button:text-is("Send")');
  await pb.waitForSelector('.modal .err >> text=could not be sent', { timeout: 10000 });
  assert.equal(await count('messages', (q) => q.eq('sender_id', B.id)), 1, 'blocked message was not stored');
  step('seller blocked buyer: further messages are refused (without saying why)');

  // the one expected console error: the browser logs the 403 for the message the database refused after the block
  assert.deepStrictEqual(errs.filter((e) => !/^buyer: Failed to load resource.*403/.test(e)), [], 'no page errors');
  console.log('live chat test passed');
} catch (e) {
  failed = true;
  console.error(e);
  if (errs.length) console.error('page errors:', errs);
} finally {
  await b.close();
  await server.close();
  for (const u of [A, B]) await admin.auth.admin.deleteUser(u.id);
  const left = await count('profiles', (q) => q.in('id', [A.id, B.id]));
  console.log('cleanup: test users removed; leftover profile rows =', left);
  if (failed) process.exitCode = 1;
}
