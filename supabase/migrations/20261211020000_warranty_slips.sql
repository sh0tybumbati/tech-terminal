-- Warranty boarding passes. One row per sale: a snapshot of the phone and the buyer, so the pass stays correct
-- even if the phone's row is later edited or removed. Created only by issue_warranty_slip() (admins), which also
-- marks the phone sold. A customer reads their own passes; admins read all; nobody writes the table directly.

create table public.warranty_slips (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                       -- printed on the pass and in the barcode, e.g. TT-7K3Q-92MX
  listing_id uuid references public.listings (id) on delete set null,
  customer_id uuid references public.profiles (id) on delete cascade, -- null for a buyer without an account; deleted with the profile
  customer_name text not null check (char_length(customer_name) between 1 and 60),
  customer_email text check (customer_email is null or customer_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  brand text not null, model text not null, storage text, color text,
  imei text,
  price integer,
  sold_at timestamptz not null default now(),
  warranty_label text not null check (char_length(warranty_label) <= 40),
  warranty_days integer not null check (warranty_days between 1 and 3650),
  expires_at timestamptz not null,
  issued_by uuid,
  emailed_at timestamptz,
  email_error text,
  created_at timestamptz not null default now()
);
create index warranty_slips_customer on public.warranty_slips (customer_id);
create index warranty_slips_created on public.warranty_slips (created_at desc);
alter table public.warranty_slips enable row level security;
revoke all on public.warranty_slips from anon, authenticated;
grant select on public.warranty_slips to authenticated;
create policy slips_read on public.warranty_slips for select to authenticated
  using (customer_id = auth.uid() or public.is_admin());

-- Sell a phone and issue its pass in one step. A buyer with an account is picked by id (name and email come from the
-- database); anyone else is given by name and email.
create or replace function public.issue_warranty_slip(
  p_listing uuid, p_customer uuid, p_name text, p_email text, p_days int, p_label text
) returns uuid
language plpgsql security definer set search_path = public, auth as $$
declare l public.listings; priv public.listing_private; nm text; em text; sid uuid; c text; tries int := 0;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select * into l from public.listings where id = p_listing for update;
  if not found then raise exception 'That phone is no longer in the stock'; end if;
  if l.status = 'sold' then raise exception 'That phone is already sold'; end if;
  if p_customer is not null then
    select p.name, u.email::text into nm, em from public.profiles p join auth.users u on u.id = p.id where p.id = p_customer;
    if nm is null then raise exception 'That customer was not found'; end if;
  else
    nm := nullif(trim(p_name), ''); em := nullif(lower(trim(p_email)), '');
    if nm is null then raise exception 'Enter the buyer''s name'; end if;
  end if;
  select * into priv from public.listing_private where listing_id = l.id;
  loop
    c := 'TT-' || upper(substr(md5(gen_random_uuid()::text), 1, 4)) || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 4));
    exit when not exists (select 1 from public.warranty_slips where code = c);
    tries := tries + 1; if tries > 20 then raise exception 'Could not make a pass number, try again'; end if;
  end loop;
  insert into public.warranty_slips (code, listing_id, customer_id, customer_name, customer_email, brand, model, storage, color, imei, price,
                                     warranty_label, warranty_days, expires_at, issued_by)
  values (c, l.id, p_customer, left(nm, 60), em, l.brand, l.model, l.storage, l.color, priv.imei, l.price,
          coalesce(nullif(trim(p_label), ''), p_days || '-day store warranty'), p_days, now() + make_interval(days => p_days), auth.uid())
  returning id into sid;
  update public.listings set status = 'sold' where id = l.id;
  perform public.log_admin('issued a warranty pass', l.brand || ' ' || l.model, c || ' for ' || left(nm, 60));
  return sid;
end $$;
revoke all on function public.issue_warranty_slip(uuid, uuid, text, text, int, text) from public, anon;
grant execute on function public.issue_warranty_slip(uuid, uuid, text, text, int, text) to authenticated;
