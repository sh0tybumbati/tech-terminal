// Accessibility scan of the live build as a signed-out visitor: the page with the welcome note, and the sign-in dialog.
import { chromium } from 'playwright';
import { preview } from 'vite';
import AxeBuilder from '@axe-core/playwright';

const server = await preview({ preview: { port: 4176, strictPort: true, open: false } });
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
let bad = 0;
async function scan(name, include) {
  await p.waitForTimeout(450);
  let q = new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']);
  if (include) q = q.include(include);
  const r = await q.analyze();
  const hard = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  for (const v of hard) { bad++; console.log(`✗ ${name}: [${v.impact}] ${v.id}: ${v.help}\n    ${v.nodes.slice(0, 3).map((n) => n.target.join(' ') + (n.any[0]?.data?.contrastRatio ? ` (${n.any[0].data.fgColor} on ${n.any[0].data.bgColor} = ${n.any[0].data.contrastRatio})` : '')).join('\n    ')}`); }
  if (!hard.length) console.log('✓ ' + name);
}
try {
  await p.goto(server.resolvedUrls.local[0]); await p.waitForSelector('.r:not(.empty)'); await p.waitForTimeout(2000);
  if (await p.isHidden('#welcome')) { console.log('✗ the welcome note should show for a first-time visitor'); bad++; }
  await scan('home with the welcome note');
  await p.click('#welcome >> text=Sign in or sign up'); await scan('sign-in dialog', '#modal');
  await p.click('.modal >> text=Password'); await scan('sign-in: password', '#modal');
  await p.keyboard.press('Escape');
  await p.click('#welcome >> text=Not now');
  if (await p.isVisible('#welcome')) { console.log('✗ "Not now" should hide the note'); bad++; }
  await p.reload(); await p.waitForSelector('.r:not(.empty)'); await p.waitForTimeout(1500);
  if (await p.isVisible('#welcome')) { console.log('✗ the note should stay dismissed'); bad++; }
  await p.context().setOffline(true);
  await p.waitForFunction(() => !document.getElementById('offline').hidden, null, { timeout: 5000 }).catch(() => { console.log('✗ offline bar did not appear'); bad++; });
  await p.context().setOffline(false);
  console.log(bad ? `\n${bad} problem(s)` : '\nlive accessibility scan passed');
  if (bad) process.exitCode = 1;
} catch (e) { console.error(e); process.exitCode = 1; } finally { await b.close(); await server.close(); }
