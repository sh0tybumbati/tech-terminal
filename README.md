# Tech Terminal

A peer-to-peer marketplace for used phones. New listings land live on a split-flap
departure-board sign: two platforms, each cycling through one brand at a time.

**Live:** https://sh0tybumbati.github.io/tech-terminal/ – browse without an account; sign in (email code, password, Google or Facebook) to post.

## What's in the app
- Split-flap board with two platforms, brand paging, hold-a-brand chips, and live "new listing" jumps
- Seller profiles, post/edit/relist/mark-sold, up to 3 photos, price-drop badges, 30-day expiry and bump
- Search, filters (price, brand, condition, battery, storage, unlocked, tested, photos), "my area first"
- Favourites, saved searches with in-page alerts, seller reviews and ratings
- Report listing, moderator hide, buyer checklist, safety / terms / privacy pages, delete-my-data

## Develop
```bash
npm install
npm run dev          # http://localhost:5173/tech-terminal/
npm run build        # typecheck (tsc) + bundle (vite)
npm test             # unit tests (vitest)
npm run lint         # oxlint
npm run test:e2e     # build live + demo, then drive both in Chromium (npx playwright install chromium first)
```
Pushes to `main` run lint, tests, build and the browser test in GitHub Actions, then deploy to Pages.

## Layout
- `index.html`, `src/styles.css` – page shell and styles
- `src/main.ts` – wiring; `src/board.ts` – the split-flap board, brand chips and cycle timer
- `src/views/` – listing detail, post/edit, profile, filters, saved items, reports, info pages
- `src/state.ts`, `src/filter.ts`, `src/catalog.ts` – shared state, pure filter logic, phone catalogue
- `src/backend/` – the data layer behind the `Backend` interface in `src/types.ts`: `supabase.ts` (live) or `local.ts` (browser demo, used when the build has no Supabase URL)
- `src/data/demo_data.json` – 38 sample listings, 8 sellers and reviews (seeded into Supabase by `tools/seed.mjs`; also the offline demo's data)
- `supabase/` – Supabase config and migrations (schema, row-level security, storage bucket, RLS fixes)
- `tests/` – unit tests, the browser smoke test, and `rls.sql` (RLS checks run against Supabase)
- `legacy/` – the old single-file page (also what the Claude-hosted copy was published from); unmaintained

## Status / not built yet
Real accounts, private in-app chat, payments/escrow, offers, IMEI/blacklist checks, push/email alerts.
The Terms and Privacy text are starting-point templates, not legal advice.
