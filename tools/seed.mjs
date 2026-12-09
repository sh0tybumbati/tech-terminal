// Seed the live Supabase project with the demo marketplace (8 demo sellers, 38 listings, reviews).
// Idempotent: it first removes the previous demo sellers (flagged profiles.is_demo) and everything of theirs.
//
// Needs the project's SECRET key, which bypasses RLS: pass it in the environment for this one run, never
// commit it and never put it in the page. See HANDOFF.md for the one-liner that reads it from the CLI.
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';

const env = Object.fromEntries(
  readFileSync(new URL('../.env', import.meta.url), 'utf8')
    .split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)),
);
const url = process.env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) { console.error('Need VITE_SUPABASE_URL (.env) and SUPABASE_SECRET_KEY (environment).'); process.exit(1); }

const sb = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
const data = JSON.parse(readFileSync(new URL('../src/data/demo_data.json', import.meta.url), 'utf8'));
const must = (r, what) => { if (r.error) { console.error('FAILED:', what, '-', r.error.message); process.exit(1); } return r.data; };
const email = (key) => `${key}@demo.tech-terminal.invalid`;
const iso = (ms) => new Date(ms).toISOString();

// 1. remove the previous demo sellers (cascades to listings, photos, contacts, reviews, ...)
const old = must(await sb.from('profiles').select('id').eq('is_demo', true), 'list old demo profiles');
for (const p of old) {
  must(await sb.from('profiles').delete().eq('id', p.id), 'delete demo profile');
  const del = await sb.auth.admin.deleteUser(p.id);
  if (del.error) console.warn('could not delete auth user', p.id, del.error.message);
}

// 2. create the demo accounts (random unusable password: nobody signs in as them)
const ids = {};
for (const [key, p] of Object.entries(data.profiles)) {
  const r = await sb.auth.admin.createUser({ email: email(key), email_confirm: true, password: randomBytes(24).toString('hex'), user_metadata: { demo: true } });
  if (r.error) { console.error('createUser', key, '-', r.error.message); process.exit(1); }
  ids[key] = r.data.user.id;
  must(await sb.from('profiles').insert({ id: ids[key], name: p.name, city: p.city, bio: p.bio, color: p.color, is_demo: true, created_at: iso(p.joined), agreed_terms_at: iso(Date.now()) }), 'insert profile ' + key);
  must(await sb.from('profile_contacts').insert({ user_id: ids[key], contact: p.contact }), 'insert profile contact');
}

// 3. listings (row: brand, model, year, storage, condition, battery, price, colour, sellerKey, minutesAgo, unlocked, box)
const now = Date.now();
const listings = data.rows.map((r) => ({
  id: randomUUID(), seller_id: ids[r[8]], brand: r[0], model: r[1], year: r[2], storage: r[3], condition: r[4], battery: r[5], price: r[6], color: r[7],
  notes: 'Demo listing – not a real phone.', city: data.profiles[r[8]].city, tested: true, unlocked: !!r[10], has_box: !!r[11], status: 'active', created_at: iso(now - r[9] * 60000),
}));
must(await sb.from('listings').insert(listings), 'insert listings');
must(await sb.from('listing_contacts').insert(listings.map((l) => ({ listing_id: l.id, contact: 'Viber 0900 000 0000 (demo)' }))), 'insert listing contacts');

// 4. reviews: { reviewerKey: { sellerKey: {stars, text, ts} } }
const reviews = [];
for (const [rev, bySeller] of Object.entries(data.reviews)) {
  for (const [sel, r] of Object.entries(bySeller)) {
    if (ids[rev] && ids[sel]) reviews.push({ reviewer_id: ids[rev], seller_id: ids[sel], stars: r.stars, body: r.text || null, created_at: iso(r.ts) });
  }
}
if (reviews.length) must(await sb.from('reviews').insert(reviews), 'insert reviews');

console.log(`seeded: ${Object.keys(ids).length} demo sellers, ${listings.length} listings, ${reviews.length} reviews`);
