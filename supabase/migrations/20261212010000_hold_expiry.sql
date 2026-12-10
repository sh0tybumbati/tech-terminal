-- Holds that expire: a reserved phone can carry hold_until. Once it has passed, the phone counts as for sale again
-- (the page treats it that way straight away) and release_expired_holds() puts the row back on sale for everyone.

alter table public.listings add column hold_until timestamptz;

-- a hold only means something while the phone is reserved
create or replace function public.listings_clear_hold() returns trigger language plpgsql as $$
begin
  if new.status <> 'reserved' then new.hold_until := null; end if;
  return new;
end $$;
create trigger listings_clear_hold before insert or update on public.listings for each row execute function public.listings_clear_hold();

create or replace function public.release_expired_holds() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform set_config('app.auto', '1', true); -- the audit trigger skips this: nobody pressed a button
  update public.listings set status = 'active', hold_until = null
    where status = 'reserved' and hold_until is not null and hold_until < now() and removed_at is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.release_expired_holds() from public;
grant execute on function public.release_expired_holds() to anon, authenticated;

create or replace function public.listings_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare act text; det text; subj text;
begin
  if coalesce(current_setting('app.auto', true), '') = '1' then return null; end if;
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
      if new.status = 'reserved' and new.hold_until is not null then det := 'until ' || to_char(new.hold_until at time zone 'Asia/Manila', 'Mon DD HH24:MI'); end if;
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
