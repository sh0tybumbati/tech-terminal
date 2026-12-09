// Seed the live Supabase project with sample stock (42 placeholder phones flagged `sample`, so the store can clear them
// from Manage store → Stock → "Remove all samples"). Idempotent: it first removes the previous sample phones.
//
// Needs the project's SECRET key, which bypasses RLS: pass it in the environment for this one run, never
// commit it and never put it in the page. See HANDOFF.md for the one-liner that reads it from the CLI.
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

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
const iso = (ms) => new Date(ms).toISOString();

// 1. remove the previous sample phones (photos and chats about them cascade)
must(await sb.from('listings').delete().eq('sample', true), 'delete old sample phones');

// 2. insert fresh ones (row: brand, model, year, storage, condition, battery, price, colour, (unused), minutesAgo, unlocked, box)
const now = Date.now();
const listings = data.rows.map((r) => ({
  id: randomUUID(), brand: r[0], model: r[1], year: r[2], storage: r[3], condition: r[4], battery: r[5], price: r[6], color: r[7],
  notes: 'Sample phone – not real stock.', tested: true, unlocked: !!r[10], has_box: !!r[11], status: 'active', sample: true, created_at: iso(now - r[9] * 60000),
}));
must(await sb.from('listings').insert(listings), 'insert sample phones');
console.log(`seeded: ${listings.length} sample phones`);
