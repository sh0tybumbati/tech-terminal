-- Email alerts for customers who ask for them: new phones that match a saved search, and price drops on saved phones.
-- A scheduled job (Edge Function send-alerts) sends at most one email a day per person.

-- When the price of a phone goes down, remember when (the alert job only reports drops it has not reported yet).
alter table public.listings add column price_dropped_at timestamptz;
create or replace function public.listings_price_drop() returns trigger language plpgsql as $$
begin
  if new.price < old.price then new.price_dropped_at := now();
  elsif new.price > old.price then new.price_dropped_at := null; end if;
  return new;
end $$;
create trigger listings_price_drop before update on public.listings for each row execute function public.listings_price_drop();

-- One private row per person. Nobody else can read it (profiles are public, so this is not stored there).
create table public.alert_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email_alerts boolean not null default false,
  checked_at timestamptz not null default now(), -- the job has looked at everything up to this moment
  sent_at timestamptz                            -- the last time an email went out
);
alter table public.alert_prefs enable row level security;
revoke all on public.alert_prefs from anon, authenticated;
grant select, insert, update, delete on public.alert_prefs to authenticated;
create policy alert_prefs_own on public.alert_prefs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- People choose only whether they want the emails. The moments the job keeps are not theirs to set
-- (turning alerts on starts from now, so nobody gets a flood about phones that were already there).
create or replace function public.alert_prefs_guard() returns trigger language plpgsql as $$
begin
  if auth.uid() is null then return new; end if; -- the job itself (service role)
  if tg_op = 'INSERT' then
    new.checked_at := now(); new.sent_at := null;
  else
    new.sent_at := old.sent_at;
    new.checked_at := case when new.email_alerts and not old.email_alerts then now() else old.checked_at end;
  end if;
  return new;
end $$;
create trigger alert_prefs_guard before insert or update on public.alert_prefs for each row execute function public.alert_prefs_guard();
