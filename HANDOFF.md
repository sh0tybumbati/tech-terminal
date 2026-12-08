# Handoff – Tech Terminal

Written for a local Claude Code session (or a person) picking this up. Everything below was built and
verified in a cloud session; the checklist says exactly what was **not** done and why.

## 1. What this is
A peer-to-peer used-phone marketplace. New listings appear on a split-flap departure-board sign: two
platforms, each cycling through one brand at a time, paging through all of a brand's posts before moving on.

It is now a **Vite + TypeScript** app (it started as one HTML file). Today it runs as the static demo:
https://sh0tybumbati.github.io/tech-terminal/ with seeded sample data and `localStorage` only, no sign-in.
The next step is a Supabase data layer behind the same `Backend` interface (§4).

The old Claude-hosted page (https://claude.ai/artifact/74FsucXWHV31c2cPdfCX77, shared `db`, rules in §6) was
published from the single-file version, now kept in `legacy/`. It is not maintained and can only be
republished from a Claude cloud session.

## 2. Repo map
```
index.html, src/styles.css   page shell and styles
src/main.ts                  wiring: header buttons, keyboard, timers, start-up
src/board.ts                 split-flap tiles, the two platforms, brand chips, cycle timer
src/views/                   detail, sell (post/edit), profile (+review, profile form), filters, favs, report/admin, info
src/state.ts                 shared mutable state (state, gate), selectors, hooks the data layer calls to refresh the UI
src/filter.ts                pure search/filter logic (unit tested)
src/catalog.ts, util.ts, modal.ts, chrome.ts, types.ts
src/backend/index.ts         the one line that picks the data layer
src/backend/local.ts         demo data layer on localStorage (keys pg-*)  ← Supabase twin goes beside it
src/data/demo_data.json      38 sample listings, 8 sellers, sample reviews
supabase/migrations/         schema + RLS + storage bucket + RLS fixes (applied to the live project)
supabase/config.jsonc        Supabase CLI config; `supabase config push` applies the auth part
tests/logic.test.ts          vitest unit tests (filters, expiry, ratings, seed, formatting)
tests/smoke.mjs              Playwright smoke test of the built site
tests/rls.sql                38 RLS checks as fake users on the live project (rolled back)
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

## 4. Task B – real backend
Goal: real accounts, private chat, shared listings across everyone, photo storage, notifications.
Stack: **Supabase**. Project `tech-terminal`, ref `ezrkkjfnoimjvqhbakix`, region ap-southeast-1
(dashboard: https://supabase.com/dashboard/project/ezrkkjfnoimjvqhbakix). `backend/HANDOFF.md` has the
call-mapping table from the page's `backend` object to Supabase calls.

**Done:** project created; schema, realtime publication and the `listing-photos` bucket applied as
migrations; RLS tested on the live project (`tests/rls.sql`) and four holes fixed (blocks, moderator-only
`hidden`, message edits, self-set `phone_verified`) plus client-chosen `created_at`; Auth configured
(site URL + redirects for Pages and localhost, email confirmations on, 8-char passwords).

**Still needs you / later:**
1. Add the **anon/publishable** key to the page (`supabase projects api-keys`). Never the `service_role` key.
2. After your first sign-up: `insert into moderators values ('<your auth user id>');`
3. Custom SMTP before real users (the built-in sender is heavily rate limited). Phone sign-in only with
   an SMS provider.
4. Free projects pause after about a week idle; use Pro or a keep-alive for a live marketplace.

**Working with the project (Supabase CLI via mise, logged in with `supabase login`):**
- DB password is in `~/.config/tech_terminal/db-password` (outside the repo); export it as `SUPABASE_DB_PASSWORD`.
- The CLI targets the *local* stack by default; add `--remote`. Agent runs need `--yes` for hosted writes.
- New migration: add `supabase/migrations/<timestamp>_name.sql` by hand (`supabase migration new` hung once),
  then `supabase db push --remote --yes`.
- Auth settings: edit `supabase/config.jsonc`, `supabase config diff`, then `supabase config push --yes`.
  Keep the file's values equal to the remote for anything you don't mean to change (the template defaults differ).
- RLS test: `supabase db query --remote --yes -f tests/rls.sql` (needs ~40 s; output is the error text because
  the script rolls back; the API truncates long messages, so it prints only counts and failures).
- Demo listings are *not* in Supabase yet; seed them as part of the front-end swap (needs auth users, since
  `listings.seller_id` → `profiles` → `auth.users`).

Code to write (not started):
- Add `src/backend/supabase.ts` implementing `Backend` (`src/types.ts`) and load data into `state` the way
  `startLocal()` does in `src/backend/local.ts`; switch `src/backend/index.ts`; add Realtime subscriptions.
  The UI only talks to the `backend` object, so it should not need changes. Map fields: `box→has_box`, `prevPrice→prev_price`, `sellerId→seller_id`,
  `createdAt→created_at`, `np` (photo count) → count of `listing_photos`.
- Sign-in / sign-out UI. Today identity is a random local id and the "Sign up" button just opens the profile form.
- **Chat** UI on `threads`/`messages`; then **remove the public `contact` field** from listings (chat replaces it).
  Reviews are RLS-gated on having a thread with the seller, so chat must exist for reviews to work.
- Block + report UI against `blocks`/`reports`; moderator panel reads `reports`, sets `listings.hidden`.
- Saved-search alerts that work when the page is closed (Supabase Edge Function + email, or push).
- Photos: upload to Storage instead of base64 data URLs (today ≤3 photos, shrunk to ~640px, stored in the db).

Decision made: moved to Vite + TypeScript before the Supabase work (done).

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
