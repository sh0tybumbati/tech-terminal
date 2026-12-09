-- Pivot from a peer-to-peer marketplace to a single store.
--   * Admins (staff) manage one shared stock of phones; there are no per-seller listings any more.
--   * Customers sign in, browse, save phones and chat with the store. Chats are customer <-> store:
--     any admin can read and answer any chat, and customers never learn which admin replied.
--   * No reports, bans, blocks or seller reviews: the stock is the store's own.

-- ---------- 1. drop the peer-to-peer machinery ----------
drop function if exists public.mod_hide_listing(uuid, text), public.mod_unhide_listing(uuid), public.mod_dismiss_reports(uuid),
  public.mod_set_suspended(uuid, boolean, text), public.mod_log(text, text, text) cascade;
drop table if exists public.mod_actions, public.suspensions, public.reports, public.reviews, public.blocks, public.listing_contacts cascade;
drop trigger if exists listings_suspended on public.listings;
drop trigger if exists threads_suspended on public.threads;
drop trigger if exists messages_suspended on public.messages;
drop trigger if exists listings_keep_hidden on public.listings;
drop trigger if exists listings_limit on public.listings;
drop function if exists public.block_suspended(), public.is_suspended(uuid), public.keep_hidden_for_mods(), public.limit_active_listings(), public.is_blocked_by(uuid) cascade;

-- every policy that mentions seller columns, blocks or moderators is replaced below
drop policy if exists listings_read on public.listings;
drop policy if exists listings_insert on public.listings;
drop policy if exists listings_update on public.listings;
drop policy if exists listings_delete on public.listings;
drop policy if exists photos_read on public.listing_photos;
drop policy if exists photos_write on public.listing_photos;
drop policy if exists threads_read on public.threads;
drop policy if exists threads_insert on public.threads;
drop policy if exists messages_read on public.messages;
drop policy if exists messages_insert on public.messages;
drop policy if exists messages_mark_read on public.messages;
drop policy if exists profiles_read on public.profiles;
drop policy if exists profile_contacts_own on public.profile_contacts;
drop policy if exists moderators_self on public.moderators;
drop policy if exists "own folder upload" on storage.objects;
drop policy if exists "own folder update" on storage.objects;
drop policy if exists "own folder delete" on storage.objects;
drop policy if exists "own folder read" on storage.objects;

-- ---------- 2. admins ----------
alter table public.moderators rename to admins;
drop function if exists public.is_mod();
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.admins a where a.user_id = auth.uid()) $$;

-- ---------- 3. stock ----------
-- Sample stock (the seeded demo phones) is flagged so the store can clear it out in one go.
alter table public.listings add column sample boolean not null default false;
update public.listings l set sample = true from public.profiles p where p.id = l.seller_id and p.is_demo;
alter table public.listings drop column seller_id cascade, drop column hidden, drop column hidden_reason, drop column city;
drop index if exists listings_seller;
delete from public.profiles where is_demo;           -- the made-up sellers (after the column above, so their listings are kept)

-- ---------- 4. customers ----------
alter table public.profiles drop column if exists city, drop column if exists bio, drop column if exists is_demo;
revoke insert, update on public.profiles from anon, authenticated;
grant insert (id, name, color, agreed_terms_at) on public.profiles to authenticated;
grant update (name, color, agreed_terms_at) on public.profiles to authenticated;

-- ---------- 5. chat: customer <-> store ----------
alter table public.threads drop column seller_id cascade;
alter table public.threads drop constraint if exists threads_check;

-- ---------- 6. policies ----------
-- admins: see the team (and only the team)
create policy admins_read on public.admins for select to authenticated using (public.is_admin());

-- profiles: you see your own; staff see every customer's (to answer them)
create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
-- a customer's preferred contact: theirs, and readable by staff
create policy profile_contacts_own   on public.profile_contacts for all    to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy profile_contacts_staff on public.profile_contacts for select to authenticated using (public.is_admin());

-- stock: everyone may browse; only admins change it
create policy listings_read   on public.listings for select to anon, authenticated using (true);
create policy listings_insert on public.listings for insert to authenticated with check (public.is_admin());
create policy listings_update on public.listings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy listings_delete on public.listings for delete to authenticated using (public.is_admin());
create policy photos_read  on public.listing_photos for select to anon, authenticated using (true);
create policy photos_write on public.listing_photos for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- threads: the customer who opened it, and every admin
create policy threads_read   on public.threads for select to authenticated using (buyer_id = auth.uid() or public.is_admin());
create policy threads_insert on public.threads for insert to authenticated
  with check (buyer_id = auth.uid() and not public.is_admin() and exists (select 1 from public.listings l where l.id = listing_id));
create policy threads_delete on public.threads for delete to authenticated using (public.is_admin());

-- messages: customer and staff on that thread. Staff messages carry the admin's id, which a customer cannot
-- look up (profiles and admins are not readable by customers), so replies read as "the store".
create policy messages_read on public.messages for select to authenticated
  using (exists (select 1 from public.threads t where t.id = thread_id and (t.buyer_id = auth.uid() or public.is_admin())));
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and exists (select 1 from public.threads t where t.id = thread_id and (t.buyer_id = auth.uid() or public.is_admin())));
create policy messages_mark_read on public.messages for update to authenticated
  using (sender_id <> auth.uid() and exists (select 1 from public.threads t where t.id = thread_id and (t.buyer_id = auth.uid() or public.is_admin())));

-- photos: public to view; any admin may add or remove any photo
create policy "admin upload" on storage.objects for insert to authenticated with check (bucket_id = 'listing-photos' and public.is_admin());
create policy "admin update" on storage.objects for update to authenticated using (bucket_id = 'listing-photos' and public.is_admin());
create policy "admin delete" on storage.objects for delete to authenticated using (bucket_id = 'listing-photos' and public.is_admin());
create policy "admin read"   on storage.objects for select to authenticated using (bucket_id = 'listing-photos' and public.is_admin());

-- ---------- 7. managing the team ----------
-- Admins add or remove teammates by their sign-in email. The lookup needs auth.users, hence security definer.
create or replace function public.admin_set(target_email text, make_admin boolean) returns void
language plpgsql security definer set search_path = public, auth as $$
declare u uuid;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select id into u from auth.users where lower(email) = lower(trim(target_email));
  if u is null then raise exception 'No account with that email has signed in yet'; end if;
  if make_admin then
    insert into public.admins (user_id) values (u) on conflict do nothing;
  else
    if u = auth.uid() then raise exception 'You cannot remove yourself'; end if;
    delete from public.admins where user_id = u;
  end if;
end $$;
revoke all on function public.admin_set(text, boolean) from public, anon;
grant execute on function public.admin_set(text, boolean) to authenticated;

-- The team list for the admin panel: name or email of each admin.
create or replace function public.admin_team() returns table (user_id uuid, email text, name text)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query select a.user_id, u.email::text, p.name from public.admins a join auth.users u on u.id = a.user_id left join public.profiles p on p.id = a.user_id order by u.email;
end $$;
revoke all on function public.admin_team() from public, anon;
grant execute on function public.admin_team() to authenticated;

-- ---------- 8. realtime ----------
-- listings, listing_photos, threads and messages are already published; profiles are no longer public.
alter publication supabase_realtime drop table public.profiles;
