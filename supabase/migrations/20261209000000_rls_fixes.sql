-- RLS fixes found by tests/rls.sql against the first migration.

-- 1. Blocks were never enforced: the listings_read policy looked in `blocks`, but RLS on `blocks`
--    only lets the blocker see their own rows, so a blocked user's subquery always came back empty.
--    A security-definer helper can see the row without exposing the blocks table to anyone.
create or replace function public.is_blocked_by(other uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.blocks b where b.blocker_id = other and b.blocked_id = auth.uid()) $$;

drop policy if exists listings_read on public.listings;
create policy listings_read on public.listings for select to authenticated
  using ((hidden = false and not public.is_blocked_by(seller_id))
         or seller_id = auth.uid() or public.is_mod());

-- A blocked user also cannot open a new thread with, or keep messaging, the person who blocked them.
drop policy if exists threads_insert on public.threads;
create policy threads_insert on public.threads for insert to authenticated
  with check (buyer_id = auth.uid()
              and seller_id = (select l.seller_id from public.listings l where l.id = listing_id)
              and not public.is_blocked_by(seller_id));

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid()
              and exists (select 1 from public.threads t where t.id = thread_id
                          and auth.uid() in (t.buyer_id, t.seller_id)
                          and not public.is_blocked_by(case when auth.uid() = t.buyer_id then t.seller_id else t.buyer_id end)));

-- 2. `hidden` belongs to moderators. The update policy let a seller write the whole row, so they could
--    undo a moderator's takedown. Changes from a signed-in non-moderator are ignored; the dashboard and
--    service role (no auth.uid()) can still change it.
create or replace function public.keep_hidden_for_mods() returns trigger language plpgsql as $$
begin
  if new.hidden is distinct from old.hidden and auth.uid() is not null and not public.is_mod() then
    new.hidden := old.hidden;
  end if;
  return new;
end $$;
drop trigger if exists listings_keep_hidden on public.listings;
create trigger listings_keep_hidden before update on public.listings
  for each row execute function public.keep_hidden_for_mods();

-- 3. The mark-as-read policy let the recipient update any column, including `body`. RLS cannot limit
--    columns, so use column privileges: the only thing anyone can change on a message is read_at.
revoke update on public.messages from anon, authenticated;
grant update (read_at) on public.messages to authenticated;

-- 4. phone_verified (and created_at) were self-settable. Limit what a signed-in user may write to
--    their own profile; phone_verified is set by the service role or an SMS-verification function.
revoke insert, update on public.profiles from anon, authenticated;
grant insert (id, name, city, bio, color, agreed_terms_at) on public.profiles to authenticated;
grant update (name, city, bio, color, agreed_terms_at) on public.profiles to authenticated;
