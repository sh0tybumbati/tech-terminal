-- Recently removed: removing a phone hides it instead of deleting it. The team can restore it for 30 days
-- (chats, saved hearts and the private IMEI/cost stay attached); after that it is deleted for good.
--   * listings.removed_at: null = on the board
--   * customers cannot read a removed phone (or its photo rows); admins can
--   * purge_removed(ids): deletes removed phones for good (older than 30 days when no ids given) and returns the photo paths
--     so the page can delete the stored files

alter table public.listings add column removed_at timestamptz;
create index listings_removed on public.listings (removed_at) where removed_at is not null;

drop policy listings_read on public.listings;
create policy listings_read on public.listings for select to anon, authenticated using (removed_at is null or public.is_admin());
drop policy photos_read on public.listing_photos;
create policy photos_read on public.listing_photos for select to anon, authenticated using (exists (select 1 from public.listings l where l.id = listing_id)); -- listings RLS applies here

create or replace function public.listings_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare act text; det text; subj text;
begin
  if tg_op = 'INSERT' then
    perform public.log_admin('added', new.brand || ' ' || new.model, 'PHP ' || new.price);
  elsif tg_op = 'DELETE' then
    perform public.log_admin('deleted for good', old.brand || ' ' || old.model, 'PHP ' || old.price);
  else
    subj := new.brand || ' ' || new.model;
    if old.removed_at is null and new.removed_at is not null then
      act := 'removed'; det := 'PHP ' || new.price;
    elsif old.removed_at is not null and new.removed_at is null then
      act := 'restored'; det := 'PHP ' || new.price;
    elsif old.status <> new.status then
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

create or replace function public.purge_removed(ids uuid[] default null) returns text[]
language plpgsql security definer set search_path = public as $$
declare victims uuid[]; paths text[];
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select coalesce(array_agg(id), '{}') into victims from public.listings
    where removed_at is not null and (case when ids is null then removed_at < now() - interval '30 days' else id = any(ids) end);
  select coalesce(array_agg(path), '{}') into paths from public.listing_photos where listing_id = any(victims);
  delete from public.listings where id = any(victims);
  return paths;
end $$;
revoke all on function public.purge_removed(uuid[]) from public, anon;
grant execute on function public.purge_removed(uuid[]) to authenticated;
