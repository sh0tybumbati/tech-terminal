-- Warranty claims: the team logs what happened against a pass (screen failed, battery swap, etc.).
-- Admins read and add; nobody edits or deletes (it is a record). Customers never see them.

create table public.warranty_claims (
  id uuid primary key default gen_random_uuid(),
  slip_id uuid not null references public.warranty_slips (id) on delete cascade,
  note text not null check (char_length(note) between 1 and 500),
  admin_id uuid references auth.users (id) on delete set null,
  admin_name text,
  created_at timestamptz not null default now()
);
create index warranty_claims_slip on public.warranty_claims (slip_id, created_at desc);
alter table public.warranty_claims enable row level security;
revoke all on public.warranty_claims from anon, authenticated;
grant select, insert on public.warranty_claims to authenticated;
create policy claims_read on public.warranty_claims for select to authenticated using (public.is_admin());
create policy claims_insert on public.warranty_claims for insert to authenticated with check (public.is_admin());

-- who wrote it comes from the session, never from the page
create or replace function public.claims_stamp() returns trigger
language plpgsql security definer set search_path = public, auth as $$
declare who text; c text; m text;
begin
  new.admin_id := auth.uid();
  select coalesce(p.name, u.email, 'admin') into who from auth.users u left join public.profiles p on p.id = u.id where u.id = auth.uid();
  new.admin_name := coalesce(who, 'admin');
  new.note := btrim(new.note);
  select code, brand || ' ' || model into c, m from public.warranty_slips where id = new.slip_id;
  perform public.log_admin('logged a warranty claim', m, c);
  return new;
end $$;
create trigger warranty_claims_stamp before insert on public.warranty_claims for each row execute function public.claims_stamp();
