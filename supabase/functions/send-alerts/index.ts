// Sends the email alerts: new phones that match a saved search, and price drops on saved phones, at most one email a day
// per person and only to people who turned alerts on. Meant to be called on a schedule (see .github/workflows/alerts.yml)
// with the header  x-cron-secret: <CRON_SECRET>.  Secrets (set with `supabase secrets set`):
//   CRON_SECRET      a long random string; the scheduler sends it
//   RESEND_API_KEY   an API key from resend.com
//   EMAIL_FROM       e.g. "Tech Terminal <alerts@yourdomain.com>" (a domain verified in Resend)
//   SITE_URL         optional, the public address of the site
// Without the email secrets nothing is sent and nothing is marked as seen, so alerts start flowing once they are set.
// Add ?dry=1 to see what WOULD be sent (counts only) without sending or changing anything.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { alertHtml, alertSubject, alertText, planAlert, type AlertListing, type AlertSearch } from '../_shared/alerts.ts';

const MIN_GAP_MS = 20 * 3600_000; // at most one email about every day
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// compare secrets without leaking their length or content through timing
function sameSecret(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET') ?? '';
  if (!secret || secret.length < 20 || !sameSecret(req.headers.get('x-cron-secret') ?? '', secret)) return json({ error: 'Not allowed.' }, 403);
  const dry = new URL(req.url).searchParams.get('dry') === '1';

  const svc = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('EMAIL_FROM');
  const emailReady = !!key && !!from;
  const siteUrl = Deno.env.get('SITE_URL') ?? 'https://sh0tybumbati.github.io/tech-terminal/';
  const now = Date.now();

  const { data: prefs, error: pe } = await svc.from('alert_prefs').select('user_id,checked_at,sent_at').eq('email_alerts', true).limit(1000);
  if (pe) return json({ error: pe.message }, 500);
  if (!prefs?.length) return json({ people: 0, due: 0, sent: 0, emailReady, dry });

  const { data: rows, error: le } = await svc.from('listings')
    .select('id,brand,model,year,storage,price,prev_price,condition,battery,color,tested,unlocked,status,hold_until,created_at,price_dropped_at,listing_photos(path)')
    .is('removed_at', null).neq('status', 'sold').limit(2000);
  if (le) return json({ error: le.message }, 500);
  const listings: AlertListing[] = (rows ?? []).map((r) => ({
    id: r.id, brand: r.brand, model: r.model, year: r.year ?? 0, storage: r.storage, price: r.price, prevPrice: r.prev_price ?? undefined,
    condition: String(r.condition).trim(), battery: r.battery, color: r.color ?? undefined, tested: r.tested, unlocked: r.unlocked,
    status: r.status === 'reserved' && r.hold_until && Date.parse(r.hold_until) <= now ? 'active' : r.status, // a hold that ran out is for sale again np: (r.listing_photos as unknown[] | null)?.length ?? 0,
    createdAt: Date.parse(r.created_at), droppedAt: r.price_dropped_at ? Date.parse(r.price_dropped_at) : undefined,
  }));

  let due = 0, sent = 0, failed = 0, waiting = 0;
  for (const p of prefs) {
    const [{ data: favs }, { data: searches }] = await Promise.all([
      svc.from('favorites').select('listing_id').eq('user_id', p.user_id),
      svc.from('saved_searches').select('name,query').eq('user_id', p.user_id),
    ]);
    const plan = planAlert({
      now, checkedAt: Date.parse(p.checked_at), sentAt: p.sent_at ? Date.parse(p.sent_at) : undefined, minGapMs: MIN_GAP_MS,
      searches: (searches ?? []).map((s): AlertSearch => ({ name: s.name, q: s.query?.q ?? '', f: s.query?.f ?? {} })),
      favs: new Set((favs ?? []).map((f) => f.listing_id)), listings,
    });
    if (!plan.matches.length && !plan.drops.length) {
      if (!dry) await svc.from('alert_prefs').update({ checked_at: new Date(now).toISOString() }).eq('user_id', p.user_id); // nothing new up to now
      continue;
    }
    due++;
    if (!plan.canSend) { waiting++; continue; } // the news waits for the next email
    if (dry || !emailReady) continue;
    const u = await svc.auth.admin.getUserById(p.user_id);
    const to = u.data.user?.email;
    if (!to) { failed++; continue; }
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: alertSubject(plan), html: alertHtml(plan, siteUrl), text: alertText(plan, siteUrl) }),
    });
    if (!r.ok) { failed++; console.error('email refused', r.status); continue; }
    sent++;
    await svc.from('alert_prefs').update({ checked_at: new Date(now).toISOString(), sent_at: new Date(now).toISOString() }).eq('user_id', p.user_id);
  }
  return json({ people: prefs.length, due, waiting, sent, failed, emailReady, dry, note: emailReady ? undefined : 'Email is not set up yet, so nothing was sent and nothing was marked as seen.' });
});
