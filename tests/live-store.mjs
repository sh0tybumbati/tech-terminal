// Store end-to-end against the LIVE Supabase project, driving the built site (dist/) in separate browsers:
// two admins and two customers. An admin adds a phone with a photo through the UI; the other admin sees it live and
// edits it; a customer messages the store, the OTHER admin answers (the customer only ever sees "Tech Terminal");
// read state is shared by the team; the team list works; the customer deletes their data; the admin marks the
// phone sold and removes it (photo and rows go). Needs the SECRET key; never run in CI.
//
//   SUPABASE_SECRET_KEY=$(supabase projects api-keys --project-ref <ref> --reveal -o json | python3 -c \
//     'import sys,json;print(next(k["api_key"] for k in json.load(sys.stdin) if k["type"]=="secret"))') \
//   node tests/live-store.mjs          # after `npm run build`
import { chromium } from 'playwright';
import { preview } from 'vite';
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert';

const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)));
const url = env.VITE_SUPABASE_URL, pub = env.VITE_SUPABASE_PUBLISHABLE_KEY, secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) { console.error('Need SUPABASE_SECRET_KEY in the environment.'); process.exit(1); }
const svc = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
const tag = randomBytes(3).toString('hex');
const pw = randomBytes(12).toString('hex');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const mk = (who, name) => ({ who, name, email: `e2e-${who}-${tag}@e2e.tech-terminal.invalid` });
const A1 = mk('admin1', 'Admin One'), A2 = mk('admin2', 'Admin Two'), C = mk('cust', 'Cora Customer'), D = mk('cust2', 'Dan Customer');
const step = (s) => console.log('  ok -', s);
const one = async (q) => { const r = await q; assert(!r.error, r.error?.message); return r.data; };
const price = 23456;

for (const u of [A1, A2, C, D]) {
  const r = await svc.auth.admin.createUser({ email: u.email, password: pw, email_confirm: true });
  assert(!r.error, 'create ' + u.who + ': ' + r.error?.message);
  u.id = r.data.user.id;
}
for (const u of [A1, A2]) {
  await one(svc.from('profiles').insert({ id: u.id, name: u.name, agreed_terms_at: new Date().toISOString() }));
  await one(svc.from('admins').insert({ user_id: u.id, role: 'owner' }));
}
await one(svc.from('profiles').insert({ id: D.id, name: D.name, agreed_terms_at: new Date().toISOString() }));

const server = await preview({ preview: { port: 4177, strictPort: true, open: false } });
const b = await chromium.launch();
const errs = [];
let failed = false, listingId;
async function open(u, ready) {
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
  try { await p.waitForFunction((re) => new RegExp(re).test(document.getElementById('me').textContent), ready, { timeout: 20000 }); }
  catch (e) { console.error(u.who + ' sign-in stuck; #me=', await p.textContent('#me'), '| dialog:', (await p.textContent('.err').catch(() => '?')), '| errs:', errs.slice(-3)); throw e; }
  return p;
}
const find = async (p, q) => { await p.fill('#q', q); await p.waitForTimeout(700); };
const model = 'ZZ Store Test ' + tag;

try {
  // ---- a customer's browser: signed in but with no profile yet ----
  const pc = await open(C, 'Finish profile');
  assert.equal(await pc.isVisible('#sellBtn'), false, 'a customer has no "Add a phone"');
  assert.equal(await pc.isVisible('#adminBtn'), false, 'a customer has no "Manage store"');
  step('customer signed in: no admin controls');

  // ---- admin 1 adds a phone with a photo through the UI ----
  const p1 = await open(A1, 'Admin One');
  assert.equal(await p1.isVisible('#sellBtn'), true, 'admin sees "Add a phone"');
  assert.equal(await p1.isVisible('#adminBtn'), true, 'admin sees "Manage store"');
  await p1.click('#sellBtn');
  await p1.selectOption('.modal select >> nth=0', 'Other');
  await p1.fill('input[placeholder="e.g. Nothing Phone (2)"]', model);
  await p1.fill('input[placeholder="e.g. 32000"]', String(price));
  await p1.setInputFiles('.modal input[type=file]', { name: 'p.png', mimeType: 'image/png', buffer: png });
  await p1.waitForSelector('.modal .thumb');
  await p1.click('.modal >> text=Add to the board');
  await p1.waitForSelector('.modal', { state: 'hidden', timeout: 15000 }).catch(() => {});
  const rows = await one(svc.from('listings').select('id,status,sample,listing_photos(path)').eq('model', model));
  assert.equal(rows.length, 1, 'the phone is in the database');
  listingId = rows[0].id;
  assert.equal(rows[0].sample, false);
  assert.equal(rows[0].listing_photos.length, 1, 'photo row saved');
  const stored = await svc.storage.from('listing-photos').list(listingId);
  assert.equal(stored.data?.length, 1, 'photo uploaded to storage, filed under the phone (not under an admin)');
  assert.match(stored.data[0].name, /\.webp$/, 'the photo is stored as WebP'); assert.equal(stored.data[0].metadata?.mimetype, 'image/webp');
  step('admin added a phone with a photo through the UI');

  // ---- admin 2 sees it live, no reload, and edits it ----
  const p2 = await open(A2, 'Admin Two');
  await find(p2, model);
  assert((await p2.locator('.r:not(.empty)').count()) >= 1, 'the other admin sees it');
  await p2.locator('.r:not(.empty)').first().click();
  assert.match(await p2.textContent('.modal'), /Manage this phone/, 'admin tools in the detail view');
  await p2.click('.modal >> text=Edit');
  await p2.fill('input[placeholder="e.g. 32000"]', String(price - 1000));
  await p2.click('.modal >> text=Save changes');
  const edited = await one(svc.from('listings').select('price,prev_price').eq('id', listingId).single());
  assert.equal(edited.price, price - 1000, 'a different admin edited the price');
  assert.equal(edited.prev_price, price, 'price drop recorded');
  step('the second admin edited the first admin\'s phone');
  await p2.keyboard.press('Escape');
  // the first admin can see who did that in the activity log
  await p1.click('#adminBtn');
  await p1.click('.modal .tab:text-is("Activity")');
  await p1.waitForSelector(`.modal >> text=${A2.name} changed the price`, { timeout: 10000 });
  assert.match(await p1.textContent('.modal'), new RegExp(A1.name + ' added'), 'the add is logged too');
  await p1.keyboard.press('Escape');
  step('activity log shows who added and who changed the price');

  // ---- the customer finds it and messages the store (creating a profile first) ----
  await find(pc, model);
  await pc.locator('.r:not(.empty)').first().click();
  assert.match(await pc.textContent('.modal'), /Sold by the store/);
  assert.equal(await pc.locator('.modal >> text=Manage this phone').count(), 0, 'no admin tools for a customer');
  // the photo enlarges in a lightbox; Esc closes only the lightbox, not the phone behind it
  await pc.waitForSelector('.modal .gmain img', { timeout: 15000 });
  await pc.click('.modal .gmain img');
  await pc.waitForSelector('.lb img');
  await pc.keyboard.press('Escape');
  await pc.waitForSelector('.lb', { state: 'detached' });
  assert.equal(await pc.locator('.modal h2').count(), 1, 'the phone stays open behind the lightbox');
  await pc.click('.modal >> text=Reserve this phone');
  await pc.fill('input[placeholder="What should the store call you?"]', C.name);
  await pc.fill('input[placeholder="Phone / Viber / Messenger (optional)"]', 'Viber 0917 111 2222');
  await pc.check('.modal input[type=checkbox]');
  await pc.click('.modal >> text=Create profile');
  await pc.waitForSelector('.modal .composer', { timeout: 15000 });
  await pc.fill('.modal textarea', 'Hi! Is the battery still at 90%?');
  await pc.click('.modal button:text-is("Send")');
  await pc.waitForSelector('.modal .bub.me >> text=Is the battery');
  const th = await one(svc.from('threads').select('id,buyer_id,listing_id').eq('buyer_id', C.id));
  assert.equal(th.length, 1); assert.equal(th[0].listing_id, listingId);
  step('customer created a profile and messaged the store');

  // ---- both admins get it live; admin 2 answers ----
  await p1.waitForFunction(() => document.getElementById('msgN').textContent === '1', null, { timeout: 15000 });
  await p2.waitForFunction(() => document.getElementById('msgN').textContent === '1', null, { timeout: 15000 });
  step('both admins see the unread message live');
  await p2.click('#msgBtn');
  assert.match(await p2.textContent('.modal .chatrow'), new RegExp(C.name));
  await p2.click('.modal .chatrow');
  await p2.waitForSelector('.modal .bub >> text=Is the battery');
  assert.match(await p2.textContent('.modal'), /Contact: Viber 0917 111 2222/);
  await p2.waitForFunction(() => document.getElementById('msgN').textContent === '0', null, { timeout: 10000 });
  await p1.waitForFunction(() => document.getElementById('msgN').textContent === '0', null, { timeout: 15000 });
  step('one admin reading it clears the badge for the whole team');
  await p2.fill('.modal textarea', 'Yes, 91% actually. Come by any time today.');
  await p2.click('.modal button:text-is("Send")');
  await p2.waitForSelector('.modal .bub.me >> text=91% actually');

  // ---- the customer sees the reply live, as the store ----
  await pc.waitForSelector('.modal .bub:not(.me) >> text=91% actually', { timeout: 15000 });
  const seen = await pc.textContent('.modal');
  assert(!seen.includes(A2.name) && !seen.includes(A1.name), 'the customer never sees which admin replied');
  assert.match(seen, /Tech Terminal/);
  const msgs = await one(svc.from('messages').select('sender_id,body').eq('thread_id', th[0].id).order('created_at'));
  assert.deepEqual(msgs.map((m) => m.sender_id), [C.id, A2.id], 'the reply is stored against the admin, for the team\'s records');
  step('the customer got the reply live as "Tech Terminal"');
  // an admin reading the thread must not mark the other admins' replies as read by the customer
  const unreadByCustomer = await one(svc.from('messages').select('read_at').eq('thread_id', th[0].id).eq('sender_id', A2.id).single());
  assert(unreadByCustomer.read_at !== null, 'the customer has now read it');

  // the customer, as themselves through the API, cannot look at admins
  const cc = createClient(url, pub, { auth: { persistSession: false } });
  await one(cc.auth.signInWithPassword({ email: C.email, password: pw }));
  assert.equal((await one(cc.from('profiles').select('id').eq('id', A2.id))).length, 0, 'admin profiles are closed to customers');
  assert.equal((await one(cc.from('admins').select('user_id'))).length, 0, 'the team list is closed to customers');
  assert.equal((await cc.from('listings').update({ price: 1 }).eq('id', listingId).select()).data?.length ?? 0, 0, 'a customer cannot change a price');
  step('customer cannot read admins or change stock through the API either');

  // ---- team management ----
  await p1.click('#adminBtn');
  await p1.click('.modal .tab:text-is("Team")');
  await p1.waitForSelector('.modal >> text=Admin Two');
  await p1.fill('.modal input[type=email]', D.email);
  await p1.click('.modal button:text-is("Add to the team")');
  await p1.waitForFunction(() => /Added to the team/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
  assert.equal((await one(svc.from('admins').select('user_id').eq('user_id', D.id))).length, 1, 'teammate added by email');
  assert.equal((await one(svc.from('admins').select('role').eq('user_id', D.id)))[0].role, 'staff', 'a new teammate starts as staff');
  await p1.fill('.modal input[type=email]', 'nobody-' + tag + '@e2e.tech-terminal.invalid');
  await p1.click('.modal button:text-is("Add to the team")');
  await p1.waitForSelector('.modal .err >> text=signed in to the store');
  await p1.locator('.modal .prow', { hasText: D.name }).locator('button:text-is("Remove")').click();
  await p1.locator('.modal .prow', { hasText: D.name }).locator('button:text-is("Tap again to confirm")').click();
  await p1.waitForFunction(() => /Removed from the team/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
  assert.equal((await one(svc.from('admins').select('user_id').eq('user_id', D.id))).length, 0, 'teammate removed');
  await p1.keyboard.press('Escape');
  step('team: add by email works, unknown email is refused politely');

  // ---- admin sells the phone to the customer: warranty boarding pass ----
  await pc.keyboard.press('Escape');
  await p2.keyboard.press('Escape'); // close the chat they were answering in
  await find(p2, model);
  await p2.locator('.r:not(.empty)').first().click();
  await p2.click('.modal >> text=Mark sold');
  await p2.waitForSelector('.modal select[aria-label="Customer"]');
  assert.match(await p2.textContent('.modal select[aria-label="Customer"]'), /Cora Customer · asked about this phone/, 'the customer who asked is offered first');
  await p2.selectOption('.modal select[aria-label="Warranty"]', '30');
  await p2.click('.modal button:text-is("Sell and issue pass")');
  await p2.waitForSelector('.modal .pass', { timeout: 15000 });
  const passText = await p2.textContent('.modal .pass');
  assert.match(passText, /CORA CUSTOMER/); assert.match(passText, /30 DAYS/);
  const slip = await one(svc.from('warranty_slips').select('*').eq('listing_id', listingId).single());
  assert.equal(slip.customer_id, C.id); assert.equal(slip.customer_email, C.email); assert.equal(slip.warranty_days, 30);
  assert.equal((await one(svc.from('listings').select('status').eq('id', listingId).single())).status, 'sold', 'selling marks the phone sold');
  assert(passText.includes(slip.code), 'the pass on screen carries the stored number');
  // the email function is live; without a provider key it says so instead of failing
  await p2.click('.modal button:text-is("Email it")');
  await p2.waitForSelector('.modal >> text=/not set up yet|Emailed to/', { timeout: 15000 });
  step('sold to the customer: pass issued, phone marked sold, email function answers');
  await p2.keyboard.press('Escape');
  // the customer sees their pass; another customer's API view cannot
  await pc.click('#me button');
  await pc.click('.modal button:text-is("My warranty passes")');
  await pc.waitForSelector('.modal .prow >> text=' + slip.code, { timeout: 15000 });
  const dd = createClient(url, pub, { auth: { persistSession: false } });
  await one(dd.auth.signInWithPassword({ email: D.email, password: pw }));
  assert.equal((await one(dd.from('warranty_slips').select('id'))).length, 0, 'another customer cannot read the pass');
  step('the customer sees the pass in their account; others cannot');
  await pc.keyboard.press('Escape');

  // ---- the sale is returned: the team voids the pass ----
  await p2.click('#adminBtn');
  await p2.click('.modal .tab:text-is("Passes")');
  await p2.fill('#passQ', slip.code);
  await p2.waitForSelector('.modal .verdict.good');
  await p2.click('.modal .verdict button:text-is("Open the pass")');
  await p2.click('.modal button:text-is("Void or return this sale")');
  await p2.selectOption('.modal select[aria-label="Reason"]', 'returned');
  await p2.fill('.modal textarea[aria-label="Note"]', 'came back with a cracked screen');
  await p2.click('.modal button:text-is("Void the sale")');
  await p2.click('.modal button:text-is("Tap again to confirm")');
  await p2.waitForSelector('.modal .pass.void', { timeout: 15000 });
  const voided = await one(svc.from('warranty_slips').select('voided_at,void_reason,void_note,voided_by_name').eq('id', slip.id).single());
  assert.ok(voided.voided_at); assert.equal(voided.void_reason, 'returned'); assert.match(voided.void_note, /cracked/);
  assert.equal((await one(svc.from('listings').select('status').eq('id', listingId).single())).status, 'active', 'the phone is back on sale');
  assert.match(await p2.textContent('.modal'), /no longer gives cover/);
  await p2.keyboard.press('Escape');
  await pc.click('#me button');
  await pc.click('.modal button:text-is("My warranty passes")');
  await pc.waitForSelector('.modal .prow:has-text("' + slip.code + '") .tag:text-is("Void")', { timeout: 15000 });
  await pc.keyboard.press('Escape');
  step('voided: the pass shows VOID to the team and the buyer, the phone is back on sale');

  // ---- customer deletes their data ----
  await pc.keyboard.press('Escape');
  await pc.click('#me button');
  await pc.waitForSelector('.modal >> text=Email alerts');
  await pc.locator('.modal label.chk input').check();
  await pc.waitForFunction(() => /Email alerts are on/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
  assert.equal((await one(svc.from('alert_prefs').select('email_alerts').eq('user_id', C.id)))[0].email_alerts, true, 'the choice is saved');
  await pc.locator('.modal label.chk input').uncheck();
  await pc.waitForFunction(() => /Email alerts are off/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
  step('customer turns email alerts on and off from the account dialog');
  await pc.click('.modal >> text=Delete my profile & data');
  await pc.click('.modal button:text-is("Tap again to confirm")');
  await pc.waitForFunction(() => /Sign in/.test(document.getElementById('me').textContent), null, { timeout: 15000 });
  assert.equal((await one(svc.from('threads').select('id').eq('buyer_id', C.id))).length, 0, 'their conversation is gone');
  assert.equal((await one(svc.from('profiles').select('id').eq('id', C.id))).length, 0, 'their profile is gone');
  assert.equal((await one(svc.from('alert_prefs').select('user_id').eq('user_id', C.id))).length, 0, 'their alert choice went with their data');
  assert.equal((await one(svc.from('listings').select('id').eq('id', listingId))).length, 1, 'the stock is untouched');
  assert.equal((await one(svc.from('warranty_slips').select('id').eq('listing_id', listingId))).length, 0, 'their warranty pass went with their data');
  step('customer erased their data; the stock stayed');

  // ---- admin removes the (already sold) phone: photo goes too ----
  await p1.click('#adminBtn');
  await p1.locator('.modal .prow', { hasText: model }).click();
  await p1.click('.modal >> text=Remove');
  await p1.click('.modal button:text-is("Tap again to confirm")');
  await p1.waitForFunction(() => /Phone removed/.test(document.getElementById('toast').textContent), null, { timeout: 15000 });
  // removing only hides it: customers lose sight of it, the team can restore it, the photo stays until it is deleted for good
  const pub0 = createClient(url, pub, { auth: { persistSession: false } });
  assert.equal((await one(svc.from('listings').select('removed_at').eq('id', listingId)))[0]?.removed_at != null, true, 'listing is marked removed, not deleted');
  assert.equal((await one(pub0.from('listings').select('id').eq('id', listingId))).length, 0, 'visitors cannot see a removed phone');
  assert.equal((await one(cc.from('listings').select('id').eq('id', listingId))).length, 0, 'customers cannot see a removed phone');
  assert((await svc.storage.from('listing-photos').list(listingId)).data?.length > 0, 'the photo is kept while it can still be restored');
  await p1.waitForFunction(() => /Phone removed/.test(document.getElementById('toast').textContent) && !!document.querySelector('#toast .tbtn'), null, { timeout: 5000 });
  step('removed: hidden from customers, kept for the team');
  await p1.click('#adminBtn'); await p1.click('.modal .tab:has-text("Removed")');
  await p1.locator('.modal .prow', { hasText: model }).locator('button:text-is("Restore")').click();
  await p1.waitForTimeout(1200);
  assert.equal((await one(cc.from('listings').select('id').eq('id', listingId))).length, 1, 'restoring puts it back for customers');
  step('restored from Removed');
  await p1.click('.modal button.tab:has-text("Stock")').catch(() => {});
  await p1.keyboard.press('Escape');
  await p1.click('#adminBtn');
  await p1.locator('.modal .prow', { hasText: model }).click();
  await p1.click('.modal >> text=Remove');
  await p1.click('.modal button:text-is("Tap again to confirm")');
  await p1.waitForTimeout(1500);
  await p1.click('#adminBtn'); await p1.click('.modal .tab:has-text("Removed")');
  await p1.locator('.modal .prow', { hasText: model }).locator('button:text-is("Delete")').click();
  await p1.click('.modal button:text-is("Tap again to confirm")');
  await p1.waitForFunction(() => /Deleted for good/.test(document.getElementById('toast').textContent), null, { timeout: 15000 });
  assert.equal((await one(svc.from('listings').select('id').eq('id', listingId))).length, 0, 'listing deleted');
  assert.equal((await one(svc.from('listing_photos').select('id').eq('listing_id', listingId))).length, 0, 'photo rows deleted');
  assert.equal((await svc.storage.from('listing-photos').list(listingId)).data?.length ?? 0, 0, 'photo files deleted from storage');
  step('deleted for good: rows and the stored photo are gone');

  // ---- an idle admin is signed out (the test shortens the 30 minutes to 6 seconds) ----
  await p1.keyboard.press('Escape');
  assert.equal(await p1.isVisible('#adminBtn'), true, 'the admin is signed in before');
  await p1.evaluate(() => { localStorage.setItem('tt-idle-ms', '6000'); localStorage.setItem('tt-last-active', String(Date.now())); });
  await p1.waitForFunction(() => /Sign in/.test(document.getElementById('me').textContent), null, { timeout: 40000 });
  assert.equal(await p1.isVisible('#adminBtn'), false, 'the admin controls are gone');
  await p1.waitForFunction(() => /signed out after/i.test(document.getElementById('toast').textContent), null, { timeout: 5000 });
  step('an idle admin is signed out and told why');

  const realErrs = errs.filter((e) => !/403|406|Failed to load resource/.test(e));
  assert.deepStrictEqual(realErrs, [], 'page errors: ' + JSON.stringify(realErrs));
  console.log('live store test passed');
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await b.close();
  await server.close();
  if (listingId) { await svc.from('listings').delete().eq('id', listingId); const l = await svc.storage.from('listing-photos').list(listingId); if (l.data?.length) await svc.storage.from('listing-photos').remove(l.data.map((f) => `${listingId}/${f.name}`)); }
  await svc.from('listings').delete().eq('model', model);
  for (const u of [A1, A2, C, D]) if (u.id) await svc.auth.admin.deleteUser(u.id);
  console.log('cleanup: test users removed; admins left =', (await svc.from('admins').select('user_id', { count: 'exact', head: true })).count);
  if (failed) process.exitCode = 1;
}
