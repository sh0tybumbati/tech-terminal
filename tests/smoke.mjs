// Browser smoke test of the localStorage DEMO build (dist-demo/, built without Supabase credentials).
//   npm run build:demo && node tests/smoke.mjs
import { chromium } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert';

const server = await preview({ build: { outDir: 'dist-demo' }, preview: { port: 4173, strictPort: true, open: false } });
const url = server.resolvedUrls.local[0];
const b = await chromium.launch();
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errs.push(m.text()); });
  await p.goto(url);
  await p.waitForTimeout(2500);
  assert(!(await p.evaluate(() => document.getElementById('back').classList.contains('show'))), 'no popup on load');
  assert.match(await p.textContent('#status'), /Static demo/);
  assert((await p.locator('.r:not(.empty)').count()) >= 6, 'board shows rows');
  // sign up is required before posting, and needs the terms box
  await p.click('#sellBtn');
  await p.fill('input[placeholder="Shown on your listings"]', 'Test');
  await p.fill('input[placeholder="e.g. Quezon City"]', 'Makati');
  await p.fill('input[placeholder="Viber / Messenger / phone"]', 'viber 0917 000');
  await p.click('text=Create profile');
  assert.match(await p.textContent('.err'), /accept the Terms/);
  await p.check('.modal input[type=checkbox]');
  await p.click('text=Create profile');
  await p.waitForTimeout(900); // post form opens after sign-up
  await p.selectOption('.modal select >> nth=0', 'Apple');
  await p.fill('input[placeholder="e.g. 32000"]', '45000');
  await p.click('text=Post to the board');
  await p.waitForTimeout(1500);
  // search finds it, filters and saved searches work
  await p.fill('#q', 'iphone 17 pro max');
  await p.waitForTimeout(800);
  assert((await p.locator('.r:not(.empty)').count()) >= 1, 'search shows rows');
  await p.click('text=☆ Save this search');
  await p.click('#favBtn');
  assert((await p.textContent('.modal')).includes('iphone 17 pro max'), 'saved search listed');
  await p.keyboard.press('Escape');
  // a listing opens, and the profile survives a reload (localStorage)
  await p.fill('#q', '');
  await p.waitForTimeout(600);
  await p.locator('.r:not(.empty)').first().click();
  assert.match(await p.textContent('.modal h2'), /iPhone|Galaxy|Pixel|Xiaomi|Redmi|POCO|Find|Reno|vivo|X200|V\d|realme|GT|Nothing/i);
  await p.keyboard.press('Escape');
  await p.reload();
  await p.waitForTimeout(1200);
  assert.match(await p.textContent('#me'), /Test/, 'profile persisted');

  // one held brand fills BOTH platforms (6 + 6), then both page on together
  const model = (i) => p.locator(`#p${i} .r:not(.empty)`).count();
  await p.click('#gate >> text=/^Apple/');
  await p.waitForTimeout(2500);
  const listed = +/(\d+) listed/.exec(await p.textContent('#p0 .foot'))[1];
  assert(listed > 6, 'the demo has more than six Apple phones');
  assert.equal(await model(0), 6, 'platform 1 full');
  assert.equal(await model(1), Math.min(6, listed - 6), 'platform 2 takes the next phones');
  const names = async (i) => (await p.locator(`#p${i} .r:not(.empty)`).evaluateAll((rs) => rs.map((r) => r.getAttribute('aria-label')))).join('|');
  assert.notEqual(await names(0), await names(1), 'platforms show different phones');
  assert.equal(await p.textContent('#p1 .foot'), await p.textContent('#p0 .foot'), 'both platforms report the same brand total and page');
  assert.match(await p.textContent('#hint'), /both platforms/);

  // sort order: default newest first; price low to high reorders the held brand
  assert.equal(await p.inputValue('#sortSel'), 'new');
  await p.selectOption('#sortSel', 'low');
  await p.waitForTimeout(2500);
  const price = async (i) => (await p.locator(`#p${i} .r:not(.empty)`).evaluateAll((rs) => rs.map((r) => +r.getAttribute('aria-label').split('₱')[1].replace(/,/g, ''))));
  const all = [...(await price(0)), ...(await price(1))];
  assert.deepStrictEqual(all, [...all].sort((x, y) => x - y), 'prices ascend across both platforms');
  await p.click('#gate >> text=/^Apple/'); // release
  assert.equal(await p.inputValue('#sortSel'), 'low', 'sort survives releasing a brand');
  await p.selectOption('#sortSel', 'new');

  // chat (demo): message a seller, see it in the thread and the inbox
  await p.fill('#q', '');
  await p.waitForTimeout(500);
  await p.locator('.r:not(.empty)').first().click();
  await p.click('.modal >> text=Message seller');
  await p.fill('.modal textarea', 'Is this still available?');
  await p.click('.modal button:text-is("Send")');
  await p.waitForSelector('.modal .bub.me >> text=Is this still available?');
  await p.keyboard.press('Escape');
  assert.equal(await p.textContent('#msgN'), '0', 'own messages are not unread');
  await p.click('#msgBtn');
  assert.match(await p.textContent('.modal'), /Is this still available\?/, 'inbox lists the conversation');
  await p.click('.modal .chatrow');
  await p.waitForSelector('.modal .bub.me');
  await p.keyboard.press('Escape');

  // location (fresh browser with a device position in Makati): nearest city is picked on the device, then used for distance
  const ctx2 = await b.newContext({ viewport: { width: 1280, height: 800 }, geolocation: { latitude: 14.5547, longitude: 121.0244 }, permissions: ['geolocation'] });
  const q = await ctx2.newPage();
  q.on('pageerror', (e) => errs.push(e.message));
  await q.goto(url);
  await q.waitForSelector('.r:not(.empty)');
  assert.match(await q.textContent('#fchips .loc'), /Set my area/, 'asks for an area before it can measure distance');
  await q.click('#fchips .loc');
  await q.click('.modal >> text=Use my location');
  await q.waitForFunction(() => /Makati/.test(document.querySelector('#fchips .loc')?.textContent ?? ''), null, { timeout: 8000 });
  assert.match(await q.textContent('#toast'), /nearest city/, 'explains that only a city is used');
  // radius filter: only sellers in or near Makati remain
  const total = +/(\d+) /.exec(await q.textContent('#status'))?.[1] || 38;
  await q.click('#fBtn');
  await q.selectOption('.modal select >> nth=2', '25');
  await q.keyboard.press('Escape');
  await q.waitForTimeout(800);
  assert.match(await q.textContent('#fchips'), /Within 25 km/, 'radius chip');
  const near = +/(\d+) match/.exec(await q.textContent('#p0 .foot'))[1];
  assert(near > 0 && near < total, 'radius narrows the board (' + near + ' of ' + total + ')');
  // a listing shows how far it is
  await q.locator('.r:not(.empty)').first().click();
  assert.match(await q.textContent('.modal .specs'), /(in your area|≈ \d+ km from Makati)/, 'distance shown on the listing');
  await q.keyboard.press('Escape');
  // typing an alias works, and the choice survives a reload
  await q.click('#fchips .loc');
  await q.fill('.modal input', 'QC');
  await q.click('.modal >> text=Save');
  await q.waitForFunction(() => /Quezon City/.test(document.querySelector('#fchips .loc')?.textContent ?? ''));
  await q.reload();
  await q.waitForSelector('.r:not(.empty)');
  assert.match(await q.textContent('#fchips .loc'), /Quezon City/, 'area remembered in this browser');
  await q.click('#fchips .loc');
  await q.fill('.modal input', 'Atlantis');
  await q.click('.modal >> text=Save');
  assert.match(await q.textContent('.modal .err'), /don’t know that place/, 'unknown place is refused politely');
  await ctx2.close();

  assert.deepStrictEqual(errs, [], 'no page errors');
  console.log('smoke test passed');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await b.close();
  await server.close();
}
