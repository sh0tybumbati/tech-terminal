# Handoff – Tech Terminal

Written for a local Claude Code session (or a person) picking this up. Everything below was built and
verified in a cloud session; the checklist says exactly what was **not** done and why.

## 1. What this is
A peer-to-peer used-phone marketplace. New listings appear on a split-flap departure-board sign: two
platforms, each cycling through one brand at a time, paging through all of a brand's posts before moving on.

It is a **Vite + TypeScript** app (it started as one HTML file) running on **Supabase**:
https://sh0tybumbati.github.io/tech-terminal/ – public browsing, accounts to post, seeded demo listings.
Without Supabase credentials in the build it falls back to a localStorage demo (the original behaviour).

The old Claude-hosted page (https://claude.ai/artifact/74FsucXWHV31c2cPdfCX77, shared `db`, rules in §6) was
published from the single-file version, now kept in `legacy/`. It is not maintained and can only be
republished from a Claude cloud session.

## 2. Repo map
```
index.html, src/styles.css   page shell and styles
src/icons.ts                  inline SVG icon set (`icon(name)`, `[data-ic]` placeholders in index.html); no emoji icons in the UI
src/main.ts                  wiring: header buttons, keyboard, timers, start-up
src/board.ts                 split-flap tiles, the two platforms, brand chips, cycle timer
src/views/                   detail, sell (post/edit), profile (+review, profile form), filters, favs, report/admin, info
src/state.ts                 shared mutable state (state, gate), selectors, hooks the data layer calls to refresh the UI
src/filter.ts                pure search/filter logic (unit tested)
src/catalog.ts, util.ts, modal.ts, chrome.ts, types.ts
src/backend/index.ts         the one line that picks the data layer
src/backend/local.ts         demo data layer on localStorage (keys pg-*)
src/backend/supabase.ts      live data layer; mapping.ts = pure row<->UI conversions; session.ts = sign-in calls
src/views/auth.ts            sign-in dialog (code / password / Google / Facebook)
tools/seed.mjs               seeds the demo sellers + listings into Supabase (needs the secret key)
src/data/demo_data.json      38 sample listings, 8 sellers, sample reviews
supabase/migrations/         schema + RLS + storage bucket + RLS fixes (applied to the live project)
supabase/config.jsonc        Supabase CLI config; `supabase config push` applies the auth part
tests/logic.test.ts          vitest unit tests (filters, expiry, ratings, seed, formatting)
tests/smoke.mjs              Playwright smoke test of the demo build (dist-demo)
tests/smoke-live.mjs         Playwright test of the live build as an anonymous visitor (read-only)
tests/live-signed-in.mjs     signed-in end-to-end against the live project (needs the secret key; not in CI)
tests/live-chat.mjs          two-user chat end-to-end against the live project (secret key; not in CI)
tests/live-moderation.mjs    seller + reporter + moderator end-to-end against the live project (secret key; not in CI)
tests/moderation.test.ts     report grouping and moderation row mapping
tests/mapping.test.ts        unit tests for the row mapping and chat threads
tests/places.test.ts         place matching, distance, radius filter and nearest-first sort
tests/rls.sql                80 RLS checks as fake users on the live project (rolled back)
.github/workflows/deploy.yml lint + tests + build + browser test, then deploy to Pages on main
legacy/index.template.html   the old single-file page
backend/HANDOFF.md           backend notes (call-mapping table etc.)
```
Workflow: `npm run dev` → edit → `npm run typecheck && npm run lint && npm test` → `npm run test:e2e` → push.
Pages is deployed by the GitHub Action (Settings → Pages → Source: GitHub Actions), not from the branch.
Tooling: Vite 8 (Rolldown, Rust bundler), TypeScript 7 (native compiler), oxlint (Rust), vitest.

## 3. Task A – page origin (DONE)
The page is served from this repo at **https://sh0tybumbati.github.io/tech-terminal/** (Pages: `main` / root).
The repo was renamed `tech_terminal` → `tech-terminal` so the path matches the old URL, and the old
`tech-terminal/` folder was removed from `sh0tybumbati.github.io`. Still open: pick a licence (none is
set, so by default nobody may reuse the code) and optionally link it from the portfolio's project wall.
Gotcha: same origin as the portfolio, so `localStorage` keys (`pg-*`) are shared with the old copy;
if you change the seed format, bump the key names.

## 4. Task B – real backend (mostly DONE)
Stack: **Supabase** – project `tech-terminal`, ref `ezrkkjfnoimjvqhbakix`, region ap-southeast-1
(dashboard: https://supabase.com/dashboard/project/ezrkkjfnoimjvqhbakix).

**Done and live** (https://sh0tybumbati.github.io/tech-terminal/ now runs on Supabase):
- Schema, RLS, realtime and the `listing-photos` bucket as migrations; 80 RLS checks (`tests/rls.sql`) pass.
- **Browsing is public** (anon can read listings, profiles, photos, reviews). Posting, saving, reporting and
  contact details need an account. Hidden (moderated) listings are invisible to everyone but moderators.
- **Contact details** live in `listing_contacts` / `profile_contacts`, readable only by signed-in users (owner-only
  for the profile one) and not in the realtime publication. A stop-gap until chat replaces them.
- **Sign-in**: email one-time code, email + password (with email confirmation), password reset, and
  Google / Facebook buttons that appear automatically once the provider is enabled (see below).
- `src/backend/supabase.ts` implements `Backend`; photos upload to Storage; demo data is seeded as 8 locked
  demo sellers (`profiles.is_demo`, shown as "Demo listing", never expire).
- Config: `VITE_SUPABASE_URL` + publishable key are in `.env` (public by design). Leave the URL empty to run the
  localStorage demo (`npm run build:demo`, used by the demo smoke test).

**Needs you:**
1. **Google login** (DONE, enabled and live) – Google Cloud Console → OAuth consent screen (External; email, profile, openid) → Credentials →
   OAuth client ID (Web). Authorized redirect URI: `https://ezrkkjfnoimjvqhbakix.supabase.co/auth/v1/callback`.
   Paste Client ID + Secret in Supabase dashboard → Authentication → Providers → Google → enable.
2. **Meta / Facebook login** (PARKED: Meta would not verify the business, so the app can't go Live. The provider is enabled in Supabase and the code is wired, but the button is hidden; build with `VITE_ENABLE_FACEBOOK=1` to show it, e.g. once the app is Live or for testers only.)
   Original steps: – developers.facebook.com → create an app with Facebook Login → Facebook Login → Settings →
   Valid OAuth Redirect URI: the same callback URL above. Paste App ID + Secret in Authentication → Providers →
   Facebook. To let the public use it, switch the app to Live (needs a privacy-policy URL and a data-deletion
   instruction/URL; the in-app "Delete my profile & data" can back that). Instagram is not a Supabase provider.
   The page shows each button only when its provider is enabled, so nothing to change in code.
3. **Custom SMTP** (e.g. Resend). The built-in sender allows ~2 emails/hour, which also limits email codes and
   confirmation mails. Dashboard → Authentication → SMTP, then raise the rate limit.
4. Moderators: `insert into moderators values ('<auth user id>');` (SQL editor). The project owner's Google account already is one.
5. Free projects pause after about a week idle; use Pro or a keep-alive for a live marketplace.

**Chat (done):** buyers tap "Message seller" on a listing (needs an account and profile); the seller gets the thread in
✉ Messages. Live delivery over realtime, unread badge + tab title, read receipts, per-user drafts, block / unblock,
"Report listing", spam limits (20 messages a minute, 30 new conversations a day, enforced by triggers) and a safety
banner. Sample (`is_demo`) sellers can't be messaged (the RLS policy refuses it). **Reviews now need a real exchange:** only the
buyer who opened the thread, after the seller has written back. Deleting a listing deletes its conversations (FK cascade);
marking it sold keeps them. `src/views/chat.ts` is the UI, `buildThreads` in `backend/mapping.ts` the inbox logic.
The interim contact tables stay as an optional "share my Viber/phone" shown on request; drop them whenever you like.

**Board:** holding ONE brand puts it on both platforms (first six, then the next six; both page on together). A sort
selector beside Filters (posted, year, size, price, model, each both ways; default newest posted) applies to brand paging
and search results and survives pinning and clearing filters (`sortListings` in `src/filter.ts`).

**Location (done, coarse and private):** `src/places.ts` holds ~120 Philippine cities with city-centre coordinates and
aliases (QC, BGC, Alabang, Cubao…); `findPlace()` maps free-text cities (profile, listing meet-up area) to them, so no
schema change was needed and unknown towns simply have no distance. 📍 chip under the board (`views/location.ts`):
pick a city or "Use my location" (browser geolocation is reduced to the nearest listed city ON THE DEVICE; coordinates are
never stored or sent). The chosen area lives in `localStorage` (`pg-near`), falling back to the profile city. Uses: sort
"Nearest first", a "Within N km" filter (Filters dialog), and "≈ N km from <area>" on a listing. Distances are
city-centre to city-centre. To add a place, append a row to `RAW` in `src/places.ts` (tests check names are unique and in
the Philippines). Not built: a map, barangay-level areas.

**Moderation (done):** the ⚑ Moderation button (moderators only; `moderators` table) opens `views/admin.ts`: Reports (one
card per listing with every report and who filed it; Hide… with a reason, Dismiss all, Suspend seller…), Hidden (Unhide),
Suspended (Reinstate), Activity (audit log with the moderator's name). New reports reach moderators live. All actions go
through security-definer functions (`mod_hide_listing`, `mod_unhide_listing`, `mod_dismiss_reports`, `mod_set_suspended`;
each checks `is_mod()` itself) and are written to `mod_actions`. A suspension hides all the seller's listings and blocks
posting, editing, chat and reviews at the database (triggers); it references the auth user, so deleting your data can't
clear it, and the suspended person sees the reason. The seller also sees why a listing was hidden (profile + listing).
To make someone a moderator: `insert into moderators values ('<auth user id>');`. Not built: appeals, per-user report
history, moderator roles beyond all-or-nothing.

**Not built yet:** saved-search emails when the page is closed (Edge Function +
SMTP), push/email notifications for new messages, pagination (the board loads every listing; fine for a few thousand),
a bump cooldown, image moderation, phone verification.

**Working with the project (Supabase CLI via mise, `supabase login` done):**
- DB password: `~/.config/tech_terminal/db-password` (outside the repo); export as `SUPABASE_DB_PASSWORD`.
- The CLI targets the *local* stack by default; add `--remote`. Agent runs need `--yes` for hosted writes.
- New migration: add `supabase/migrations/<timestamp>_name.sql` by hand (`supabase migration new` hung once),
  then `supabase db push --remote --yes`. Auth settings: edit `supabase/config.jsonc`, `supabase config diff`,
  `supabase config push --yes` (keep values equal to the remote for anything you don't mean to change).
- RLS suite: `supabase db query --remote --yes -f tests/rls.sql` (~40 s; result is the error text because the
  script rolls back; the API truncates long messages so it prints only counts and failures).
- Secret key (bypasses RLS; for seeding/tests only, never in the page or the repo):
  `supabase projects api-keys --project-ref ezrkkjfnoimjvqhbakix --reveal -o json` (the `secret` entry).
  - Reseed demo data: `SUPABASE_SECRET_KEY=… node tools/seed.mjs` (idempotent; refreshes "posted x min ago").
  - Signed-in end-to-end test: `SUPABASE_SECRET_KEY=… node tests/live-signed-in.mjs` (after `npm run build`; creates and
    deletes a throwaway user; drives the real UI against the live project).
  - Two-user chat test: `SUPABASE_SECRET_KEY=… node tests/live-chat.mjs` (live delivery, read receipts, review gate, block).
  - Moderation test: `SUPABASE_SECRET_KEY=… node tests/live-moderation.mjs` (report → hide → unhide → suspend → reinstate → log).

**Gotchas learned:** profile writes use plain insert/update (clients only hold privileges on a column list, so
`upsert` fails); the listings `created_at` is stamped by the database (send it only to bump); photo rows need the
listing to exist first (save, then photos); Storage `remove()` needs a SELECT policy; never `await` Supabase calls
inside `onAuthStateChange`.

## 5. Not built (deliberately)
Payments/escrow (GCash/Maya/PayMongo – needs a business account + legal review), offers/negotiation (build on
chat), IMEI / blacklist lookup (third-party service), email/push, image moderation, rate limiting beyond the
15-active-listings cap. Terms and Privacy pages in the app are **templates, not legal advice** – get them reviewed.

## 6. Claude-hosted version – facts you may need
- Artifact slug `310b3b63-49e2-43b4-8094-44bac3b2be32`, shared publicly. It can only be republished from a
  Claude cloud session (publish tools live there), not from a local checkout. `legacy/index.template.html` *is*
  the page that gets published (without the `/*DEMO_SEED*/` block).
- Its `db` rules: `listings` (legacy; demo data) rw interact; `profiles/{self}`, `inventory/{self}`,
  `reviews/{self}` writable only by their owner; `photos` and `reports` writable by any contributor
  (reports also *readable* by contributors – a platform limit); `hidden` writable by admins only.
  New listings go to `inventory/<uid>` as `{items:{id:listing}}` so only the seller can write them.
- 38 demo listings (`id` starts `demo-`) sit in the legacy `listings` collection with no profile docs
  (profiles can only be written by their owner), so demo sellers show a name but no city/bio.
- Gotchas found while building: top-level `const` used before `init()` runs causes a temporal-dead-zone error
  (init is called last in the script); native `append(null)` writes the text "null" – use the `el()` helper
  or filter falsy children.

## 7. Known limits / bugs to be aware of
- Photos are not ownership-protected in the Claude db (anyone with write access could overwrite one).
- Self-review is blocked in the UI only (Claude db can't express it); Postgres schema enforces it.
- Saved-search alerts only fire while the page is open.
- Auto-cycling pauses while any modal is open or the pointer is over the board (by design).
- Listings expire from the board after 30 days (`EXP_MS`); demo listings never expire.
- Only a smoke test exists – no unit tests. Visual checks were done with Playwright screenshots.
- Fonts: Inter from Google Fonts; tiles use `DejaVu Sans Mono`/system monospace (width assumptions in `--tw`).

## 8. Quick start
```bash
npm install
npm run dev                                   # http://localhost:5173/tech-terminal/
npm run typecheck && npm run lint && npm test
npx playwright install chromium && npm run test:e2e
```
