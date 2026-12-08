-- listings.created_at drives the board's ordering and is also how a listing is "bumped", so clients
-- must not choose it: a seller could set it to the year 2100 and pin their listing first forever.
-- For signed-in clients, any insert or change of created_at becomes now(). The service role and the
-- dashboard (no auth.uid()) can still set it, e.g. to backdate demo data.
create or replace function public.clamp_created_at() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.created_at := now();
    elsif new.created_at is distinct from old.created_at then
      new.created_at := now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists listings_clamp_created on public.listings;
create trigger listings_clamp_created before insert or update on public.listings
  for each row execute function public.clamp_created_at();
