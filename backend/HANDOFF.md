# Tech Terminal – backend handoff

The front-end (a Vite + TypeScript app in `../src`) already has the full UI. Today it stores data in
`localStorage` (the GitHub Pages demo) behind the `Backend` interface in `../src/types.ts`. This
folder is what's needed to swap that for a real backend: **Supabase** (Postgres + Auth + Storage + Realtime).

## What's done
The Supabase project exists and is migrated; see the root `HANDOFF.md` §4 for ids, CLI workflow and what is
left for you. The schema lives in `../supabase/migrations/` (tables, constraints, RLS, 15-active-listing limit,
realtime, `listing-photos` bucket) and `../tests/rls.sql` checks it as fake users on the live project.
Remember: the page may only send `name, city, bio, color, agreed_terms_at` on profile writes, and only
`read_at` on message updates; `hidden` and `created_at` are decided by the database.

## Front-end work (the table below is now implemented in `src/backend/supabase.ts`; kept for reference) (next session)
The UI talks to storage through one object, `backend` (`src/backend/index.ts`, implementing `Backend`). Write `src/backend/supabase.ts` with the same methods:

| `backend.…`        | Supabase call |
|--------------------|---------------|
| `save(listing)`    | `from('listings').upsert(row)` (map `box→has_box`, `prevPrice→prev_price`) |
| `remove(listing)`  | `from('listings').delete().eq('id', id)` (photos cascade) |
| `setPhotos/getPhotos` | `storage.from('listing-photos').upload('<uid>/<listing>/<n>.jpg', blob)` + rows in `listing_photos` |
| `saveProfile`      | `from('profiles').upsert(row)` |
| `saveReview`       | `from('reviews').upsert(row)` |
| `report`           | `from('reports').insert(row)` |
| `hide`             | `from('listings').update({hidden:true})` (moderators only) |
| `saveFavs / saveSearches` | `favorites` / `saved_searches` tables |
| `deleteMine`       | delete the profile row – everything cascades |
| live updates       | `channel('listings').on('postgres_changes', …)` |

Also needed: real sign-in/sign-out screens (the Claude identity is replaced by Supabase Auth), an
**in-app chat** UI on top of `threads` / `messages` (and removing the public `contact` field from
listings, since chat replaces it), a report/block UI wired to `blocks`, and email/push notifications for
saved-search matches (today alerts only fire while the page is open).

## Not covered yet
- **Payments / escrow** (GCash, Maya, PayMongo etc.) – needs a business account and legal review.
- **Offers/negotiation** – natural to build on `messages` once chat exists.
- **IMEI / blacklist checks** – needs a third-party lookup service.
- **Terms and privacy text** in the page are starting-point templates, not legal advice.
- Rate limiting beyond the listing cap, image moderation, and abuse monitoring.
