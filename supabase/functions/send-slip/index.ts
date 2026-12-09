// Emails a warranty boarding pass to its buyer. Admin-only: the caller's own login is checked, the pass is read with the
// service role. Needs two secrets to actually send (set with `supabase secrets set`):
//   RESEND_API_KEY   an API key from resend.com
//   EMAIL_FROM       e.g. "Tech Terminal <passes@yourdomain.com>" (a domain verified in Resend)
// Without them it answers { sent: false, reason: ... } and nothing breaks: the pass still exists and shows in the app.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { passEmailHtml, passEmailSubject, passEmailText, type PassEmailData } from '../_shared/passEmail.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ sent: false, reason: 'POST only' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const asCaller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const admin = await asCaller.rpc('is_admin');
  if (admin.error || admin.data !== true) return json({ sent: false, reason: 'Admins only.' }, 403);

  let slipId = '';
  try { slipId = String((await req.json()).slipId ?? ''); } catch { /* handled below */ }
  if (!/^[0-9a-f-]{36}$/i.test(slipId)) return json({ sent: false, reason: 'Missing pass.' }, 400);

  const svc = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: s, error } = await svc.from('warranty_slips').select('*').eq('id', slipId).single();
  if (error || !s) return json({ sent: false, reason: 'Pass not found.' }, 404);
  if (!s.customer_email) return json({ sent: false, reason: 'There is no email address for this buyer.' });

  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('EMAIL_FROM');
  if (!key || !from) return json({ sent: false, reason: 'Email is not set up yet: the store needs to add its email provider key.' });

  const data: PassEmailData = {
    code: s.code, name: s.customer_name, brand: s.brand, model: s.model, storage: s.storage ?? undefined, color: s.color ?? undefined, imei: s.imei ?? undefined,
    soldAt: Date.parse(s.sold_at), expiresAt: Date.parse(s.expires_at), days: s.warranty_days, label: s.warranty_label,
    siteUrl: Deno.env.get('SITE_URL') ?? 'https://sh0tybumbati.github.io/tech-terminal/',
  };
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [s.customer_email], subject: passEmailSubject(data), html: passEmailHtml(data), text: passEmailText(data) }),
  });
  if (!r.ok) {
    const why = (await r.text()).slice(0, 300);
    await svc.from('warranty_slips').update({ email_error: why }).eq('id', slipId);
    return json({ sent: false, reason: 'The email provider refused it: ' + why });
  }
  await svc.from('warranty_slips').update({ emailed_at: new Date().toISOString(), email_error: null }).eq('id', slipId);
  return json({ sent: true });
});
