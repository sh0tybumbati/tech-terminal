-- Moderation: reasons, unhide, suspensions, and an audit log. Moderators act through the functions below
-- (they check is_mod() themselves); nothing here can be done by ordinary users.

-- 1. Why a listing was hidden. Like `hidden`, only moderators may change it.
alter table public.listings add column if not exists hidden_reason text check (char_length(hidden_reason) <= 200);
create or replace function public.keep_hidden_for_mods() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_mod() then
    new.hidden := old.hidden;
    new.hidden_reason := old.hidden_reason;
  end if;
  return new;
end $$;

-- 2. Suspensions. They reference the sign-in account (not the profile) so deleting your data cannot clear one.
--    Readable by moderators and by the suspended person; written only by mod_set_suspended().
create table if not exists public.suspensions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text check (char_length(reason) <= 200),
  by_mod uuid,
  created_at timestamptz not null default now()
);
alter table public.suspensions enable row level security;
drop policy if exists suspensions_read on public.suspensions;
create policy suspensions_read on public.suspensions for select to authenticated using (public.is_mod() or user_id = auth.uid());

create or replace function public.is_suspended(u uuid) returns boolean
language sql stable security definer set search_path = public as $$ select exists (select 1 from public.suspensions s where s.user_id = u) $$;

-- A suspended account cannot post, edit listings, start or continue chats, or review.
create or replace function public.block_suspended() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and public.is_suspended(auth.uid()) then
    raise exception 'Your account is suspended';
  end if;
  return new;
end $$;
drop trigger if exists listings_suspended on public.listings;
create trigger listings_suspended before insert or update on public.listings for each row execute function public.block_suspended();
drop trigger if exists threads_suspended on public.threads;
create trigger threads_suspended before insert on public.threads for each row execute function public.block_suspended();
drop trigger if exists messages_suspended on public.messages;
create trigger messages_suspended before insert on public.messages for each row execute function public.block_suspended();
drop trigger if exists reviews_suspended on public.reviews;
create trigger reviews_suspended before insert or update on public.reviews for each row execute function public.block_suspended();

-- 3. Audit log of what moderators did.
create table if not exists public.mod_actions (
  id uuid primary key default gen_random_uuid(),
  mod_id uuid not null,
  action text not null check (action in ('hide', 'unhide', 'dismiss', 'suspend', 'reinstate')),
  subject text not null,
  reason text,
  created_at timestamptz not null default now()
);
alter table public.mod_actions enable row level security;
drop policy if exists mod_actions_read on public.mod_actions;
create policy mod_actions_read on public.mod_actions for select to authenticated using (public.is_mod());

create or replace function public.mod_log(a text, subj text, why text) returns void
language sql security definer set search_path = public as $$
  insert into public.mod_actions (mod_id, action, subject, reason) values (auth.uid(), a, subj, left(nullif(trim(why), ''), 200))
$$;
revoke all on function public.mod_log(text, text, text) from public, anon, authenticated;

-- 4. The moderator actions.
create or replace function public.mod_hide_listing(l uuid, why text) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not public.is_mod() then raise exception 'Moderators only'; end if;
  select li.brand, li.model, li.seller_id into r from public.listings li where li.id = l;
  if not found then raise exception 'Listing not found'; end if;
  update public.listings set hidden = true, hidden_reason = left(coalesce(nullif(trim(why), ''), 'Moderator decision'), 200) where id = l;
  update public.reports set resolved = true where listing_id = l and not resolved;
  perform public.mod_log('hide', r.brand || ' ' || r.model || ' (' || coalesce((select p.name from public.profiles p where p.id = r.seller_id), '?') || ')', why);
end $$;

create or replace function public.mod_unhide_listing(l uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not public.is_mod() then raise exception 'Moderators only'; end if;
  select li.brand, li.model, li.seller_id into r from public.listings li where li.id = l;
  if not found then raise exception 'Listing not found'; end if;
  update public.listings set hidden = false, hidden_reason = null where id = l;
  perform public.mod_log('unhide', r.brand || ' ' || r.model || ' (' || coalesce((select p.name from public.profiles p where p.id = r.seller_id), '?') || ')', null);
end $$;

create or replace function public.mod_dismiss_reports(l uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not public.is_mod() then raise exception 'Moderators only'; end if;
  select li.brand, li.model, li.seller_id into r from public.listings li where li.id = l;
  update public.reports set resolved = true where listing_id = l and not resolved;
  perform public.mod_log('dismiss', coalesce(r.brand || ' ' || r.model, 'a removed listing'), 'reports dismissed');
end $$;

create or replace function public.mod_set_suspended(u uuid, suspend boolean, why text) returns void
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  if not public.is_mod() then raise exception 'Moderators only'; end if;
  if u = auth.uid() then raise exception 'You cannot suspend yourself'; end if;
  if exists (select 1 from public.moderators m where m.user_id = u) then raise exception 'Moderators cannot be suspended'; end if;
  select p.name into nm from public.profiles p where p.id = u;
  if suspend then
    insert into public.suspensions (user_id, reason, by_mod) values (u, left(nullif(trim(why), ''), 200), auth.uid())
      on conflict (user_id) do update set reason = excluded.reason, by_mod = excluded.by_mod;
    update public.listings set hidden = true, hidden_reason = 'Seller suspended' where seller_id = u and not hidden;
    perform public.mod_log('suspend', coalesce(nm, 'a user'), why);
  else
    delete from public.suspensions where user_id = u;
    update public.listings set hidden = false, hidden_reason = null where seller_id = u and hidden and hidden_reason = 'Seller suspended';
    perform public.mod_log('reinstate', coalesce(nm, 'a user'), why);
  end if;
end $$;

revoke all on function public.mod_hide_listing(uuid, text), public.mod_unhide_listing(uuid), public.mod_dismiss_reports(uuid), public.mod_set_suspended(uuid, boolean, text) from public, anon;
grant execute on function public.mod_hide_listing(uuid, text), public.mod_unhide_listing(uuid), public.mod_dismiss_reports(uuid), public.mod_set_suspended(uuid, boolean, text) to authenticated;

-- 5. New reports reach moderators live (RLS means only moderators receive them).
alter publication supabase_realtime add table public.reports;
