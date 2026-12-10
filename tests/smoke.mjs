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
  // customers cannot post: the stock is managed by admins, so none of the admin controls show
  assert.equal(await p.isVisible('#sellBtn'), false, 'no "Add a phone" for customers');
  // the split-flap blocks (and the halves that flip) are one shade darker than the panel they sit on, never lighter
  const lum = await p.evaluate(() => {
    const rgb = (e) => getComputedStyle(e).backgroundColor.match(/\d+/g).slice(0, 3).map(Number);
    const L = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const t = document.querySelector('.r:not(.empty) .tile');
    return { panel: L(rgb(document.querySelector('.panel'))), still: L(rgb(t.querySelector('.u'))), flip: L(rgb(t.querySelector('.fu'))) };
  });
  assert(lum.still < lum.panel * 0.9, 'blocks are visibly darker than the panel');
  assert(lum.flip < lum.panel, 'the flipping halves are not lighter than the panel');
  assert.equal(await p.isVisible('#adminBtn'), false, 'no "Manage store" for customers');
  assert.match(await p.textContent('#roleBtn'), /customer/i, 'the demo says which view you are in');
  // a phone opens: no seller, no contact detail, no report button
  await p.locator('.r:not(.empty)').first().click();
  assert.match(await p.textContent('.modal'), /Sold by the store/);
  assert.equal(await p.locator('.modal >> text=Show contact').count(), 0, 'no contact detail');
  assert.equal(await p.locator('.modal button:text-is("Report")').count(), 0, 'nothing to report: the store posts the stock');
  assert.equal(await p.locator('.modal >> text=Manage this phone').count(), 0, 'no admin tools for customers');
  // keyboard focus stays inside the open dialog, forwards and backwards
  for (let i = 0; i < 14; i++) { await p.keyboard.press('Tab'); assert(await p.evaluate(() => document.getElementById('modal').contains(document.activeElement)), 'Tab stays in the dialog'); }
  for (let i = 0; i < 4; i++) { await p.keyboard.press('Shift+Tab'); assert(await p.evaluate(() => document.getElementById('modal').contains(document.activeElement)), 'Shift+Tab stays in the dialog'); }
  assert.equal(await p.getAttribute('#back', 'aria-labelledby'), 'dlgTitle', 'the dialog is named by its heading');
  // the phone has its own link: the address, the tab title and "Copy link" follow it, and the link opens it in a fresh tab
  const phoneHash = await p.evaluate(() => location.hash);
  assert.match(phoneHash, /^#phone=[\w-]+$/, 'the open phone is in the address');
  assert.match(await p.title(), /^(Apple|Samsung|Google|Xiaomi|OPPO|vivo|realme|Other|\w+) .* · /, 'the tab names the phone');
  assert.equal(await p.locator('.modal button:text-is("Copy link")').count(), 1);
  const modelName = (await p.textContent('.modal h2')).trim();
  const tab2 = await b.newPage();
  await tab2.goto(p.url().split('#')[0] + phoneHash);
  await tab2.waitForSelector('.modal h2', { timeout: 10000 });
  assert.equal((await tab2.textContent('.modal h2')).trim(), modelName, 'the link opens that phone');
  await tab2.close();
  const tab3 = await b.newPage();
  await tab3.goto(p.url().split('#')[0] + '#phone=does-not-exist');
  await tab3.waitForFunction(() => /no longer in the store/.test(document.getElementById('toast')?.textContent ?? ''), null, { timeout: 10000 });
  assert.equal(await tab3.evaluate(() => location.hash), '', 'a dead link is cleared');
  await tab3.close();
  // compare two phones: the first goes in a tray, the second opens the comparison
  await p.click('.modal button:text-is("Compare")');
  await p.waitForSelector('#cmpTray');
  assert.match(await p.textContent('#cmpTray'), /pick one more/, 'the tray asks for a second phone');
  await p.locator('.r:not(.empty)').nth(3).click();
  await p.waitForSelector('.modal button:text-is("Compare")');
  await p.click('.modal button:text-is("Compare")');
  await p.waitForSelector('.modal table.cmp');
  assert.equal(await p.locator('.modal table.cmp tbody tr').count(), 10, 'ten points are compared');
  assert(await p.locator('.modal table.cmp td.win').count() >= 1, 'a better value is marked');
  assert.match(await p.textContent('.modal .hint'), /better on|same number/, 'a summary is given');
  await p.click('.modal button:text-is("Start again")');
  assert.equal(await p.locator('#cmpTray').count(), 0, 'the tray is gone after starting again');
  await p.locator('.r:not(.empty)').first().click();
  await p.waitForSelector('.modal h2');
  // messaging the store needs a profile and the terms box; the button is "Reserve this phone" and pre-writes the request
  assert.equal(await p.locator('.modal button:text-is("Reserve this phone")').count(), 1);
  await p.click('.modal >> text=Reserve this phone');
  await p.fill('input[placeholder="What should the store call you?"]', 'Test');
  await p.fill('input[placeholder="Phone / Viber / Messenger (optional)"]', 'viber 0917 000');
  await p.click('text=Create profile');
  assert.match(await p.textContent('.err'), /accept the Terms/);
  await p.check('.modal input[type=checkbox]');
  await p.click('text=Create profile');
  await p.waitForSelector('.modal .composer', { timeout: 5000 }); // the conversation opens straight after sign-up
  assert.match(await p.inputValue('.modal textarea'), /I’d like to reserve the .* Is it still available\?/, 'the request is pre-written');
  await p.fill('.modal textarea', 'Is this still available?');
  await p.click('.modal button:text-is("Send")');
  await p.waitForSelector('.modal .bub.me >> text=Is this still available?');
  await p.keyboard.press('Escape');
  assert.equal(await p.textContent('#msgN'), '0', 'own messages are not unread');
  // the store page: address, hours with today marked, payments; then booking a visit sends a request into the chat
  await p.click('#visitLink');
  await p.waitForSelector('.modal .visitstatus');
  const visit = await p.textContent('.modal');
  assert.match(visit, /Opening hours/); assert.match(visit, /GCash/); assert.match(visit, /Sunday.*Closed/s, 'a closed day is shown');
  assert.equal(await p.locator('.modal table.hours tr.today').count(), 1, 'today is marked');
  assert.equal(await p.locator('.modal button:text-is("Edit store details")').count(), 0, 'customers cannot edit the details');
  await p.keyboard.press('Escape');
  await p.locator('.r:not(.empty)').nth(2).click();
  await p.click('.modal button:text-is("Book a visit")');
  await p.waitForSelector('.modal select[aria-label="Day"]');
  assert((await p.locator('.modal select[aria-label="Time"] option').count()) >= 1, 'times are offered');
  await p.fill('.modal input[aria-label="Anything to add"]', 'I will bring my old phone');
  await p.click('.modal button:text-is("Send visit request")');
  await p.waitForSelector('.modal .bub.me >> text=Visit request:');
  assert.match(await p.textContent('.modal .bub.me >> text=Visit request:'), /to see the .*I will bring my old phone\. Please confirm\./, 'the request names the phone and the note');
  await p.keyboard.press('Escape');
  // search finds a phone, and saved searches work
  await p.fill('#q', 'iphone 17 pro max');
  await p.waitForTimeout(800);
  assert((await p.locator('.r:not(.empty)').count()) >= 1, 'search shows rows');
  await p.click('text=Save this search');
  await p.click('#favBtn');
  assert((await p.textContent('.modal')).includes('iphone 17 pro max'), 'saved search listed');
  await p.keyboard.press('Escape');
  await p.fill('#q', '');
  await p.waitForTimeout(600);
  await p.reload();
  await p.waitForTimeout(1200);
  assert.match(await p.textContent('#me'), /Test/, 'profile persisted');

  // one held brand fills BOTH platforms (10 + 10 on desktop), then both page on together
  const model = (i) => p.locator(`#p${i} .r:not(.empty)`).count();
  // the search lives in the address bar, and a shared link restores it
  await p.fill('#q', 'iphone 15'); await p.waitForTimeout(200);
  assert.match(p.url(), /[?&]q=iphone\+15/, 'the search shows in the address bar');
  const shared = p.url();
  const p2 = await b.newPage(); await p2.goto(shared); await p2.waitForSelector('.r:not(.empty)');
  assert.equal(await p2.inputValue('#q'), 'iphone 15', 'a shared link restores the search');
  await p2.close();
  await p.fill('#q', ''); await p.waitForTimeout(200);
  assert.doesNotMatch(p.url(), /[?&]q=/, 'clearing the search clears the address');
  await p.click('#gate >> text=/^Apple/');
  await p.waitForTimeout(2500);
  const listed = +/(\d+) listed/.exec(await p.textContent('#p0 .foot'))[1];
  const R = 10; // rows per platform at this desktop viewport
  assert(listed > R, 'the demo has more Apple phones than one platform holds');
  assert.equal(await model(0), R, 'platform 1 full');
  assert.equal(await model(1), Math.min(R, listed - R), 'platform 2 takes the next phones');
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

  // admin view: the same conversation from the store's side, a reply, and managing stock
  await p.fill('#q', '');
  await p.waitForTimeout(500);
  await p.click('#roleBtn');
  assert.equal(await p.isVisible('#sellBtn'), true, 'admins can add phones');
  assert.equal(await p.isVisible('#adminBtn'), true, 'admins can manage the store');
  assert.equal(await p.textContent('#msgN'), '2', 'both customer messages are unread for the store');
  await p.click('#msgBtn');
  assert.match(await p.textContent('.modal'), /Test/, 'admin inbox names the customer');
  assert.match(await p.textContent('.modal .tabs'), /Unread \(2\)/, 'the inbox can show just the unread');
  assert.match(await p.textContent('.modal'), /Visit request: I would like to come by/, 'a visit request lands in the inbox');
  assert.equal(await p.isChecked('#alertSound'), true, 'a sound alert is on by default');
  await p.uncheck('#alertSound'); await p.waitForTimeout(100);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('pg-notify')).sound), false, 'the alert choice is remembered');
  await p.check('#alertSound');
  await p.click('.modal .tab:has-text("Unread")');
  assert.equal(await p.locator('.modal .chatrow').count(), 2);
  await p.click('.modal .tab:has-text("All")');
  await p.locator('.modal .chatrow', { hasText: 'Is this still available?' }).click();
  await p.waitForSelector('.modal .bub >> text=Is this still available?');
  assert.match(await p.textContent('.modal'), /Contact: viber 0917 000/, 'staff see how to reach the customer');
  // quick replies fill in the customer's name and the phone, and can be edited before sending
  await p.click('.modal .qchip:text-is("Hold it")');
  assert.match(await p.inputValue('.modal textarea'), /I can hold the .+ for you for 24 hours/, 'the quick reply names the phone');
  await p.click('.modal .qchip:text-is("Still available")');
  assert.match(await p.inputValue('.modal textarea'), /Hi Test! Yes, the .+ is still available/, 'and the customer');
  // the team edits the shared quick replies (the list is kept by the backend, not this tab)
  await p.click('.modal .qrow button:text-is("Edit")');
  await p.waitForSelector('.modal textarea[aria-label="Quick replies"]');
  await p.fill('.modal textarea[aria-label="Quick replies"]', 'Visit OK | See you then, {name}!\nThanks | Thank you {name}.');
  await p.click('.modal button:text-is("Save")');
  await p.waitForSelector('.modal .qchip:text-is("Visit OK")');
  assert.equal(await p.locator('.modal .qchip:text-is("Hold it")').count(), 0, 'the old list is replaced');
  await p.click('.modal .qchip:text-is("Visit OK")');
  assert.match(await p.inputValue('.modal textarea'), /See you then, Test!/, 'the saved reply is filled in');
  await p.fill('.modal textarea', 'Yes, come by today.');
  await p.click('.modal button:text-is("Send")');
  await p.waitForSelector('.modal .bub.me >> text=Yes, come by today.');
  await p.keyboard.press('Escape');
  // the team fills in the store details; the Visit us page then shows them
  await p.click('#visitLink');
  await p.click('.modal button:text-is("Edit store details")');
  await p.fill('.modal input[aria-label="Store phone"]', '0917 123 4567');
  await p.uncheck('.modal input[aria-label="Saturday open"]');
  await p.fill('.modal input[aria-label="Other payment options"]', 'Pay on pickup');
  await p.fill('.modal input[aria-label="Map link"]', 'http://not-secure.example');
  await p.click('.modal button:text-is("Save")');
  assert.match(await p.textContent('.modal .err'), /https/, 'an insecure map link is refused');
  await p.fill('.modal input[aria-label="Map link"]', 'https://maps.example/tt');
  await p.click('.modal button:text-is("Save")');
  await p.waitForSelector('.modal .visitstatus');
  const v2 = await p.textContent('.modal');
  assert.match(v2, /0917 123 4567/); assert.match(v2, /Pay on pickup/); assert.match(v2, /Saturday.*Closed/s, 'Saturday is now closed');
  assert.equal(await p.getAttribute('.modal a:text-is("Open in maps")', 'href'), 'https://maps.example/tt');
  await p.keyboard.press('Escape');
  await p.click('#sellBtn');
  // photos: choose two big pictures, they shrink to WebP; reorder; crop to a square; the first one is the cover
  const shots = [];
  for (const colour of ['#d33', '#36c']) {
    const url = await p.evaluate((c) => { const k = document.createElement('canvas'); k.width = 3200; k.height = 2400; const g = k.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 3200, 2400); return k.toDataURL('image/png'); }, colour);
    shots.push({ name: 'shot.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') });
  }
  await p.setInputFiles('.modal input[type=file]:not([capture])', shots);
  await p.waitForFunction(() => document.querySelectorAll('.modal .thumb').length === 2);
  const info = () => p.evaluate(() => [...document.querySelectorAll('.modal .thumb img')].map((i) => ({ src: i.src.slice(0, 20), w: i.naturalWidth, h: i.naturalHeight })));
  let ph = await info();
  assert.equal(ph[0].src, 'data:image/webp;base', 'photos are stored as WebP');
  assert.ok(ph[0].w <= 800 && ph[0].w >= 700 && ph[0].h === 600, 'a 3200x2400 picture is shrunk to 800 px in the demo, not stretched: ' + JSON.stringify(ph[0]));
  assert.equal(await p.locator('.modal .thumb.cover').count(), 1, 'one cover');
  const firstShot = await p.getAttribute('.modal .thumb:nth-child(1) img', 'src');
  await p.click('.modal button[aria-label="Move photo 1 later"]');
  assert.notEqual(await p.getAttribute('.modal .thumb:nth-child(1) img', 'src'), firstShot, 'moving photo 1 later changes the cover');
  assert.equal(await p.getAttribute('.modal .thumb:nth-child(2) img', 'src'), firstShot);
  assert.equal(await p.locator('.modal button[aria-label="Move photo 1 earlier"]').isDisabled(), true, 'the first photo cannot move earlier');
  await p.click('.modal button[aria-label="Crop or turn photo 2"]');
  await p.waitForSelector('.modal .pedit .pcanvas');
  await p.click('.modal .pedit button:text-is("Square")');
  await p.click('.modal .pedit button:text-is("Use this crop")');
  await p.waitForFunction(() => document.querySelector('.modal .pedit').hidden);
  ph = await info();
  assert.equal(ph[1].w, ph[1].h, 'the cropped photo is square: ' + JSON.stringify(ph[1]));
  assert.equal(ph[0].h, 600, 'the other photo is untouched');
  await p.click('.modal button[aria-label="Crop or turn photo 1"]');
  await p.click('.modal .pedit button:text-is("↻ Turn")');
  await p.click('.modal .pedit button:text-is("Use this crop")');
  await p.waitForTimeout(200);
  ph = await info();
  assert.ok(ph[0].h > ph[0].w, 'turning a wide photo makes it tall: ' + JSON.stringify(ph[0]));
  await p.click('.modal button[aria-label="Remove photo 2"]');
  assert.equal(await p.locator('.modal .thumb').count(), 1);
  await p.fill('input[placeholder="e.g. 32000"]', '45678');
  await p.click('text=Add to the board');
  await p.waitForTimeout(1200);
  await p.fill('#q', '45,678');
  await p.waitForTimeout(600);
  await p.fill('#q', 'iphone');
  await p.waitForTimeout(600);
  await p.click('#adminBtn');
  assert.match(await p.textContent('.modal'), /45,678/, 'new phone is in the stock list');
  assert.match(await p.textContent('.modal'), /sample phones are still in the stock/, 'offers to clear the sample stock');
  // the stats strip, bulk actions, Add similar and the CSV export
  assert.match(await p.textContent('.modal .stats'), /For sale/); assert.match(await p.textContent('.modal .stats'), /Potential margin/);
  await p.locator('.modal .prow input.sel').nth(0).check(); await p.locator('.modal .prow input.sel').nth(1).check();
  assert.match(await p.textContent('.modal .bulkbar'), /2 selected/);
  await p.click('.modal .bulkbar button:text-is("Put on hold")');
  await p.waitForTimeout(400);
  assert.equal(await p.locator('.modal .prow:has-text("reserved")').count(), 2, 'two phones put on hold in one go');
  assert.equal(await p.locator('.modal .bulkbar:visible').count(), 0, 'the selection clears afterwards');
  await p.locator('.modal .prow input.sel').nth(0).check(); await p.locator('.modal .prow input.sel').nth(1).check();
  await p.click('.modal .bulkbar button:text-is("Release hold")');
  await p.waitForTimeout(400);
  assert.equal(await p.locator('.modal .prow:has-text("reserved")').count(), 0);
  // shelf labels for the selection: price, QR code, nothing private
  await p.locator('.modal .prow input.sel').nth(0).check(); await p.locator('.modal .prow input.sel').nth(1).check();
  await p.click('.modal .bulkbar button:text-is("Print labels")');
  await p.waitForSelector('.modal .label');
  assert.equal(await p.locator('.modal .label').count(), 2, 'one label per selected phone');
  assert((await p.locator('.modal .label .lqr svg').count()) === 2, 'each label has a QR code');
  assert.match(await p.textContent('.modal .label .lprice'), /₱|PHP|\d,\d{3}/, 'the price is on the label');
  assert.doesNotMatch(await p.textContent('.modal .labels'), /IMEI|cost/i, 'nothing private on a label');
  await p.keyboard.press('Escape');
  await p.click('#adminBtn'); await p.waitForTimeout(500);
  // removing is not the end: Undo in the toast, then Restore and Delete from the Removed tab
  const stockBefore = await p.locator('.modal .prow input.sel').count();
  const gone = (await p.locator('.modal .prow .m b').first().textContent()).trim();
  await p.locator('.modal .prow input.sel').last().check();
  await p.click('.modal .bulkbar button:text-is("Remove")'); await p.click('.modal .bulkbar button:text-is("Tap again to confirm")');
  await p.waitForSelector('#toast .tbtn'); await p.waitForTimeout(300);
  assert.equal(await p.locator('.modal .prow input.sel').count(), stockBefore - 1, 'the removed phone leaves the stock list');
  assert.match(await p.textContent('.modal .tab:has-text("Removed")'), /\(1\)/, 'the Removed tab counts it');
  await p.click('#toast .tbtn'); await p.waitForTimeout(400);
  assert.equal(await p.locator('.modal .prow input.sel').count(), stockBefore, 'Undo puts it straight back');
  await p.locator('.modal .prow input.sel').last().check();
  await p.click('.modal .bulkbar button:text-is("Remove")'); await p.click('.modal .bulkbar button:text-is("Tap again to confirm")');
  await p.waitForTimeout(400);
  await p.click('.modal .tab:has-text("Removed")');
  assert.match(await p.textContent('.modal'), /30 days left/, 'the removed phone shows how long it can be restored');
  await p.locator('.modal .prow').first().locator('button:text-is("Restore")').click(); await p.waitForTimeout(400);
  assert.match(await p.textContent('.modal'), /Nothing removed/, 'restored: nothing left in Removed');
  await p.click('.modal .tab:has-text("Stock")');
  assert.equal(await p.locator('.modal .prow input.sel').count(), stockBefore, 'restore brings it back to the stock');
  await p.locator('.modal .prow input.sel').last().check();
  await p.click('.modal .bulkbar button:text-is("Remove")'); await p.click('.modal .bulkbar button:text-is("Tap again to confirm")');
  await p.waitForTimeout(400);
  await p.click('.modal .tab:has-text("Removed")');
  await p.locator('.modal .prow').first().locator('button:text-is("Delete")').click(); await p.click('.modal button:text-is("Tap again to confirm")'); await p.waitForTimeout(400);
  assert.match(await p.textContent('.modal'), /Nothing removed/, 'deleted for good');
  await p.click('.modal .tab:has-text("Stock")');
  assert.equal(await p.locator('.modal .prow input.sel').count(), stockBefore - 1, 'a phone deleted for good does not come back');
  void gone;
  await p.check('.modal input[aria-label="Select all shown phones"]');
  assert.match(await p.textContent('.modal .bulkbar'), /\d+ selected/);
  await p.click('.modal .bulkbar button:text-is("Clear")');
  const dl = p.waitForEvent('download');
  await p.click('.modal button:text-is("Export CSV")');
  const file = await dl;
  const csv = await (await import('node:fs/promises')).readFile(await file.path(), 'utf8');
  assert.match(csv, /IMEI \/ serial/); assert((csv.match(/\r\n/g) ?? []).length > 20, 'one row per phone');
  assert.match(file.suggestedFilename(), /^tech-terminal-stock-\d{4}-\d{2}-\d{2}\.csv$/);
  await p.locator('.modal .prow').first().click();
  await p.click('.modal button:text-is("Add similar")');
  assert.match(await p.textContent('.modal'), /Copied from the/);
  assert((await p.inputValue('input[placeholder="e.g. 32000"]')).length > 0, 'the price is copied');
  await p.keyboard.press('Escape');
  await p.click('#adminBtn');
  // search filters in place, keeps focus, and sort reorders
  const total = await p.locator('.modal .prow').count();
  await p.click('#stockQ'); await p.keyboard.type('galaxy');
  const vis = () => p.locator('.modal .prow:visible').count();
  assert(total > (await vis()) && (await vis()) > 0, 'stock search narrows the list');
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'stockQ', 'typing keeps focus');
  await p.fill('#stockQ', 'zzzz-nothing'); assert.equal(await vis(), 0); assert.match(await p.textContent('.modal'), /No phone matches/);
  await p.fill('#stockQ', '');
  await p.selectOption('.modal select[aria-label="Sort"]', 'high');
  const first = await p.locator('.modal .prow:visible .m small').first().textContent();
  assert.match(first, /92,000/, 'sorted by price, high first');
  await p.selectOption('.modal select[aria-label="Sort"]', 'new');
  await p.click('.modal .tab:text-is("Team")');
  assert.match(await p.textContent('.modal'), /Who can manage the store/);
  // what staff see: no cost or margin, no removing, no export, no team or removed tabs
  assert.equal(await p.locator('.modal select[aria-label="Role"]').count(), 1, 'owners choose a role when adding someone');
  await p.click('.modal button:text-is("Try the staff view")');
  await p.waitForSelector('#roleBtn .lbl >> text=Demo: staff');
  assert.equal(await p.locator('.modal .tab:text-is("Team")').count(), 0, 'staff have no Team tab');
  assert.equal(await p.locator('.modal .tab:has-text("Removed")').count(), 0, 'staff have no Removed tab');
  assert.equal(await p.locator('.modal button:text-is("Export CSV")').count(), 0, 'staff cannot export the stock');
  assert.doesNotMatch(await p.textContent('.modal .stats'), /margin/i, 'staff do not see the margin');
  await p.locator('.modal .prow').first().click();
  await p.waitForSelector('.modal button:text-is("Edit")');
  assert.equal(await p.locator('.modal button:text-is("Remove")').count(), 0, 'staff cannot remove a phone');
  assert.doesNotMatch(await p.textContent('.modal'), /margin/i, 'a phone page shows staff no margin');
  await p.click('.modal button:text-is("Edit")');
  await p.waitForSelector('.modal .privbox');
  assert.equal(await p.locator('.modal input[placeholder="What the store paid"]').count(), 0, 'staff do not get a cost field');
  await p.keyboard.press('Escape');
  await p.click('#roleBtn'); await p.click('#roleBtn'); // staff -> customer -> owner
  await p.waitForSelector('#roleBtn .lbl >> text=Demo: owner');
  await p.click('#adminBtn');
  await p.click('.modal .tab:text-is("Activity")');
  await p.waitForSelector('.modal >> text=/added · .*45,678|added · /');
  assert.match(await p.textContent('.modal'), /Recent changes by the team/);
  await p.click('.modal .tab:text-is("Stock")');
  // private extras, reserve and release
  await p.locator('.modal .prow', { hasText: '45,678' }).locator('button:text-is("Edit")').click();
  await p.fill('.modal input[placeholder="e.g. 7-day store warranty"]', '7-day store warranty');
  await p.fill('.modal input[placeholder="IMEI or serial number"]', '356938035643809');
  assert.match(await p.textContent('.modal .privbox'), /Valid IMEI/, 'a correct IMEI is confirmed');
  await p.fill('.modal input[placeholder="IMEI or serial number"]', '356938035643808');
  assert.match(await p.textContent('.modal .privbox'), /check digit/, 'a mistyped IMEI is flagged');
  await p.fill('.modal input[placeholder="IMEI or serial number"]', '356938035643809');
  await p.fill('.modal input[placeholder="What the store paid"]', '30000');
  await p.click('.modal >> text=Save changes');
  await p.waitForTimeout(400);
  await p.click('#adminBtn');
  await p.locator('.modal .prow', { hasText: '45,678' }).click();
  assert.match(await p.textContent('.modal'), /7-day store warranty/, 'warranty is shown');
  await p.waitForSelector('.modal .privbox >> text=356938035643809');
  assert.match(await p.textContent('.modal .privbox'), /margin .*15,678/, 'admin sees IMEI, cost and margin');
  await p.selectOption('.modal select[aria-label="How long to hold it"]', '48');
  await p.click('.modal button:text-is("Reserve for")');
  await p.waitForTimeout(300);
  await p.click('#adminBtn');
  assert.match(await p.textContent('.modal'), /45,678 · .*reserved \(about 48 hours left\)/, 'phone is on hold, with the time left');
  await p.locator('.modal .prow', { hasText: '45,678' }).click();
  assert.match(await p.textContent('.modal'), /Release hold/);
  await p.click('.modal button:text-is("Release hold")');
  await p.waitForTimeout(300);
  await p.click('#adminBtn');
  // a hold that has run out frees the phone by itself: backdate one in this browser's stock and reload
  await p.evaluate(() => { const ls = JSON.parse(localStorage.getItem('pg-local')); const l = ls.find((x) => x.price === 45678); l.status = 'reserved'; l.holdUntil = Date.now() - 1000; localStorage.setItem('pg-local', JSON.stringify(ls)); });
  await p.keyboard.press('Escape'); await p.reload(); await p.waitForSelector('.r:not(.empty)');
  await p.click('#adminBtn'); await p.waitForTimeout(500);
  assert.doesNotMatch(await p.locator('.modal .prow', { hasText: '45,678' }).textContent(), /reserved/, 'an expired hold is for sale again');
  // selling asks who bought it and issues a boarding-pass warranty
  await p.locator('.modal .prow', { hasText: '45,678' }).locator('button:text-is("Sold")').click();
  await p.waitForSelector('.modal select[aria-label="Buyer"]');
  await p.selectOption('.modal select[aria-label="Buyer"]', 'walk');
  await p.click('.modal button:text-is("Sell and issue pass")');
  assert.match(await p.textContent('.modal .err'), /buyer’s name/, 'a walk-in needs a name');
  await p.selectOption('.modal select[aria-label="Buyer"]', 'acct');
  assert.match(await p.textContent('.modal select[aria-label="Customer"]'), /Test/, 'the customer who messaged is offered');
  await p.selectOption('.modal select[aria-label="Warranty"]', '90');
  await p.click('.modal button:text-is("Sell and issue pass")');
  await p.waitForSelector('.modal .pass');
  const pass = await p.textContent('.modal .pass');
  assert.match(pass, /TT-[0-9A-F]{4}-[0-9A-F]{4}/, 'the pass has a number');
  assert.match(pass, /3 MONTHS/); assert.match(pass, /TEST/); assert.equal(await p.locator('.modal .pass svg[aria-label^="Barcode"]').count(), 2, 'barcode on the pass and the stub');
  await p.keyboard.press('Escape');
  await p.click('#adminBtn');
  assert.match(await p.textContent('.modal'), /45,678 · .*sold/, 'marked sold');
  await p.locator('.modal .prow', { hasText: '45,678' }).click();
  assert.match(await p.textContent('.modal'), /Similar phones still for sale/, 'a sold phone points to similar ones');
  await p.keyboard.press('Escape');
  await p.click('#adminBtn');
  await p.click('.modal .tab:text-is("Passes")');
  await p.waitForSelector('.modal .prow >> text=Test');
  assert.match(await p.textContent('.modal'), /iPhone/, 'the pass is listed for admins');
  // verify a pass by typing its number in any form, then log a warranty claim against it
  const code = (await p.textContent('.modal .prow >> text=TT-')).match(/TT-[0-9A-F]{4}-[0-9A-F]{4}/)[0];
  await p.fill('#passQ', code.toLowerCase().replace(/-/g, ' '));
  assert.match(await p.textContent('.modal .verdict'), /Valid pass/, 'a good number is verified');
  assert.match(await p.textContent('.modal .verdict'), /Covered until/);
  await p.fill('#passQ', 'TT-0000-0000');
  assert.match(await p.textContent('.modal .verdict'), /Not found/, 'a made-up number is rejected');
  await p.fill('#passQ', code);
  await p.click('.modal .verdict button:text-is("Open the pass")');
  await p.waitForSelector('.modal .claims textarea');
  await p.click('.modal .claims button:text-is("Log a claim")');
  assert.match(await p.textContent('.modal .claims .err'), /Write what happened/, 'an empty claim is refused');
  await p.fill('.modal .claims textarea', 'Screen stopped responding, display replaced');
  await p.click('.modal .claims button:text-is("Log a claim")');
  await p.waitForSelector('.modal .claim >> text=display replaced');
  await p.keyboard.press('Escape');
  await p.click('#adminBtn');
  await p.click('.modal .tab:text-is("Passes")');
  assert.match(await p.textContent('.modal .prow >> text=TT-'), /1 claim/, 'the pass list shows it has a claim');
  // the sales report counts the sale: revenue from the pass, margin from the saved cost price
  await p.click('.modal .tab:text-is("Sales")');
  await p.waitForSelector('.modal .salesChart');
  const rep = await p.textContent('.modal');
  assert.match(rep, /45,678/, 'revenue shows the sale'); assert.match(rep, /15,678/, 'margin is price minus cost');
  assert.match(rep, /Best sellers/);
  await p.selectOption('.modal select[aria-label="Group sales by"]', 'month');
  await p.waitForSelector('.modal .rtable tbody tr');
  assert.equal(await p.locator('.modal .rtable tbody tr').count(), 12, 'twelve periods in the table');
  await p.keyboard.press('Escape');
  // return the sale: a reason is needed, the pass becomes VOID, the report forgets it, the phone is for sale again
  await p.click('#adminBtn');
  await p.click('.modal .tab:text-is("Passes")');
  await p.fill('#passQ', code);
  await p.click('.modal .verdict button:text-is("Open the pass")');
  await p.click('.modal button:text-is("Void or return this sale")');
  await p.selectOption('.modal select[aria-label="Reason"]', 'returned');
  await p.fill('.modal textarea[aria-label="Note"]', 'Customer changed their mind');
  await p.click('.modal button:text-is("Void the sale")');
  await p.click('.modal button:text-is("Tap again to confirm")');
  await p.waitForSelector('.modal .pass.void');
  assert.match(await p.textContent('.modal'), /no longer gives cover/); assert.match(await p.textContent('.modal'), /Customer changed their mind/);
  assert.equal(await p.locator('.modal button:text-is("Void or return this sale")').count(), 0, 'a void pass cannot be voided again');
  assert.equal(await p.locator('.modal .claims textarea').count(), 0, 'no claim can be logged on a void pass');
  await p.keyboard.press('Escape');
  await p.click('#adminBtn');
  await p.click('.modal .tab:text-is("Passes")');
  await p.fill('#passQ', code);
  assert.match(await p.textContent('.modal .verdict'), /VOID pass/, 'verification says void');
  await p.click('.modal .tab:text-is("Sales")');
  await p.waitForSelector('.modal .empty-s >> text=No sales yet');
  assert.doesNotMatch(await p.textContent('.modal'), /45,678/, 'the voided sale leaves the sales report');
  await p.keyboard.press('Escape');
  // back to the customer: the reply arrives as "the store", unread
  await p.fill('#q', '');
  await p.click('#roleBtn');
  assert.equal(await p.textContent('#msgN'), '1', 'the store reply is unread for the customer');
  await p.click('#msgBtn');
  assert.match(await p.textContent('.modal .chatrow'), /Tech Terminal/, 'replies come from the store');
  assert.match(await p.textContent('.modal .chatrow'), /Yes, come by today\./);
  await p.click('.modal .chatrow');
  await p.waitForSelector('.modal .bub:not(.me) >> text=Yes, come by today.');
  await p.keyboard.press('Escape');
  assert.equal(await p.textContent('#msgN'), '0', 'reading it clears the badge');
  // the buyer finds their pass in their account
  await p.click('#me button');
  await p.click('.modal button:text-is("My warranty passes")');
  await p.waitForSelector('.modal .prow >> text=TT-');
  await p.locator('.modal .prow').first().click();
  await p.waitForSelector('.modal .pass');
  assert.match(await p.textContent('.modal'), /Print \/ save as PDF/);
  assert.equal(await p.locator('.modal button:text-is("Email it")').count(), 0, 'customers cannot email passes');
  await p.keyboard.press('Escape');

  assert.deepStrictEqual(errs, [], 'no page errors');
  // the Taglish interface: the toggle reloads the page in Filipino, phone names stay as they are, and it can be switched back
  await p.click('#langBtn');
  await p.waitForFunction(() => document.documentElement.lang === 'tl');
  await p.waitForSelector('.r:not(.empty)');
  assert.match(await p.textContent('header .brand'), /Segunda-manong/, 'the tagline is in Taglish');
  assert.match(await p.textContent('footer'), /Bisitahin kami/, 'the footer is in Taglish');
  assert.equal(await p.getAttribute('#q', 'placeholder'), 'Maghanap ng phone, model, storage…', 'placeholders are translated');
  await p.locator('.r:not(.empty)').first().click();
  assert.match(await p.textContent('.modal'), /Ikumpara/, 'a phone page is in Taglish');
  assert.match(await p.textContent('.modal h2'), /iPhone|Galaxy|Pixel|Xiaomi|OPPO|vivo|realme|Redmi|POCO|Nothing/, 'phone names are not translated');
  await p.keyboard.press('Escape');
  await p.click('#langBtn');
  await p.waitForFunction(() => document.documentElement.lang === 'en');
  assert.match(await p.textContent('footer'), /Visit us/, 'and back to English');
  console.log('smoke test passed');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await b.close();
  await server.close();
}
