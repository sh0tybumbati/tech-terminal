// Browser smoke test of the LIVE build (dist/, talks to the real Supabase project) as an anonymous visitor.
// Read-only: it browses and opens dialogs but never signs in or writes.   npm run build && node tests/smoke-live.mjs
import { chromium } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert';

const server = await preview({ preview: { port: 4174, strictPort: true, open: false } });
const url = server.resolvedUrls.local[0];
const b = await chromium.launch();
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errs.push(m.text()); });
  await p.goto(url);
  await p.waitForSelector('.r:not(.empty)', { timeout: 15000 });
  assert.match(await p.textContent('#status'), /In stock · \d+/, 'live status');
  assert.match(await p.textContent('#me'), /Sign in/, 'visitors are offered sign-in, not forced');
  assert((await p.locator('.r:not(.empty)').count()) >= 6, 'board shows listings without signing in');
  // installable: the manifest, its icons and the favicon are all served
  const base = p.url().split('#')[0];
  const man = await (await p.request.get(base + 'manifest.webmanifest')).json();
  assert.equal(man.display, 'standalone'); assert(man.icons.length >= 3, 'manifest lists icons');
  for (const ic of [...man.icons.map((i) => i.src), 'favicon.png', 'apple-touch-icon.png']) assert.equal((await p.request.get(base + ic)).status(), 200, ic + ' is served');
  // visitors see no admin controls, and a phone shows no seller, contact or report button
  assert.equal(await p.isVisible('#sellBtn'), false, 'no "Add a phone" for visitors');
  assert.equal(await p.isVisible('#adminBtn'), false, 'no "Manage store" for visitors');
  await p.locator('.r:not(.empty)').first().click();
  assert.match(await p.textContent('.modal h2'), /\w+/);
  assert.match(await p.textContent('.modal'), /Sold by the store/);
  assert.equal(await p.locator('.modal >> text=Show contact').count(), 0, 'no contact detail to leak');
  assert.equal(await p.locator('.modal button:text-is("Report")').count(), 0, 'nothing to report');
  // messaging the store asks for an account; both sign-in methods are offered
  await p.click('.modal >> text=Reserve this phone');
  assert.match(await p.textContent('.modal h2'), /Sign in or create an account/);
  await p.waitForSelector('.modal >> text=Continue with Google', { timeout: 10000 }); // appears once the provider lookup resolves
  assert.equal(await p.locator('.modal >> text=Continue with Facebook').count(), 0, 'Facebook stays hidden until VITE_ENABLE_FACEBOOK=1');
  assert(await p.locator('.modal >> text=Email code').count(), 'email-code option');
  await p.click('.modal >> text=Password');
  assert(await p.locator('.modal input[type=password]').count(), 'password option');
  await p.keyboard.press('Escape');
  // regression: closing the sign-in dialog straight away must not let the late provider lookup reopen it
  await p.locator('.r:not(.empty)').first().click();
  await p.click('.modal >> text=Reserve this phone');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(2500);
  assert(!(await p.evaluate(() => document.getElementById('back').classList.contains('show'))), 'sign-in dialog stays closed');
  // search works against live data
  await p.fill('#q', 'galaxy');
  await p.waitForTimeout(800);
  assert((await p.locator('.r:not(.empty)').count()) >= 1, 'search finds galaxy phones');
  assert.deepStrictEqual(errs, [], 'no page errors');
  // the public store page loads from the database (its content is whatever the team has saved, so only the shape is checked)
  await p.keyboard.press('Escape');
  await p.click('#visitLink');
  await p.waitForSelector('.modal h2');
  assert.equal((await p.textContent('.modal h2')).trim(), 'Visit us');
  assert.equal(await p.locator('.modal button:text-is("Edit store details")').count(), 0, 'visitors cannot edit the store details');
  await p.keyboard.press('Escape');
  console.log('live smoke test passed');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await b.close();
  await server.close();
}
