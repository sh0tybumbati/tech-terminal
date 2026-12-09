-- Per-phone extras for the store.
--   public:  listings.warranty (free text such as "7-day store warranty") and a third status, 'reserved' (on hold for a customer)
--   private: listing_private (IMEI / serial, cost price, internal note): admins only, never readable by customers or anon

alter table public.listings add column warranty text check (warranty is null or char_length(warranty) <= 40);
alter table public.listings drop constraint listings_status_check;
alter table public.listings add constraint listings_status_check check (status in ('active', 'reserved', 'sold'));

create table public.listing_private (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  imei text check (imei is null or char_length(imei) <= 40),
  cost integer check (cost is null or cost >= 0),
  note text check (note is null or char_length(note) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.listing_private enable row level security;
revoke all on public.listing_private from anon, authenticated;
grant select, insert, update, delete on public.listing_private to authenticated;
create policy listing_private_admin on public.listing_private for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
