// Roles and two-step sign-in against the LIVE Supabase project, through the real API with real sessions (no browser).
// Needs the SECRET key (to create and delete throw-away users); never run in CI.
//
//   SUPABASE_SECRET_KEY=$(supabase projects api-keys --project-ref <ref> --reveal -o json | python3 -c \
//     'import sys,json;print(next(k["api_key"] for k in json.load(sys.stdin) if k["type"]=="secret"))') \
//   node tests/live-roles-mfa.mjs
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';
import assert from 'node:assert';

const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => l.split(/=(.*)/s).slice(0, 2)));
const url = env.VITE_SUPABASE_URL, pub = env.VITE_SUPABASE_PUBLISHABLE_KEY, secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret) { console.error('Need SUPABASE_SECRET_KEY in the environment.'); process.exit(1); }
const opts = { auth: { autoRefreshToken: false, persistSession: false } };
const svc = createClient(url, secret, opts);
const tag = randomBytes(3).toString('hex'), pw = randomBytes(12).toString('hex');
const mk = (who) => ({ who, email: `e2e-${who}-${tag}@e2e.tech-terminal.invalid` });
const OWNER = mk('owner'), STAFF = mk('staff');
const step = (s) => console.log('  ok -', s);
const one = async (q) => { const r = await q; assert(!r.error, r.error?.message); return r.data; };

// RFC 6238 one-time code (SHA-1, 30 s, 6 digits) from a base32 key
function totp(base32, at = Date.now()) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of base32.replace(/=+$/, '').toUpperCase()) bits += A.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac('sha1', key).update(ctr).digest(), o = h[19] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0');
}
const signIn = async (u) => { const c = createClient(url, pub, opts); const r = await c.auth.signInWithPassword({ email: u.email, password: pw }); assert(!r.error, r.error?.message); return c; };

let failed = false, listingId;
try {
  for (const u of [OWNER, STAFF]) {
    const r = await svc.auth.admin.createUser({ email: u.email, password: pw, email_confirm: true }); assert(!r.error, r.error?.message); u.id = r.data.user.id;
    await one(svc.from('profiles').insert({ id: u.id, name: u.who, agreed_terms_at: new Date().toISOString() }));
  }
  await one(svc.from('admins').insert({ user_id: OWNER.id, role: 'owner' }));
  await one(svc.from('admins').insert({ user_id: STAFF.id, role: 'staff' }));

  // ----- staff -----
  const s = await signIn(STAFF);
  const ins = await s.from('listings').insert({ brand: 'Apple', model: 'E2E Roles ' + tag, storage: '128GB', price: 12345, condition: 'B', year: 2023 }).select('id').single();
  assert(!ins.error, 'staff can add a phone: ' + ins.error?.message); listingId = ins.data.id; step('staff can add a phone');
  assert(!(await s.from('listings').update({ price: 12000 }).eq('id', listingId)).error, 'staff can edit'); step('staff can edit it');
  const rm = await s.from('listings').update({ removed_at: new Date().toISOString() }).eq('id', listingId);
  assert(rm.error && /owner/i.test(rm.error.message), 'staff cannot remove: ' + rm.error?.message); step('staff cannot remove it');
  assert.equal((await s.from('listings').delete().eq('id', listingId).select()).data.length, 0, 'staff cannot delete'); step('staff cannot delete it');
  await one(svc.from('listing_costs').insert({ listing_id: listingId, cost: 9000 }));
  assert.equal((await one(s.from('listing_costs').select('cost'))).length, 0, 'staff cannot read costs'); step('staff cannot read the cost price');
  assert((await s.from('listing_costs').insert({ listing_id: listingId, cost: 1 })).error, 'staff cannot write costs'); step('staff cannot write cost prices');
  assert((await s.rpc('admin_set', { target_email: OWNER.email, make_admin: false })).error, 'staff cannot change the team'); step('staff cannot change the team');
  assert((await s.rpc('purge_removed')).error, 'staff cannot purge'); step('staff cannot delete for good');
  assert.equal((await one(s.rpc('admin_team'))).length >= 2, true, 'staff can read the team'); step('staff can see the team');

  // ----- owner, without two-step -----
  const o = await signIn(OWNER);
  assert.ok((await one(o.from('listing_costs').select('cost'))).length >= 1, 'owner reads costs'); step('owner reads the cost price');
  assert(!(await o.from('listings').update({ removed_at: new Date().toISOString() }).eq('id', listingId)).error, 'owner can remove'); step('owner can remove');
  assert(!(await o.from('listings').update({ removed_at: null }).eq('id', listingId)).error, 'owner can restore'); step('owner can restore');
  assert.ok((await one(o.from('admins').select('user_id'))).length >= 2, 'owner sees the team'); step('owner sees the team');

  // ----- owner turns two-step on -----
  const en = await o.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'e2e ' + tag }); assert(!en.error, en.error?.message);
  assert.ok((await one(o.from('admins').select('user_id'))).length >= 2, 'an unfinished set-up does not lock the owner out'); step('an unfinished set-up locks nothing');
  const v = await o.auth.mfa.challengeAndVerify({ factorId: en.data.id, code: totp(en.data.totp.secret) }); assert(!v.error, 'verify: ' + v.error?.message);
  assert.equal((await o.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel, 'aal2');
  assert.ok((await one(o.from('admins').select('user_id'))).length >= 2, 'owner at aal2'); step('the owner turned it on and is at the second level');

  // a fresh password-only session is no longer an admin
  const o2 = await signIn(OWNER);
  assert.equal((await one(o2.from('admins').select('user_id'))).length, 0, 'password-only session sees no team');
  assert.equal((await one(o2.from('listing_costs').select('cost'))).length, 0, 'password-only session sees no costs');
  const w = await o2.from('listings').update({ price: 1 }).eq('id', listingId).select(); assert.equal(w.data?.length ?? 0, 0, 'password-only session cannot write stock');
  assert((await o2.rpc('admin_set', { target_email: STAFF.email, make_admin: false })).error, 'password-only session cannot change the team');
  assert.equal((await one(o2.from('listings').select('id').eq('id', listingId))).length, 1, 'but can still browse the stock'); step('a password-only session has customer rights only');
  const lvl = (await o2.auth.mfa.getAuthenticatorAssuranceLevel()).data; assert.equal(lvl.nextLevel, 'aal2'); assert.equal(lvl.currentLevel, 'aal1'); step('the app can tell a code is still needed');
  const bad = await o2.auth.mfa.challengeAndVerify({ factorId: en.data.id, code: '000000' }); assert(bad.error, 'a wrong code is refused'); step('a wrong code is refused');
  const good = await o2.auth.mfa.challengeAndVerify({ factorId: en.data.id, code: totp(en.data.totp.secret, Date.now() + 30000) }).then((r) => r.error ? o2.auth.mfa.challengeAndVerify({ factorId: en.data.id, code: totp(en.data.totp.secret) }) : r);
  assert(!good.error, 'the right code works: ' + good.error?.message);
  assert.ok((await one(o2.from('admins').select('user_id'))).length >= 2, 'after the code, admin again'); step('the right code gives the admin rights back');

  // staff are unaffected by the owner's two-step
  assert.equal((await one(s.from('listings').select('id').eq('id', listingId))).length, 1); assert(!(await s.from('listings').update({ price: 12001 }).eq('id', listingId)).error); step('staff are unaffected');

  // ----- recovery codes (V20) -----
  const codes = await one(o2.rpc('mfa_make_recovery_codes'));
  assert.equal(codes.length, 8); assert.match(codes[0], /^[A-Z2-9]{5}-[A-Z2-9]{5}$/); step('the owner makes eight recovery codes');
  assert.equal(await one(o2.rpc('mfa_recovery_left')), 8);
  assert.equal((await one(svc.from('mfa_recovery_codes').select('code_hash').eq('user_id', OWNER.id))).length, 8, 'stored');
  assert.notEqual((await one(svc.from('mfa_recovery_codes').select('code_hash').eq('user_id', OWNER.id)))[0].code_hash, codes[0]); step('only hashes are stored');
  const o4 = await signIn(OWNER);
  assert((await o4.rpc('mfa_make_recovery_codes')).error, 'a password-only session cannot make codes'); step('a password-only session cannot make codes');
  assert.equal((await o4.from('mfa_recovery_codes').select('*')).data?.length ?? 0, 0, 'the table is closed');
  assert.equal(await one(o4.rpc('mfa_recover', { p_code: 'AAAAA-BBBBB' })), false); step('a wrong recovery code is refused');
  assert.equal((await one(o4.from('admins').select('user_id'))).length, 0, 'still no admin rights');
  assert.equal(await one(o4.rpc('mfa_recover', { p_code: codes[0].toLowerCase() })), true); step('a right code turns two-step off');
  assert.ok((await one(o4.from('admins').select('user_id'))).length >= 2, 'admin rights are back on the password session'); step('the password session is an admin again');
  assert.equal((await o4.auth.mfa.listFactors()).data.all.length, 0); assert.equal(await one(o4.rpc('mfa_recover', { p_code: codes[1] })), false); step('the other codes are cleared and a used code does not work again');
  assert.ok((await one(svc.from('admin_log').select('action').eq('admin_id', OWNER.id).eq('action', 'used a recovery code'))).length >= 1); step('the recovery is logged');

  // ----- an owner resets a staff member (V20) -----
  const se = await s.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'e2e staff ' + tag }); assert(!se.error, se.error?.message);
  assert(!(await s.auth.mfa.challengeAndVerify({ factorId: se.data.id, code: totp(se.data.totp.secret) })).error);
  const s2 = await signIn(STAFF);
  assert.equal((await one(s2.from('admins').select('user_id'))).length, 0, 'staff with two-step on, password only: no rights');
  const team = await one(o4.rpc('admin_team')); assert.equal(team.find((m) => m.email === STAFF.email).two_step, true); step('the team list shows who has two-step on');
  assert((await s.rpc('admin_reset_mfa', { target_email: OWNER.email })).error, 'staff cannot reset an owner'); step('staff cannot reset anyone');
  assert((await o4.rpc('admin_reset_mfa', { target_email: OWNER.email })).error, 'an owner cannot reset themselves'); step('an owner cannot use the reset on themselves');
  assert(!(await o4.rpc('admin_reset_mfa', { target_email: STAFF.email })).error); step('an owner resets the staff member');
  assert.ok((await one(s2.from('admins').select('user_id'))).length >= 2, 'the staff password session is an admin again'); step('the staff member can sign in with a password again');
  console.log('\nlive roles and two-step test passed');
} catch (e) { failed = true; console.error(e); }
finally {
  if (listingId) await svc.from('listings').delete().eq('id', listingId);
  for (const u of [OWNER, STAFF]) if (u.id) { await svc.from('admins').delete().eq('user_id', u.id); await svc.auth.admin.deleteUser(u.id); }
  console.log('cleanup done; admins left =', (await svc.from('admins').select('user_id', { count: 'exact', head: true })).count);
  process.exitCode = failed ? 1 : 0;
}
