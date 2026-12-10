-- Roles and two-step sign-in.
--   * admins.role: 'owner' or 'staff'. Staff manage stock, answer customers and sell, but cannot remove or restore
--     phones, change the team, or see cost prices.
--   * An admin who has turned on an authenticator app (a verified TOTP factor) only counts as an admin on a session that
--     passed that second step (aal2). Admins who have not turned it on are not locked out.

alter table public.admins add column role text not null default 'owner' check (role in ('owner', 'staff'));
alter table public.admins alter column role set default 'staff'; -- everyone who was on the team before this is an owner

-- true when this session may use admin rights: no authenticator set up, or the second step was done
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid()) and public.mfa_ok()
$$;
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid() and a.role = 'owner') and public.mfa_ok()
$$;
revoke all on function public.mfa_ok() from public;
grant execute on function public.mfa_ok(), public.is_owner() to anon, authenticated;

-- cost prices move to a table only owners can read
create table public.listing_costs (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  cost integer not null check (cost >= 0),
  updated_at timestamptz not null default now()
);
insert into public.listing_costs (listing_id, cost) select listing_id, cost from public.listing_private where cost is not null;
alter table public.listing_private drop column cost;
alter table public.listing_costs enable row level security;
revoke all on public.listing_costs from anon, authenticated;
grant select, insert, update, delete on public.listing_costs to authenticated;
create policy listing_costs_owner on public.listing_costs for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- removing and restoring phones, and deleting them for good, are for owners
drop policy listings_delete on public.listings;
create policy listings_delete on public.listings for delete to authenticated using (public.is_owner());
create or replace function public.listings_owner_guard() returns trigger language plpgsql as $$
begin
  if new.removed_at is distinct from old.removed_at and auth.uid() is not null and not public.is_owner() then
    raise exception 'Only the owner can remove or restore phones';
  end if;
  return new;
end $$;
create trigger listings_owner_guard before update on public.listings for each row execute function public.listings_owner_guard();

create or replace function public.purge_removed(ids uuid[] default null) returns text[]
language plpgsql security definer set search_path = public as $$
declare victims uuid[]; paths text[];
begin
  if not public.is_owner() then raise exception 'Only the owner can delete phones for good'; end if;
  select coalesce(array_agg(id), '{}') into victims from public.listings
    where removed_at is not null and (case when ids is null then removed_at < now() - interval '30 days' else id = any(ids) end);
  select coalesce(array_agg(path), '{}') into paths from public.listing_photos where listing_id = any(victims);
  delete from public.listings where id = any(victims);
  return paths;
end $$;

-- the team
drop function public.admin_team();
create function public.admin_team() returns table (user_id uuid, email text, name text, role text)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query select a.user_id, u.email::text, p.name, a.role from public.admins a join auth.users u on u.id = a.user_id left join public.profiles p on p.id = a.user_id order by a.role desc, u.email;
end $$;

drop function public.admin_set(text, boolean);
create function public.admin_set(target_email text, make_admin boolean, make_owner boolean default false) returns void
language plpgsql security definer set search_path = public, auth as $$
declare u uuid; r text := case when make_owner then 'owner' else 'staff' end; em text := lower(trim(target_email));
begin
  if not public.is_owner() then raise exception 'Only the owner can change the team'; end if;
  perform pg_advisory_xact_lock(4242); -- two owners changing the team at once must not empty it
  select id into u from auth.users where lower(email) = em;
  if u is null then raise exception 'No account with that email has signed in yet'; end if;
  if make_admin then
    if u = auth.uid() and r <> 'owner' then raise exception 'You cannot make yourself staff'; end if;
    insert into public.admins (user_id, role) values (u, r) on conflict (user_id) do update set role = excluded.role;
    perform public.log_admin(case r when 'owner' then 'made an owner' else 'made a staff member' end, em);
  else
    if u = auth.uid() then raise exception 'You cannot remove yourself'; end if;
    delete from public.admins where user_id = u;
    perform public.log_admin('removed a team member', em);
  end if;
  if not exists (select 1 from public.admins where role = 'owner') then raise exception 'The store needs at least one owner'; end if;
end $$;
revoke all on function public.admin_set(text, boolean, boolean) from public;
grant execute on function public.admin_set(text, boolean, boolean) to authenticated;
