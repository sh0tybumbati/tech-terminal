// Email alerts against the LIVE Supabase project, through the real API and the deployed send-alerts function (dry run, so no
// email is ever sent and nothing is marked as seen). Needs the SECRET key and the cron secret; never run in CI.
//
//   SUPABASE_SECRET_KEY=$(supabase projects api-keys --project-ref <ref> --reveal -o json | python3 -c \
//     'import sys,json;print(next(k["api_key"] for k in json.load(sys.stdin) if k["type"]=="secret"))') \
//   CRON_SECRET=$(cat ~/.config/tech_terminal/cron-secret) node tests/live-alerts.mjs
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert';

const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)));
const url = env.VITE_SUPABASE_URL, pub = env.VITE_SUPABASE_PUBLISHABLE_KEY, secret = process.env.SUPABASE_SECRET_KEY, cron = process.env.CRON_SECRET;
if (!url || !secret || !cron) { console.error('Need SUPABASE_SECRET_KEY and CRON_SECRET in the environment.'); process.exit(1); }
const opts = { auth: { autoRefreshToken: false, persistSession: false } };
const svc = createClient(url, secret, opts);
const tag = randomBytes(3).toString('hex'), pw = randomBytes(12).toString('hex');
const step = (s) => console.log('  ok -', s);
const one = async (q) => { const r = await q; assert(!r.error, r.error?.message); return r.data; };
const run = async (extra = '') => { const r = await fetch(`${url}/functions/v1/send-alerts?dry=1${extra}`, { method: 'POST', headers: { 'x-cron-secret': cron } }); assert.equal(r.status, 200, 'job answered ' + r.status); return r.json(); };

let userId; const made = [];
try {
  const email = `e2e-alerts-${tag}@e2e.tech-terminal.invalid`;
  const cu = await svc.auth.admin.createUser({ email, password: pw, email_confirm: true }); assert(!cu.error, cu.error?.message); userId = cu.data.user.id;
  await one(svc.from('profiles').insert({ id: userId, name: 'Alerts ' + tag, agreed_terms_at: new Date().toISOString() }));
  const me = createClient(url, pub, opts); assert(!(await me.auth.signInWithPassword({ email, password: pw })).error);

  const before = await run();
  // the customer turns alerts on, saves a search and saves a phone
  await one(me.from('alert_prefs').upsert({ user_id: userId, email_alerts: true })); step('customer turns email alerts on');
  const mine = await one(me.from('alert_prefs').select('*').eq('user_id', userId)); assert.equal(mine.length, 1);
  assert(Date.now() - Date.parse(mine[0].checked_at) < 60_000, 'starts from now'); step('turning them on starts from now');
  const forged = await me.from('alert_prefs').update({ checked_at: '2020-01-01T00:00:00Z', sent_at: '2020-01-01T00:00:00Z' }).eq('user_id', userId);
  const after = await one(me.from('alert_prefs').select('*').eq('user_id', userId));
  assert(!forged.error || true); assert(Date.now() - Date.parse(after[0].checked_at) < 60_000 && after[0].sent_at === null, 'forged moments ignored'); step('the customer cannot set the job moments');
  await one(me.from('saved_searches').insert({ user_id: userId, name: 'E2E ' + tag, query: { q: 'e2ealert' + tag, f: {} } }));
  const watched = await one(svc.from('listings').insert({ brand: 'Apple', model: 'Watched ' + tag, storage: '64GB', price: 20000, condition: 'B', year: 2022 }).select('id').single());
  made.push(watched.id);
  await one(me.from('favorites').insert({ user_id: userId, listing_id: watched.id }));

  const quiet = await run();
  assert.equal(quiet.people, before.people + 1, 'the job sees the new person'); assert.equal(quiet.due, before.due, 'nothing new yet'); step('nothing new, so nothing is due');

  // a new phone that matches the saved search
  const hit = await one(svc.from('listings').insert({ brand: 'Samsung', model: 'E2EAlert' + tag, storage: '128GB', price: 15000, condition: 'A', year: 2024 }).select('id').single());
  made.push(hit.id);
  const r1 = await run(); assert.equal(r1.due, before.due + 1, 'a matching new phone makes this person due'); step('a new matching phone makes an alert due');
  assert.equal(r1.sent, 0); assert.equal(r1.emailReady, false, 'email is not set up, so nothing is sent'); step('the dry run sends nothing and marks nothing');
  const still = await one(me.from('alert_prefs').select('checked_at,sent_at').eq('user_id', userId));
  assert.equal(still[0].sent_at, null); step('it is still due on the next run');

  // sold phones are not news
  await one(svc.from('listings').update({ status: 'sold' }).eq('id', hit.id));
  const r2 = await run(); assert.equal(r2.due, before.due, 'a sold phone is not news'); step('a sold phone is not news');
  await one(svc.from('listings').update({ status: 'active' }).eq('id', hit.id));

  // a price drop on the saved phone; a drop on an unsaved one is ignored
  await one(svc.from('listings').update({ price: 18000 }).eq('id', watched.id));
  const r3 = await run(); assert(r3.due >= before.due + 1); step('a price drop on a saved phone is news');
  await one(svc.from('listings').delete().eq('id', hit.id)); made.splice(made.indexOf(hit.id), 1);
  const r4 = await run(); assert.equal(r4.due, before.due + 1, 'only the drop is left'); step('removing the new phone leaves only the price drop');
  await one(svc.from('listings').update({ price: 21000 }).eq('id', watched.id));
  const r5 = await run(); assert.equal(r5.due, before.due, 'a price rise cancels the drop'); step('a price rise cancels it');

  // turning off removes the person from the job
  await one(me.from('alert_prefs').update({ email_alerts: false }).eq('user_id', userId));
  const r6 = await run(); assert.equal(r6.people, before.people); step('turning alerts off takes the person out of the job');

  // other people cannot read the preferences
  const anon = createClient(url, pub, opts);
  assert.equal((await anon.from('alert_prefs').select('*')).data?.length ?? 0, 0); step('a visitor cannot read preferences');

  // the job refuses wrong callers
  for (const h of [{}, { 'x-cron-secret': 'wrong' }]) assert.equal((await fetch(`${url}/functions/v1/send-alerts`, { method: 'POST', headers: h })).status, 403);
  step('the job refuses callers without the secret');
  console.log('\nlive alerts test passed');
} catch (e) { console.error(e); process.exitCode = 1; }
finally {
  if (made.length) await svc.from('listings').delete().in('id', made);
  if (userId) { await svc.from('profiles').delete().eq('id', userId); await svc.auth.admin.deleteUser(userId); }
  const left = await svc.from('listings').select('id').like('model', '%' + tag + '%');
  console.log('cleanup done; test phones left =', left.data?.length ?? '?');
}
