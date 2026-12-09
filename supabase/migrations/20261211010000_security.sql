-- Security hardening:
--   1. photo bucket accepts only small images
--   2. admin_log: who changed what in the stock and the team (admins can read it; nobody can write it directly)
--   3. admin_set: serialised, and can never leave the store with no admin

-- ---------- 1. photo bucket limits ----------
update storage.buckets
   set file_size_limit = 2097152,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'listing-photos';

-- ---------- 2. admin activity log ----------
create table public.admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  admin_id uuid,
  admin_name text not null,
  action text not null,
  subject text,
  detail text
);
create index admin_log_at on public.admin_log (at desc);
alter table public.admin_log enable row level security;
revoke all on public.admin_log from anon, authenticated;
grant select on public.admin_log to authenticated;
create policy admin_log_read on public.admin_log for select to authenticated using (public.is_admin());

create or replace function public.log_admin(act text, subj text, det text default null) returns void
language plpgsql security definer set search_path = public, auth as $$
declare who text;
begin
  if auth.uid() is null then return; end if; -- service-role maintenance is not an admin action
  select coalesce(p.name, u.email, 'admin') into who from auth.users u left join public.profiles p on p.id = u.id where u.id = auth.uid();
  insert into public.admin_log (admin_id, admin_name, action, subject, detail) values (auth.uid(), coalesce(who, 'admin'), act, subj, det);
end $$;
revoke all on function public.log_admin(text, text, text) from public, anon, authenticated;

create or replace function public.listings_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare act text; det text; subj text;
begin
  if tg_op = 'INSERT' then
    perform public.log_admin('added', new.brand || ' ' || new.model, 'PHP ' || new.price);
  elsif tg_op = 'DELETE' then
    perform public.log_admin('removed', old.brand || ' ' || old.model, 'PHP ' || old.price);
  else
    subj := new.brand || ' ' || new.model;
    if old.status <> new.status then
      act := case new.status when 'sold' then 'marked sold' when 'reserved' then 'put on hold' else 'put back on sale' end;
    elsif old.price <> new.price then
      act := 'changed the price'; det := 'PHP ' || old.price || ' to ' || new.price;
    elsif old.created_at <> new.created_at and (old.brand, old.model, old.storage, old.notes, old.warranty) is not distinct from (new.brand, new.model, new.storage, new.notes, new.warranty) then
      act := 'moved to the top';
    else
      act := 'edited';
    end if;
    perform public.log_admin(act, subj, det);
  end if;
  return null;
end $$;
create trigger listings_audit after insert or update or delete on public.listings for each row execute function public.listings_audit();

-- ---------- 3. team changes: logged, serialised, never zero admins ----------
create or replace function public.admin_set(target_email text, make_admin boolean) returns void
language plpgsql security definer set search_path = public, auth as $$
declare u uuid;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  perform pg_advisory_xact_lock(4242); -- two admins removing each other at once must not empty the team
  select id into u from auth.users where lower(email) = lower(trim(target_email));
  if u is null then raise exception 'No account with that email has signed in yet'; end if;
  if make_admin then
    insert into public.admins (user_id) values (u) on conflict do nothing;
    perform public.log_admin('added an admin', lower(trim(target_email)));
  else
    if u = auth.uid() then raise exception 'You cannot remove yourself'; end if;
    delete from public.admins where user_id = u;
    if not exists (select 1 from public.admins) then raise exception 'The store needs at least one admin'; end if;
    perform public.log_admin('removed an admin', lower(trim(target_email)));
  end if;
end $$;
