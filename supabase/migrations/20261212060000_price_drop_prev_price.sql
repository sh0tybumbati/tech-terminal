-- The database itself keeps "was" price and drop time in step, so every way of changing a price (the app, the API, a script)
-- gives the same result as the app's own edit form: a lower price remembers the old one; a higher price forgets it.
create or replace function public.listings_price_drop() returns trigger language plpgsql as $$
begin
  if new.price < old.price then
    new.prev_price := old.price; new.price_dropped_at := now();
  elsif new.price > old.price then
    new.prev_price := null; new.price_dropped_at := null;
  end if;
  return new;
end $$;
