# Handoff – Tech Terminal

Written for a local Claude Code session (or a person) picking this up. Everything below was built and
verified in a cloud session; the checklist says exactly what was **not** done and why.

## 1. What this is
A peer-to-peer used-phone marketplace. One self-contained HTML file (no build step for the app itself).
New listings appear on a split-flap departure-board sign: two platforms, each cycling through one brand
at a time, paging through all of a brand's posts before moving on.

Two deployments of the same page:

| | Where | Data | Sign-in |
|---|---|---|---|
| **Claude-hosted** | https://claude.ai/artifact/74FsucXWHV31c2cPdfCX77 (public) | Shared Claude `db`, rules in §6 | Claude account |
| **Static demo** | this repo → GitHub Pages | Seeded sample data, `localStorage` only | none |

The page decides at runtime: if `claude.use('db')` works it is the Claude version, otherwise it falls back
to the local demo (`fallback()` in the template). That is why one file serves both.

## 2. Repo map
```
index.html                 built demo page (template + seed). This is what Pages serves.
src/index.template.html    the real source. Edit this, then rebuild.
tools/build_demo.py        template + tools/demo_data.json -> index.html   (python3, stdlib only)
tools/demo_data.json       38 sample listings, 8 sellers, sample reviews
tests/smoke.js             Playwright smoke test (sign-up -> post -> search -> save search)
backend/schema.sql         Supabase/Postgres schema + RLS (tested on Postgres 16)
backend/HANDOFF.md         backend-specific notes (call-mapping table etc.)
```
Workflow: edit `src/index.template.html` → `python3 tools/build_demo.py` → `node tests/smoke.js` → commit both files.
Inside the template, search for the `// ---------- … ----------` banners: catalog, state, backend, the sign,
modal plumbing, listing detail, saved, profile, filters, post/edit, wiring.

## 3. Task A – swap the page origin to this repo (do first, small)
1. **Enable Pages** on this repo: Settings → Pages → Deploy from a branch → `main` / `(root)`.
   (Could not be done from the cloud session – no admin API access.) Expected URL:
   `https://sh0tybumbati.github.io/tech_terminal/`. Check: `curl -sI <url>` returns 200.
2. **Retire the old copy** in `sh0tybumbati/sh0tybumbati.github.io` → folder `tech-terminal/`
   (it contains an older copy of the page plus `backend/`). Nothing else in that repo links to it
   (grepped for `tech-terminal`, `phone-gate`, `tech_terminal`). Either delete the folder, or replace
   `tech-terminal/index.html` with a redirect so existing links keep working:
   ```html
   <!DOCTYPE html><meta charset="utf-8"><title>Moved</title>
   <meta http-equiv="refresh" content="0; url=https://sh0tybumbati.github.io/tech_terminal/">
   <link rel="canonical" href="https://sh0tybumbati.github.io/tech_terminal/">
   <a href="https://sh0tybumbati.github.io/tech_terminal/">Tech Terminal has moved</a>
   ```
   and `git rm -r tech-terminal/backend`.
3. **Gotcha – same origin, shared `localStorage`.** Both paths are on `sh0tybumbati.github.io`, so
   demo data and profiles saved by visitors at the old path are visible at the new one (keys `pg-*`).
   If you ever change the seed format, bump the key names or clear them. A custom domain would reset it.
4. Optional: add a link from the portfolio's project wall; pick a licence (none is set yet, so by default
   nobody may reuse the code).

## 4. Task B – real backend (the big one)
Goal: real accounts, private chat, shared listings across everyone, photo storage, notifications.
Chosen stack: **Supabase** (Postgres + Auth + Storage + Realtime). `backend/schema.sql` is ready and tested;
`backend/HANDOFF.md` has the call-mapping table from the page's `backend` object to Supabase calls.

Needs your accounts (cannot be done by the cloud session):
1. Create the Supabase project; note URL + **anon/publishable** key (never the `service_role` key in the page).
2. Run `schema.sql`, then the commented "Supabase-only extras" block (realtime publication, `listing-photos`
   bucket + policies).
3. Auth: enable Email (magic link/password); Phone only if you add an SMS provider (Twilio etc.).
   Add the Pages URL to the redirect list.
4. `insert into moderators values ('<your auth user id>');`

Code to write:
- Replace the `backend` object and `init()`/`fallback()` data layer with Supabase (keep the same method
  names so the UI keeps working). Map fields: `box→has_box`, `prevPrice→prev_price`, `sellerId→seller_id`,
  `createdAt→created_at`, `np` (photo count) → count of `listing_photos`.
- Sign-in / sign-out UI. Today identity = Claude's `user.id()`; the "Sign up" button just opens the profile form.
- **Chat** UI on `threads`/`messages`; then **remove the public `contact` field** from listings (chat replaces it).
  Reviews are RLS-gated on having a thread with the seller, so chat must exist for reviews to work.
- Block + report UI against `blocks`/`reports`; moderator panel reads `reports`, sets `listings.hidden`.
- Saved-search alerts that work when the page is closed (Supabase Edge Function + email, or push).
- Photos: upload to Storage instead of base64 data URLs (today ≤3 photos, shrunk to ~640px, stored in the db).

Decision to make early: keep the single-file approach (simple, fine on Pages) or move to a small Vite/TS app
once Supabase is in. The file is ~900 lines; moving is reasonable at this point.

## 5. Not built (deliberately)
Payments/escrow (GCash/Maya/PayMongo – needs a business account + legal review), offers/negotiation (build on
chat), IMEI / blacklist lookup (third-party service), email/push, image moderation, rate limiting beyond the
15-active-listings cap. Terms and Privacy pages in the app are **templates, not legal advice** – get them reviewed.

## 6. Claude-hosted version – facts you may need
- Artifact slug `310b3b63-49e2-43b4-8094-44bac3b2be32`, shared publicly. It can only be republished from a
  Claude cloud session (publish tools live there), not from a local checkout. `src/index.template.html` *is*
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
python3 tools/build_demo.py              # rebuild index.html
python3 -m http.server 8000              # open http://localhost:8000
npm i -D playwright && npx playwright install chromium && node tests/smoke.js
```
