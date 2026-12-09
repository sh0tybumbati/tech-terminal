// Moderation end-to-end against the LIVE Supabase project, driving the built site (dist/) in three browsers:
// a seller, a reporter and a moderator. Report -> live badge -> hide with a reason -> seller sees it -> unhide ->
// suspend (listings hidden, posting refused) -> reinstate -> audit log. Needs the SECRET key; never run in CI.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert';

const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)));
const url = env.VITE_SUPABASE_URL, pub = env.VITE_SUPABASE_PUBLISHABLE_KEY, secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) { console.error('Need SUPABASE_SECRET_KEY in the environment.'); process.exit(1); }
const opts = { auth: { autoRefreshToken: false, persistSession: false } };
const admin = createClient(url, secret, opts);
const anon = createClient(url, pub, opts);
const tag = randomBytes(3).toString('hex'), pw = randomBytes(12).toString('hex');
const mk = (who, name) => ({ who, name, email: `e2e-${who}-${tag}@e2e.tech-terminal.invalid` });
const S = mk('seller', 'Seller Mod'), R = mk('reporter', 'Reporter Mod'), M = mk('mod', 'Mod E2E');
const m1 = 'ZZ Mod One ' + tag, m2 = 'ZZ Mod Two ' + tag;
const step = (s) => console.log('  ok -', s);
const count = async (table, build) => (await build(admin.from(table).select('*', { count: 'exact', head: true }))).count;
const visible = async (id) => (await anon.from('listings').select('id').eq('id', id)).data.length;

for (const u of [S, R, M]) {
  const r = await admin.auth.admin.createUser({ email: u.email, password: pw, email_confirm: true });
  assert(!r.error, 'create ' + u.who + ': ' + r.error?.message);
  u.id = r.data.user.id;
  const p = await admin.from('profiles').insert({ id: u.id, name: u.name, agreed_terms_at: new Date().toISOString() });
  assert(!p.error, 'profile ' + u.who + ': ' + p.error?.message);
}
assert(!(await admin.from('moderators').insert({ user_id: M.id })).error);
const mkListing = async (model) => (await admin.from('listings').insert({ seller_id: S.id, brand: 'Other', model, year: 2024, storage: '128 GB', price: 11111, condition: 'B', battery: 90, city: 'Makati', tested: true, unlocked: true, has_box: false }).select('id').single()).data.id;
const L1 = await mkListing(m1), L2 = await mkListing(m2);

const server = await preview({ preview: { port: 4180, strictPort: true, open: false } });
const b = await chromium.launch();
const errs = [];
let failed = false;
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
  await p.waitForFunction((n) => document.getElementById('me').textContent.includes(n), u.name, { timeout: 20000 });
  return p;
}
const tab = (p, name) => p.click(`.modal .tab:has-text("${name}")`);
try {
  const pm = await login(M), pr = await login(R), ps = await login(S);
  assert.notEqual(await pm.evaluate(() => getComputedStyle(document.getElementById('adminBtn')).display), 'none', 'moderator sees the button');
  assert.equal(await pr.evaluate(() => getComputedStyle(document.getElementById('adminBtn')).display), 'none', 'ordinary user does not');
  step('three users signed in; only the moderator has the Moderation button');

  // R reports L1 through the UI
  await pr.fill('#q', m1);
  await pr.waitForTimeout(800);
  await pr.locator('.r:not(.empty)').first().click();
  await pr.click('.modal button:text-is("Report")');
  await pr.fill('.modal textarea', 'photos look stolen');
  await pr.click('.modal button:text-is("Send report")');
  await pr.waitForFunction(() => /Thanks/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
  assert.equal(await count('reports', (q) => q.eq('listing_id', L1)), 1);
  await admin.from('reports').insert({ listing_id: L1, reporter_id: M.id, reason: 'Stolen or blacklisted phone', detail: 'IMEI is blacklisted' });
  await pm.waitForFunction(() => document.getElementById('repN').textContent === '2', null, { timeout: 20000 });
  step('reports reached the moderator live (badge shows 2)');

  // the panel groups them under one listing
  await pm.click('#adminBtn');
  await pm.waitForSelector('.mcard');
  assert.equal(await pm.locator('.mcard').count(), 1, 'one card for the one listing');
  assert.match(await pm.textContent('.mcard'), /2 reports/);
  assert.match(await pm.textContent('.mcard'), /photos look stolen/);
  assert.match(await pm.textContent('.mcard'), /Reported by Reporter Mod/);
  if (process.env.SHOT_DIR) await pm.screenshot({ path: process.env.SHOT_DIR + '/mod-panel.png' });
  step('panel shows one card with both reports and who filed them');

  // hide with a reason
  await pm.click('.mcard button:text-is("Hide…")');
  await pm.selectOption('.modal select', 'Scam or fake listing');
  await pm.fill('.modal textarea', 'stolen photos');
  await pm.click('.modal button:text-is("Hide listing")');
  await pm.waitForSelector('.modal >> text=No open reports');
  const l1 = (await admin.from('listings').select('hidden,hidden_reason').eq('id', L1).single()).data;
  assert.equal(l1.hidden, true);
  assert.equal(l1.hidden_reason, 'Scam or fake listing – stolen photos');
  assert.equal(await count('reports', (q) => q.eq('listing_id', L1).eq('resolved', false)), 0, 'every report on it is closed');
  assert.equal(await visible(L1), 0, 'visitors can no longer see it');
  assert.equal(await pm.textContent('#repN'), '0');
  step('hidden with a reason: reports closed, invisible to visitors');

  // the seller is told
  await ps.reload();
  await ps.waitForSelector('.r:not(.empty)');
  await ps.waitForFunction((n) => document.getElementById('me').textContent.includes(n), S.name, { timeout: 15000 });
  await ps.click('#me button');
  await ps.waitForSelector('.modal >> text=Hidden by a moderator');
  assert.match(await ps.textContent('.modal'), /Scam or fake listing – stolen photos/);
  step('seller sees their listing was hidden, and why');
  await ps.keyboard.press('Escape');

  // unhide from the Hidden tab
  await tab(pm, 'Hidden');
  assert.match(await pm.textContent('.modal'), /Scam or fake listing – stolen photos/);
  await pm.click('.modal button:text-is("Unhide")');
  await pm.waitForFunction(() => /No\w* is hidden|Nothing is hidden/.test(document.querySelector('.modal')?.textContent ?? ''), null, { timeout: 10000 });
  assert.equal(await visible(L1), 1, 'visible again');
  step('unhidden: back on the board');

  // suspend the seller from a fresh report on L2
  await admin.from('reports').insert({ listing_id: L2, reporter_id: R.id, reason: 'Scam or fake listing', detail: 'second offence' });
  await pm.waitForFunction(() => document.getElementById('repN').textContent === '1', null, { timeout: 20000 });
  await tab(pm, 'Reports');
  await pm.click('.mcard button:text-is("Suspend seller…")');
  await pm.fill('.modal textarea', 'repeated scams');
  await pm.click('.modal button:text-is("Suspend Seller Mod")');
  await pm.click('.modal button:text-is("Tap again to confirm")');
  await pm.waitForSelector('.modal h2:text-is("Moderation")', { timeout: 10000 }); // back on the panel once the suspension is done
  assert.equal(await count('suspensions', (q) => q.eq('user_id', S.id)), 1);
  assert.equal(await visible(L1) + await visible(L2), 0, 'all of the seller\'s listings are hidden');
  step('suspended: every listing of theirs is hidden');

  // the suspended seller cannot post (UI explains, server refuses)
  await ps.reload();
  await ps.waitForSelector('.r:not(.empty)');
  await ps.waitForFunction((n) => document.getElementById('me').textContent.includes(n), S.name, { timeout: 15000 });
  await ps.click('#sellBtn');
  await ps.waitForFunction(() => /suspended: repeated scams/.test(document.getElementById('toast').textContent), null, { timeout: 8000 });
  const sc = createClient(url, pub, opts);
  assert(!(await sc.auth.signInWithPassword({ email: S.email, password: pw })).error);
  const ins = await sc.from('listings').insert({ seller_id: S.id, brand: 'Other', model: 'Sneaky', year: 2024, storage: '128 GB', price: 5000, condition: 'B' });
  assert.match(ins.error?.message ?? '', /suspended/, 'database refuses a suspended seller');
  const rc = createClient(url, pub, opts);
  await rc.auth.signInWithPassword({ email: R.email, password: pw });
  assert((await rc.rpc('mod_hide_listing', { l: L2, why: 'x' })).error, 'an ordinary user cannot use moderator actions');
  step('suspended seller is told why in the UI; the database refuses them; ordinary users cannot moderate');

  // reinstate
  await tab(pm, 'Suspended');
  assert.match(await pm.textContent('.modal'), /Seller Mod[\s\S]*repeated scams/);
  await pm.click('.modal button:text-is("Reinstate")');
  await pm.click('.modal button:text-is("Tap again to confirm")');
  await pm.waitForSelector('.modal >> text=Nobody is suspended', { timeout: 10000 });
  assert.equal(await visible(L1) + await visible(L2), 2, 'their listings are back');
  step('reinstated: listings restored');

  // audit log
  await tab(pm, 'Activity');
  if (process.env.SHOT_DIR) await pm.screenshot({ path: process.env.SHOT_DIR + '/mod-log.png' });
  const log = await pm.textContent('.modal');
  for (const s of ['Hid a listing', 'Unhid a listing', 'Suspended a seller', 'Reinstated a seller']) assert(log.includes(s), 'log has: ' + s);
  assert(log.includes('Mod E2E'), 'log names the moderator');
  step('activity log lists every action with the moderator\'s name');

  // the previous suspension reason shown nowhere to others; nothing leaked to anon
  assert.equal((await anon.from('suspensions').select('user_id')).data.length, 0, 'visitors cannot read suspensions');
  assert.equal((await anon.from('mod_actions').select('id')).data.length, 0, 'visitors cannot read the log');

  assert.deepStrictEqual(errs.filter((e) => !/Failed to load resource.*(40[0-9])/.test(e)), [], 'no page errors');
  console.log('live moderation test passed');
} catch (e) {
  failed = true;
  console.error(e);
  if (errs.length) console.error('page errors:', errs);
} finally {
  await b.close();
  await server.close();
  await admin.from('mod_actions').delete().eq('mod_id', M.id);
  for (const u of [S, R, M]) await admin.auth.admin.deleteUser(u.id);
  console.log('cleanup: leftover profile rows =', await count('profiles', (q) => q.in('id', [S.id, R.id, M.id])), '| leftover suspensions =', await count('suspensions', (q) => q.eq('user_id', S.id)));
  if (failed) process.exitCode = 1;
}
