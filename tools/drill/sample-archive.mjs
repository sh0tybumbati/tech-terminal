// Makes a small, fully linked archive FOLDER (fake people and phones) that touches every table, including chats,
// passes, claims, voided sales, photos and generated ids, so the restore drill exercises paths a quiet live store may not have.
//   node tools/drill/sample-archive.mjs <out-folder>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const out = process.argv[2]; if (!out) { console.error('usage: sample-archive.mjs <out-folder>'); process.exit(2); }
mkdirSync(join(out, 'tables'), { recursive: true }); mkdirSync(join(out, 'photos'), { recursive: true });
const id = () => randomUUID(), now = Date.now(), iso = (d) => new Date(now - d * 3600_000).toISOString();
const owner = id(), staff = id(), cora = id(), dan = id();
const users = [[owner, 'owner@drill.test'], [staff, 'staff@drill.test'], [cora, 'cora@drill.test'], [dan, 'dan@drill.test']];
const L = Array.from({ length: 6 }, (_, i) => ({ id: id(), brand: i % 2 ? 'Samsung' : 'Apple', model: 'Drill ' + i, year: 2022, storage: '128 GB', price: 10000 + i * 1000, prev_price: i === 2 ? 12000 : null,
  condition: 'B', battery: 90, color: null, notes: 'Phone with “quotes”, a $tt$ tag and ünïcode — drill', tested: true, unlocked: true, has_box: false, status: i === 5 ? 'sold' : 'active',
  created_at: iso(100 - i), updated_at: iso(1), sample: false, warranty: null, removed_at: i === 4 ? iso(2) : null, hold_until: null, price_dropped_at: i === 2 ? iso(3) : null }));
const photos = L.slice(0, 3).map((l, i) => ({ id: id(), listing_id: l.id, path: `${l.id}/${id()}.webp`, position: 0 }));
for (const p of photos) writeFileSync(join(out, 'photos', p.path.replaceAll('/', '__')), Buffer.from('RIFF....WEBPdrill'));
const th = { id: id(), listing_id: L[0].id, buyer_id: cora, created_at: iso(50) };
const msgs = [1, 2, 3].map((n) => ({ id: 1000 + n, thread_id: th.id, sender_id: n % 2 ? cora : owner, body: 'Message ' + n + ' 😀', created_at: iso(50 - n), read_at: n < 3 ? iso(40) : null }));
const slip = { id: id(), code: 'TT-AB12-CD34', listing_id: L[5].id, customer_id: cora, customer_name: 'Cora', customer_email: 'cora@drill.test', brand: 'Samsung', model: 'Drill 5', storage: '128 GB', color: null, imei: null, price: 15000,
  sold_at: iso(30), warranty_label: '30-day store warranty', warranty_days: 30, expires_at: iso(-700), issued_by: owner, emailed_at: null, email_error: null, created_at: iso(30), voided_at: null, void_reason: null, void_note: null, voided_by: null, voided_by_name: null };
const voided = { ...slip, id: id(), code: 'TT-EE55-FF66', customer_id: null, customer_name: 'Walk In', customer_email: null, listing_id: null, voided_at: iso(10), void_reason: 'returned', void_note: 'came back', voided_by: owner, voided_by_name: 'Owner' };
const tables = {
  auth_users: users.map(([i, e]) => ({ id: i, email: e, created_at: iso(500), last_sign_in_at: iso(2), providers: ['email'], email_confirmed_at: iso(500) })),
  listings: L, listing_photos: photos,
  listing_private: [{ listing_id: L[0].id, imei: '490154203237518', note: 'drill', updated_at: iso(5) }],
  listing_costs: [{ listing_id: L[0].id, cost: 8000, updated_at: iso(5) }],
  profiles: [[owner, 'Owner'], [staff, 'Staff'], [cora, 'Cora'], [dan, 'Dan']].map(([i, n]) => ({ id: i, name: n, color: null, phone_verified: false, agreed_terms_at: iso(400), created_at: iso(400) })),
  profile_contacts: [{ user_id: cora, contact: 'Viber 0917 000 0000' }],
  alert_prefs: [{ user_id: cora, email_alerts: true, checked_at: iso(20), sent_at: null }],
  threads: [th], messages: msgs,
  favorites: [{ user_id: cora, listing_id: L[1].id }, { user_id: dan, listing_id: L[2].id }],
  saved_searches: [{ id: id(), user_id: cora, name: 'iPhones', query: { q: 'iphone', f: { max: '20000' } }, created_at: iso(60) }],
  warranty_slips: [slip, voided], warranty_claims: [{ id: id(), slip_id: slip.id, note: 'Screen replaced', admin_id: owner, admin_name: 'Owner', created_at: iso(5) }],
  admins: [{ user_id: owner, role: 'owner' }, { user_id: staff, role: 'staff' }],
  admin_log: [1, 2, 3].map((n) => ({ id: 500 + n, at: iso(100 - n), admin_id: owner, admin_name: 'Owner', action: 'added a phone', subject: 'Drill ' + n, detail: null })),
  shop_info: [{ id: true, address: '1 Drill Street', map_url: '', phone: '0917 111 2222', hours: {}, payments: [], note: '' }],
  team_settings: [{ key: 'quick_replies', value: [['Hi', 'Hello!']] }],
};
for (const [k, v] of Object.entries(tables)) writeFileSync(join(out, 'tables', k + '.json'), JSON.stringify(v));
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ made: new Date().toISOString(), counts: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])), photos: { copied: photos.length, skipped: 0, bytes: 0 } }));
console.log('sample archive written to', out);
