-- The store's public details (address, hours, payments) and a small team-only settings table
-- (shared quick replies). One row of shop_info; anyone can read it, only admins can change it.

create table public.shop_info (
  id boolean primary key default true check (id),
  address text not null default '' check (char_length(address) <= 300),
  map_url text not null default '' check (map_url = '' or (map_url ~ '^https://' and char_length(map_url) <= 500)),
  phone text not null default '' check (char_length(phone) <= 60),
  -- {"mon": ["10:00","19:00"], ...}; a day that is missing is closed. Times are Philippine time.
  hours jsonb not null default '{}'::jsonb check (jsonb_typeof(hours) = 'object' and pg_column_size(hours) < 1000),
  payments text[] not null default '{}' check (cardinality(payments) <= 12),
  note text not null default '' check (char_length(note) <= 600),
  updated_at timestamptz not null default now()
);
insert into public.shop_info (id) values (true);
alter table public.shop_info enable row level security;
revoke all on public.shop_info from anon, authenticated;
grant select on public.shop_info to anon, authenticated;
grant update on public.shop_info to authenticated;
create policy shop_info_read on public.shop_info for select to anon, authenticated using (true);
create policy shop_info_update on public.shop_info for update to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.shop_info_touch() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  new.id := true;
  perform public.log_admin('changed the store details', 'Store information', null);
  return new;
end $$;
create trigger shop_info_touch before update on public.shop_info for each row execute function public.shop_info_touch();

-- Team-only settings, one jsonb value per key (the team's quick replies live here).
create table public.team_settings (
  key text primary key check (key in ('quick_replies')),
  value jsonb not null check (pg_column_size(value) < 20000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table public.team_settings enable row level security;
revoke all on public.team_settings from anon, authenticated;
grant select, insert, update on public.team_settings to authenticated;
create policy team_settings_read on public.team_settings for select to authenticated using (public.is_admin());
create policy team_settings_write on public.team_settings for insert to authenticated with check (public.is_admin());
create policy team_settings_update on public.team_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.team_settings_stamp() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger team_settings_stamp before insert or update on public.team_settings for each row execute function public.team_settings_stamp();
