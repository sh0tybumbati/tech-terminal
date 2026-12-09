-- Visitors can browse without signing in. Posting, chat, favourites etc. still need an account.

-- 1. Public read for the board's data. Writes stay authenticated-only.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to anon, authenticated using (true);

drop policy if exists listings_read on public.listings;
create policy listings_read on public.listings for select to anon, authenticated
  using ((hidden = false and not public.is_blocked_by(seller_id))
         or seller_id = auth.uid() or public.is_mod());

drop policy if exists photos_read on public.listing_photos;
create policy photos_read on public.listing_photos for select to anon, authenticated using (true);

drop policy if exists reviews_read on public.reviews;
create policy reviews_read on public.reviews for select to anon, authenticated using (true);

-- 2. Contact details must not be scrapeable now that browsing is public. They live in their own
--    tables, readable only by signed-in users (and only for listings they can see). This is a stop-gap
--    until in-app chat replaces public contact details; they are not in the realtime publication.
create table public.listing_contacts (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  contact text not null check (char_length(contact) between 1 and 80)
);
create table public.profile_contacts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  contact text not null check (char_length(contact) between 1 and 80)
);
alter table public.listing_contacts enable row level security;
alter table public.profile_contacts enable row level security;

create policy listing_contacts_read on public.listing_contacts for select to authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id));   -- listings RLS applies here
create policy listing_contacts_write on public.listing_contacts for all to authenticated
  using (exists (select 1 from public.listings l where l.id = listing_id and l.seller_id = auth.uid()))
  with check (exists (select 1 from public.listings l where l.id = listing_id and l.seller_id = auth.uid()));
create policy profile_contacts_own on public.profile_contacts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 3. Demo sellers (created by tools/seed.mjs with the service role). Clients cannot set this:
--    profile insert/update privileges are limited to an explicit column list that excludes it.
alter table public.profiles add column is_demo boolean not null default false;

-- 4. Live updates for the extra things the board shows.
alter publication supabase_realtime add table public.profiles, public.reviews, public.listing_photos;
