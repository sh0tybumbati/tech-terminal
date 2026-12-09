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
  assert.deepStrictEqual(errs, [], 'no page errors');
  console.log('smoke test passed');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await b.close();
  await server.close();
}
