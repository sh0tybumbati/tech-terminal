# Handoff – Tech Terminal

Written for a local Claude Code session (or a person) picking this up. Everything below was built and
verified in a cloud session; the checklist says exactly what was **not** done and why.

## 1. What this is
A used-phone **store**. The stock is one shared list that every admin manages; customers browse it, save phones and
chat with the store. New stock appears on a split-flap departure-board sign hanging in a blurred airport terminal: two
platforms, each cycling through one brand at a time, paging through all of a brand's phones before moving on.

- **Admins** (the `admins` table) add, edit, mark sold and remove phones (with photos), answer every customer's
  chat, and add or remove teammates by email (Manage store → Team). Customers never see which admin posted a phone
  or replied: everything reads "Tech Terminal".
- **Customers** browse without an account; an account (Google, email code or password) plus a name lets them message
  the store about a phone and save phones and searches. They can delete their own data.
- No seller profiles, reviews, reports, bans, blocks or locations: the stock is the store's own (pivoted from a
  peer-to-peer marketplace on 2026-12-10; migration `20261210000000_store.sql`).

It is a **Vite + TypeScript** app on **Supabase**: https://sh0tybumbati.github.io/tech-terminal/. Without Supabase
credentials in the build it falls back to a localStorage demo (a header button flips between the customer and the
admin view, since there is no second person to talk to).

## 2. Repo map
```
index.html, src/styles.css   page shell (incl. the inline-SVG terminal background) and styles
src/icons.ts                  inline SVG icon set (`icon(name)`, `[data-ic]` placeholders in index.html); no emoji icons in the UI
src/main.ts                  wiring: header buttons, keyboard, timers, scroll drift of the background, start-up
src/board.ts                 split-flap tiles, the two platforms, brand chips, cycle timer
src/views/                   detail (+ admin tools), sell (add/edit a phone), profile (account + first-time form), admin (Manage store: Stock, Team), chat (customer<->store), filters, favs, info, auth
src/state.ts                 shared mutable state (state, gate), selectors, `viewer()/fromStore()/isMine()` for chat sides
src/filter.ts                pure search/filter/sort logic (unit tested)
src/catalog.ts, util.ts, modal.ts, chrome.ts, types.ts, demo.ts
src/backend/index.ts         the one line that picks the data layer
src/backend/local.ts         demo data layer on localStorage (keys pg-*), incl. the customer/admin switch
src/backend/supabase.ts      live data layer; mapping.ts = pure row<->UI conversions; session.ts = sign-in calls
tools/seed.mjs               seeds 42 sample phones (`listings.sample = true`) into Supabase (needs the secret key)
src/data/demo_data.json      the sample phones
supabase/migrations/         schema + RLS + storage bucket + the store pivot (applied to the live project)
supabase/config.jsonc        Supabase CLI config; `supabase config push` applies the auth part
tests/logic.test.ts, mapping.test.ts, legal.test.ts   vitest unit tests
tests/smoke.mjs              Playwright test of the demo build (customer + admin flows)
tests/smoke-live.mjs         Playwright test of the live build as an anonymous visitor (read-only)
tests/a11y.mjs, a11y-live.mjs   axe accessibility scans in CI (serious/critical fail the build)
tests/live-store.mjs         end-to-end against the live project: 2 admins + customers (secret key; not in CI)
tests/rls.sql                115 RLS checks as fake users on the live project (rolled back)
.github/workflows/deploy.yml lint + tests + build + browser tests, then deploy to Pages on main
legacy/index.template.html   the old single-file page
backend/HANDOFF.md           backend notes (call-mapping table etc.; written for the peer-to-peer version)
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

## 4. Backend (Supabase)
Project `tech-terminal`, ref `ezrkkjfnoimjvqhbakix`, region ap-southeast-1
(dashboard: https://supabase.com/dashboard/project/ezrkkjfnoimjvqhbakix).

**How access works (all in RLS, tested by `tests/rls.sql`):**
- `listings`, `listing_photos`: everyone (even signed out) reads; only admins write (`is_admin()`). No seller column.
  `listings.sample` flags placeholder phones; Manage store → Stock offers "Remove all samples".
- `admins`: readable by admins only. Add/remove teammates through `admin_set(email, on)` (admins only; the person must
  have signed in once); `admin_team()` lists them. To bootstrap the first admin: `insert into admins values ('<auth user id>');`.
- `profiles` (name, colour) and `profile_contacts`: a customer reads and writes their own; admins read everyone's so
  they can answer. Customers cannot read admin profiles, so they can't tell which admin replied.
- `threads` (one per customer per phone) and `messages`: the customer and every admin. Admin messages carry the admin's
  id (internal record) but display as "Tech Terminal". One admin reading a customer's message marks it read for all.
  Spam limits: 20 messages a minute, 30 new conversations a day. Admins can delete a conversation.
- `listings.warranty` (public text) and status `active | reserved | sold` (reserved = on hold, still on the board, dimmed). `listing_private` (IMEI, cost, internal note) is admin-only; shown in the phone's Manage panel with the margin.
- `admin_log`: who added/edited/sold/held/removed a phone or changed the team (database triggers; admins read it in Manage store → Activity; nobody can write or edit it directly). Service-role maintenance (seed, tests) is not logged.
- The photo bucket takes only JPEG/PNG/WebP up to 2 MB. `index.html` carries a Content-Security-Policy (connect-src must allow `data:` because photos are fetched from data URLs before upload). CI runs `npm audit --audit-level=high`.
- `warranty_slips` (the boarding-pass warranty): one row per sale, a snapshot of phone + buyer. Written only by `issue_warranty_slip()` (admins; also marks the phone sold and logs it). A customer reads their own, admins read all; deleted with the customer's profile. Barcode is Code 39 (`supabase/functions/_shared/code39.ts`, shared by the page and the email).
- `favorites`, `saved_searches`: private. "Delete my profile & data" deletes the profile and everything cascades.
- Storage `listing-photos`: public to view; any admin may upload/replace/delete. Paths are `<listing id>/<uuid>.jpg`.
- Realtime: listings, listing_photos, threads, messages. Profiles are not live (an admin's view loads a new customer's
  profile when their chat arrives).

**Needs you:**
1. **Google login** (DONE, live) – Google Cloud Console OAuth client; redirect `https://ezrkkjfnoimjvqhbakix.supabase.co/auth/v1/callback`;
   enabled in Supabase → Authentication → Providers → Google.
2. **Meta / Facebook login** (PARKED: Meta would not verify the business; hidden unless built with `VITE_ENABLE_FACEBOOK=1`).
3. **Custom SMTP** (e.g. Resend). The built-in sender allows ~2 emails/hour, which also limits email codes and
   confirmation mails. Dashboard → Authentication → SMTP, then raise the rate limit.
4. Free projects pause after about a week idle: `.github/workflows/keepalive.yml` reads the board twice a week to prevent it (or use Pro).
5. **Store details**: the footer, Terms and Privacy are templates (contact is the proof-of-concept address). Add the real
   store name, address, hours, payment and warranty terms, and get the legal text reviewed.

**Warranty pass email (built, waiting on a key):** the Edge Function `supabase/functions/send-slip` (deployed) emails the pass; admin-only. To switch it on:
`supabase secrets set RESEND_API_KEY=re_... EMAIL_FROM="Tech Terminal <passes@yourdomain>" --project-ref ezrkkjfnoimjvqhbakix` (domain verified in Resend). Until then it answers "Email is not set up yet", the pass still exists in the app, and Manage store → Passes has "Email it". Redeploy after editing: `supabase functions deploy send-slip --project-ref ezrkkjfnoimjvqhbakix --use-api --yes`.

**Not built yet:** email/push notifications for new messages (needs SMTP + an Edge Function), stock quantities, order tracking, payments, pagination (the board loads every phone; fine for a few thousand), image
moderation.

**Working with the project (Supabase CLI via mise, `supabase login` done):**
- DB password: `~/.config/tech_terminal/db-password` (outside the repo); export as `SUPABASE_DB_PASSWORD`.
- The CLI targets the *local* stack by default; add `--remote`. Agent runs need `--yes` for hosted writes.
- New migration: add `supabase/migrations/<timestamp>_name.sql` by hand, then `supabase db push --remote --yes`.
  Auth settings: edit `supabase/config.jsonc`, `supabase config diff`, `supabase config push --yes`.
- RLS suite: `supabase db query --remote --yes -f tests/rls.sql` (result is the error text because the script rolls
  back; it prints only counts and failures).
- Secret key (bypasses RLS; for seeding/tests only, never in the page or the repo):
  `supabase projects api-keys --project-ref ezrkkjfnoimjvqhbakix --reveal -o json` (the `secret` entry).
  - Reseed sample phones: `SUPABASE_SECRET_KEY=… node tools/seed.mjs` (idempotent; refreshes "added x min ago").
  - End-to-end test: `SUPABASE_SECRET_KEY=… node tests/live-store.mjs` (after `npm run build`; creates and deletes
    throwaway admins and customers; drives the real UI against the live project).

**Gotchas learned:** profile writes use plain insert/update (clients only hold privileges on a column list, so
`upsert` fails); the listings `created_at` is stamped by the database (send it only to bump); photo rows need the
phone to exist first (save, then photos); Storage `remove()` needs a SELECT policy; Storage forbids direct SQL deletes
(the RLS test checks reachability instead); never `await` Supabase calls inside `onAuthStateChange`; a late async
redraw of the sign-in dialog wiped typed fields (the social buttons now fill in place).

## 5. Not built (deliberately)
Payments (GCash/Maya/PayMongo – needs a business account + legal review), IMEI / blacklist lookup (third-party service), email/push, image moderation. Terms and Privacy pages are **templates, not legal advice** – get them reviewed.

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
- Saved-search alerts only fire while the page is open.
- Auto-cycling pauses while any modal is open or the pointer is over the board (by design).
- Store stock does not expire; sold phones leave the board but stay in Manage store → Stock until removed.
- The terminal background is a hand-built SVG scene (`.terminal` in index.html), not a photo; it drifts slightly on scroll.


## Look: the test chamber
The design language is Portal 2's test chambers crossed with isometric illustration: white panels on an isometric grid, black line-work, orange for the one action to press, deep navy for the machinery. Palette: black `#000000`, white `#FFFFFF`, orange `#FF9505`, navy `#003152`, steel blue `#336699` (tokens `--amber`, `--navy`, `--steel` in `src/styles.css`). Orange is only ever a fill (with black text) or a shape, never text on white (it fails contrast).
- The theme sits in the last block of `src/styles.css` ("TEST CHAMBER THEME") and overrides the older dark-glass rules; controls have a 2 px navy outline and a hard shadow that falls down and to the right and closes when pressed.
- Logo: the original is `design/logo-original.png`; `design/logo-emblem.png` / `logo-lockup.png` are the same with the cream background removed (transparent). The site uses small copies in `public/` (header, footer, store avatar, pass, favicon and app icons are built from the emblem).
- `public/phones.svg` is the line-art phone texture (footer, empty states, photo placeholder). Regenerate with `node --experimental-strip-types tools/make-pattern.mjs` after editing `linePattern()` in `src/iso.ts`.
- The split-flap blocks are one shade darker than the navy panel (`#00263f` on `#003152`; the flipping halves are `#002c4a`); change them in the `.tile` rules.
- `src/iso.ts` draws the illustrations as SVG strings: `isoScene` / `heroScene` (numbered phones beside the page heading), `emptyPhone` ("no photos yet") and `explodedPhone` (the "How we check a phone" page, with callouts from `CHECKS`). To add a phone or change a colour, edit the scene lists there.
- Content to confirm with the store: the "How we check a phone" page says a phone tagged Tested has been through each listed check.

## Removing phones
Remove is a soft delete (`listings.removed_at`). Customers and visitors cannot read removed rows (RLS); admins can, and see them under Manage store → Removed for 30 days. `purge_removed()` deletes them for good (the page then deletes the stored photos); opening the Removed tab purges anything older than 30 days. Customers poll the stock every 60 s and on tab focus because a hidden row sends them no live event.

## Holds, passes, sales, compare
- A reserved phone can carry `hold_until`. The page treats an expired hold as for sale at once; `release_expired_holds()` (anyone may call it) frees the row in the database and is not written to the activity log.
- Manage store → Passes: search by pass number (any spacing or case), buyer, phone or IMEI. A full number shows a valid / expired / not-found card. Each pass has a team-only claim log (`warranty_claims`, append-only, admin stamped by a trigger).
- Manage store → Sales: revenue and margin per week or month from the passes and the saved cost prices (`src/report.ts`).
- Compare (`src/compare.ts`, `src/views/compare.ts`): two phones side by side, the better value marked.

## Store details, visits, quick replies, alerts, Taglish
- `shop_info` is one public row (address, map link, phone, opening hours as `{"mon":["10:00","19:00"]}`, payments, note). It starts empty on the live store: **the owner has to fill it in** (Visit us → Edit store details, as an admin). Times are Philippine time (`src/shop.ts`).
- "Book a visit" on a phone offers the next 8 open days and half-hour times (at least an hour ahead) and sends a "Visit request: …" message into the chat. With no hours saved yet it offers any time and the store confirms.
- Quick replies are shared by the team in `team_settings` (key `quick_replies`). A list saved on one device before this existed is uploaded the first time an admin opens a chat.
- New customer messages can play a sound and show a desktop alert (chosen per device at the top of the admin inbox; `src/notify.ts`). Browsers only allow sound after the page has been used once.
- Taglish: `src/i18n.ts` replaces exact UI text, and text that matches a pattern (numbers, names), on screen and as the page changes. Phone names, notes, chat messages, passes and the legal pages stay as written. The wording is a first draft: **the owner should read it**. A unit test fails if a dictionary key no longer exists in the app.

## Roles and two-step sign-in
- `admins.role` is `owner` or `staff` (new teammates start as staff; whoever was on the team before is an owner). Staff manage stock, answer customers and sell, but cannot remove or restore phones, delete for good, change the team, or read cost prices. Costs live in `listing_costs` (owner-only RLS); the CSV export, margin and the Removed and Team tabs are owner-only in the UI too. `is_owner()` and `is_admin()` are the two checks the policies use.
- Two-step sign-in is optional and per account (Account → Two-step sign-in, authenticator app). Once an account has a verified TOTP factor, `mfa_ok()` makes `is_admin()` / `is_owner()` true only for sessions at level aal2, so a stolen password is not enough. A password-only session of such an account has customer rights, and the page asks for the code (`src/views/mfa.ts`). An unfinished set-up locks nothing. If an owner ever loses their phone: delete their row in `auth.mfa_factors` from the Supabase dashboard SQL editor.
- Demo: the role button toggles customer and owner; Manage store → Team has "Try the staff view".
- `tests/live-roles-mfa.mjs` drives the real API (staff limits, a real TOTP set-up, a password-only session, turning it off). Run it with the secret key like `tests/live-store.mjs`.

## Nightly backup
- `.github/workflows/backup.yml` runs `tools/backup.mjs` every night (03:30 Philippine time) and on demand (Actions → Nightly backup → Run workflow). It exports every `public` table, the sign-in accounts (id, email, dates, provider: no passwords) and the photo files into one archive, **encrypted** with AES-256, and keeps it as the artifact `store-backup` for 30 days. The repository is public, so the encryption and the counts-only log are what keep the data private.
- Secrets (GitHub → Settings → Secrets → Actions): `SUPABASE_SECRET_KEY` and `BACKUP_PASSPHRASE`. The passphrase is also in `~/.config/tech_terminal/backup-passphrase` on the machine that set this up: **copy it to a password manager**. Without it a backup cannot be opened. A failed run emails the repository owner.
- Open one: download the artifact, then `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in backup-DATE.tar.gz.enc -out backup.tar.gz -pass env:BACKUP_PASSPHRASE && tar -xzf backup.tar.gz`. Inside: `tables/*.json` (one file per table), `photos/` (path with `/` as `__`) and `manifest.json` (row counts).
- Restoring is a tool now: see "Restore drill" below. `node tools/restore.mjs <archive> --verify` checks an archive; `--db <postgres url>` loads it into a new, empty project.

## Email alerts (saved searches and price drops)
- A customer turns them on in Account → Email alerts (table `alert_prefs`, private, off by default). They get at most one email a day: new phones that match a saved search, and price drops on phones they saved. Only news that is NEW after they turned it on counts. The matching rule is the board's own `passes()` (shared file `supabase/functions/_shared/alerts.ts`, unit tested in `tests/alerts.test.ts`).
- `.github/workflows/alerts.yml` calls the Edge Function `send-alerts` every 3 hours with the header `x-cron-secret`. The secret `CRON_SECRET` is set in Supabase (function secret) and in GitHub (Actions secret); a copy is in `~/.config/tech_terminal/cron-secret` (keep it in a password manager too). The function refuses any other caller.
- **It sends nothing until email is set up.** Without `RESEND_API_KEY` and `EMAIL_FROM` the function answers `emailReady:false`, sends nothing and marks nothing as seen, so the first emails go out once you set them (same two secrets as the warranty pass email: `supabase secrets set RESEND_API_KEY=re_... EMAIL_FROM="Tech Terminal <alerts@yourdomain>" --remote=ezrkkjfnoimjvqhbakix --yes`). Add `?dry=1` to the URL to see counts without sending.
- A database trigger now keeps `prev_price` and `price_dropped_at` right on every price change, whatever changed it.
- `tests/live-alerts.mjs` runs the whole flow against the real project (dry run; no email is sent). Run it like `tests/live-roles-mfa.mjs`, plus `CRON_SECRET=$(cat ~/.config/tech_terminal/cron-secret)`.

## Photos
- Add/Edit phone: up to 5 photos (was 3). Pictures are shrunk in the browser and stored as WebP (live store: longest side 1280 px, up to about 260 KB; offline demo: 800 px, 90 KB, because its photos live in the browser's small storage). Browsers that cannot make WebP fall back to JPEG. Old JPEG photos keep working.
- Each thumbnail has ◀ ▶ (reorder; the first photo is the cover and is outlined) and ✎ (crop tool: As taken / Square / 4:3 / 3:4, zoom slider, drag to move, ↻ Turn). On phones and tablets a "Take a photo with the camera" button also shows.
- Code: `src/photo.ts` (pure maths, tested in `tests/photo.test.ts`, plus canvas helpers), `src/views/sell.ts`.

## Void a sale, recovery codes, idle sign-out, restore drill
- **Void or return a sale (V37).** On a pass (Manage store → Passes → open it): "Void or return this sale". Reason (mistake, returned, refunded, other), a note, and a tick to put the phone back on sale. Any admin can void a sale made in the last 24 hours; after that only an owner can. The pass stays on record, shows a red VOID stamp (team and buyer), verification says "VOID pass", no claim can be logged on it, and the Sales report leaves it out. A void cannot be undone. Database: `void_warranty_slip()`, columns `voided_*` on `warranty_slips`.
- **Lost phone (V20).** Turning on two-step sign-in now ends with 8 one-time recovery codes (shown once; stored only as hashes). At the code prompt, "Lost your phone? Use a recovery code" plus the password turns two-step off for that account so it can be set up again. Account → Two-step sign-in shows how many codes are left and makes new ones. An owner can also press "Reset two-step" next to a teammate in Manage store → Team (not for themselves). Both are logged in the activity list. The old manual SQL fix is no longer needed. If the **only** owner loses both phone and codes: delete their row in `auth.mfa_factors` in the Supabase SQL editor.
- **Idle sign-out (V19).** A signed-in admin who has not touched the page for 30 minutes is signed out (a bar warns 2 minutes before, with "Stay signed in"). It watches all tabs together and checks again when a sleeping phone wakes up. Customers are not affected. Code: `src/idle.ts`. (Tests shorten the time with `localStorage tt-idle-ms`.)
- **Restore drill (V21).** `tools/drill.sh <archive>` starts a throw-away empty Postgres in Docker, builds the schema from the migrations, runs the whole security suite (238 checks) on that blank database, restores the archive with `tools/restore.mjs`, and checks the result (counts, a visitor can read the board, the owner is an owner, new ids continue after the restored ones). `.github/workflows/restore-drill.yml` runs it with a made-up archive on every change to the migrations, tests or tools, and monthly with the newest real nightly backup. Restoring for real: make a new Supabase project, `supabase db push` to it, then `BACKUP_PASSPHRASE=... node tools/restore.mjs backup.tar.gz.enc --db "postgresql://postgres:PASSWORD@HOST:5432/postgres" --storage-url https://NEWREF.supabase.co` (with `RESTORE_SECRET_KEY` set to the new project's secret key for the photos). It refuses a non-empty database and the live project. After a restore people sign in with an email code, and team members set up two-step sign-in again. Then point `.env` (VITE_SUPABASE_URL and key) at the new project and redeploy.
- The drill proved its worth the first time: it found that `admin_log` needs `OVERRIDING SYSTEM VALUE`.
