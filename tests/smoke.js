// Browser smoke test for the static demo. Needs Playwright:  npm i -D playwright && npx playwright install chromium
// Run:  node tests/smoke.js        (uses ./index.html via file://)
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await p.waitForTimeout(2500);
  assert(!(await p.evaluate(() => document.getElementById('back').classList.contains('show'))), 'no popup on load');
  assert.match(await p.textContent('#status'), /Static demo/);
  // sign up is required before posting, and needs the terms box
  await p.click('#sellBtn');
  await p.fill('input[placeholder="Shown on your listings"]', 'Test');
  await p.fill('input[placeholder="e.g. Quezon City"]', 'Makati');
  await p.fill('input[placeholder="Viber / Messenger / phone"]', 'viber 0917 000');
  await p.click('text=Create profile');
  assert.match(await p.textContent('.err'), /accept the Terms/);
  await p.check('.modal input[type=checkbox]');
  await p.click('text=Create profile');
  await p.waitForTimeout(900);                         // post form opens after sign-up
  await p.selectOption('.modal select >> nth=0', 'Apple');
  await p.fill('input[placeholder="e.g. 32000"]', '45000');
  await p.click('text=Post to the board');
  await p.waitForTimeout(1500);
  // search finds it, filters and saved searches work
  await p.fill('#q', 'iphone 17 pro max');
  await p.waitForTimeout(800);
  assert(await p.locator('.r:not(.empty)').count() >= 1, 'search shows rows');
  await p.click('text=☆ Save this search');
  await p.click('#favBtn');
  assert((await p.textContent('.modal')).includes('iphone 17 pro max'), 'saved search listed');
  await p.keyboard.press('Escape');
  assert.deepStrictEqual(errs, [], 'no page errors');
  console.log('smoke test passed');
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
