// Accessibility scan (axe-core) of the main screens of the demo build: the page, a phone, the admin dialogs, chat,
// the warranty pass and the info pages. Fails on any serious or critical problem. Needs `npm run build:demo` first.
import { chromium } from 'playwright';
import { preview } from 'vite';
import AxeBuilder from '@axe-core/playwright';

const server = await preview({ build: { outDir: 'dist-demo' }, preview: { port: 4175, strictPort: true, open: false } });
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
const url = server.resolvedUrls.local[0];
let bad = 0;
async function scan(name, include) {
  await p.waitForTimeout(450); // let a dialog's entrance animation finish: axe would measure half-faded colours
  let q = new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']);
  if (include) q = q.include(include);
  const r = await q.analyze();
  const hard = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const soft = r.violations.filter((v) => !hard.includes(v));
  for (const v of hard) { bad++; console.log(`✗ ${name}: [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length})\n    ${v.nodes.slice(0, 3).map((n) => n.target.join(' ') + (v.id === 'color-contrast' ? '  ' + (n.any[0]?.data ? `${n.any[0].data.fgColor} on ${n.any[0].data.bgColor} = ${n.any[0].data.contrastRatio} (need ${n.any[0].data.expectedContrastRatio})` : '') : '')).join('\n    ')}`); }
  for (const v of soft) console.log(`· ${name}: [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length})`);
  if (!r.violations.length) console.log('✓ ' + name);
}
try {
  await p.goto(url); await p.waitForSelector('.r:not(.empty)'); await p.waitForTimeout(2500);
  await scan('home');
  await p.locator('.r:not(.empty)').first().click(); await p.waitForSelector('.modal h2');
  await scan('phone detail', '#modal');
  await p.click('.modal >> text=Reserve this phone');
  await p.fill('input[placeholder="What should the store call you?"]', 'Test'); await p.check('.modal input[type=checkbox]');
  await scan('profile form', '#modal');
  await p.click('text=Create profile'); await p.waitForSelector('.composer');
  await scan('chat (customer)', '#modal');
  await p.fill('.modal textarea', 'Is this available?'); await p.click('.modal button:text-is("Send")'); await p.waitForTimeout(300);
  await p.keyboard.press('Escape');
  await p.click('#me button'); await scan('account', '#modal'); await p.keyboard.press('Escape');
  await p.click('#visitLink'); await p.waitForSelector('.modal .visitstatus'); await scan('visit us', '#modal'); await p.keyboard.press('Escape');
  await p.locator('.r:not(.empty)').first().click(); await p.click('.modal button:text-is("Book a visit")'); await p.waitForSelector('.modal select[aria-label="Day"]'); await scan('book a visit', '#modal'); await p.keyboard.press('Escape');
  // the comparison and its tray (two phones picked, as a customer)
  await p.locator('.r:not(.empty)').nth(0).click(); await p.click('.modal button:text-is("Compare")');
  await p.locator('.r:not(.empty)').nth(4).click(); await p.click('.modal button:text-is("Compare")');
  await p.waitForSelector('.modal table.cmp'); await scan('compare two phones', '#modal'); await p.click('.modal button:text-is("Start again")');
  await p.click('#fBtn'); await scan('filters', '#modal'); await p.keyboard.press('Escape');
  await p.click('#favBtn'); await scan('saved phones', '#modal'); await p.keyboard.press('Escape');
  for (const k of ['terms', 'privacy', 'safety', 'checks']) { await p.click(`[data-i="${k}"]`); await scan('info: ' + k, '#modal'); await p.keyboard.press('Escape'); }
  await p.click('#roleBtn'); await p.waitForTimeout(300);
  await p.click('#msgBtn'); await scan('inbox (admin)', '#modal'); await p.click('.modal .chatrow'); await scan('chat (admin, quick replies)', '#modal'); await p.keyboard.press('Escape');
  await p.click('#adminBtn'); await p.waitForTimeout(700); await scan('manage store: stock', '#modal');
  for (const t of ['Passes', 'Sales', 'Removed', 'Team', 'Activity']) { await p.click(`.modal .tab:text-is("${t}")`); await p.waitForTimeout(400); await scan('manage store: ' + t.toLowerCase(), '#modal'); }
  await p.click('.modal .tab:text-is("Stock")');
  await p.locator('.modal .prow input.sel').nth(0).check(); await p.click('.modal .bulkbar button:text-is("Print labels")'); await scan('shelf labels', '#modal');
  await p.screenshot({ path: process.env.SHOT || '/tmp/labels.png' });
  await p.keyboard.press('Escape'); await p.click('#adminBtn'); await p.waitForTimeout(500);
  await p.locator('.modal .prow').first().locator('button:text-is("Sold")').click(); await scan('sale dialog', '#modal');
  await p.selectOption('.modal select[aria-label="Buyer"]', 'walk'); await p.fill('.modal input[placeholder="Buyer’s name"]', 'Maria Santos');
  await p.click('.modal button:text-is("Sell and issue pass")'); await p.waitForSelector('.modal .pass'); await scan('warranty pass', '#modal');
  await p.click('.modal button:text-is("Void or return this sale")'); await scan('void a sale dialog', '#modal');
  await p.click('.modal button:text-is("Void the sale")'); await p.click('.modal button:text-is("Tap again to confirm")');
  await p.waitForSelector('.modal .pass.void'); await scan('void warranty pass', '#modal');
  await p.keyboard.press('Escape');
  await p.click('#sellBtn'); await scan('add a phone', '#modal');
  const png = Buffer.from(await p.evaluate(() => { const k = document.createElement('canvas'); k.width = 600; k.height = 400; const g = k.getContext('2d'); g.fillStyle = '#36c'; g.fillRect(0, 0, 600, 400); return k.toDataURL('image/png').split(',')[1]; }), 'base64');
  await p.setInputFiles('.modal input[type=file]:not([capture])', [{ name: 'a.png', mimeType: 'image/png', buffer: png }, { name: 'b.png', mimeType: 'image/png', buffer: png }]);
  await p.waitForFunction(() => document.querySelectorAll('.modal .thumb').length === 2);
  await scan('add a phone with photos', '#modal');
  await p.click('.modal button[aria-label="Crop or turn photo 1"]'); await p.waitForSelector('.modal .pedit .pcanvas');
  await scan('photo crop tool', '#modal');
  await p.keyboard.press('Escape');
  await p.click('#visitLink'); await p.click('.modal button:text-is("Edit store details")'); await scan('store details editor', '#modal');
  await p.keyboard.press('Escape');
  // the Taglish interface (words are longer: check nothing breaks the contrast or labels)
  await p.click('#langBtn'); await p.waitForFunction(() => document.documentElement.lang === 'tl'); await p.waitForSelector('.r:not(.empty)'); await p.waitForTimeout(2500);
  await scan('home (Taglish)');
  await p.locator('.r:not(.empty)').first().click(); await p.waitForSelector('.modal h2'); await scan('phone detail (Taglish)', '#modal');
  await p.keyboard.press('Escape');
  await p.click('#langBtn');
  console.log(bad ? `\n${bad} serious accessibility problem(s)` : '\naccessibility scan passed');
  if (bad) process.exitCode = 1;
} catch (e) { console.error(e); process.exitCode = 1; } finally { await b.close(); await server.close(); }
