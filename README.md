# Tech Terminal

A peer-to-peer marketplace for used phones. New listings land live on a split-flap
departure-board sign: two platforms, each cycling through one brand at a time.

**Live demo:** https://sh0tybumbati.github.io/tech-terminal/ (static – see below)

## What's in the app
- Split-flap board with two platforms, brand paging, hold-a-brand chips, and live "new listing" jumps
- Seller profiles, post/edit/relist/mark-sold, up to 3 photos, price-drop badges, 30-day expiry and bump
- Search, filters (price, brand, condition, battery, storage, unlocked, tested, photos), "my area first"
- Favourites, saved searches with in-page alerts, seller reviews and ratings
- Report listing, moderator hide, buyer checklist, safety / terms / privacy pages, delete-my-data

## Two ways it runs
| | Data | Sign-in |
|---|---|---|
| **This demo (GitHub Pages)** | Seeded sample listings; anything you add stays in *your* browser | None – local only |
| **Claude-hosted page** | Shared database, listings locked to their seller | Claude account |

## Repo layout
- `index.html` – the demo build (the page plus seeded sample data), served by Pages
- `src/index.template.html` – the same page without seed data (`/*DEMO_SEED*/` marks where it goes)
- `supabase/` – Supabase config and migrations (schema, row-level security, storage bucket, RLS fixes)
- `backend/HANDOFF.md` – backend-specific notes; the full handoff is `HANDOFF.md` at the repo root
- `tools/`, `tests/` – demo build script + sample data, a Playwright smoke test, and `tests/rls.sql` (RLS checks run against Supabase)

## Status / not built yet
Real accounts, private in-app chat, payments/escrow, offers, IMEI/blacklist checks, push/email alerts.
The Terms and Privacy text are starting-point templates, not legal advice.
