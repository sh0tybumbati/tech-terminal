-- 1. Void or return a sale (V37).  2. Lost-phone recovery for two-step sign-in (V20).

-- ===================================================================================================================
-- 1. Void a warranty pass
-- ===================================================================================================================
alter table public.warranty_slips
  add column voided_at timestamptz,
  add column void_reason text check (void_reason in ('mistake', 'returned', 'refunded', 'other')),
  add column void_note text check (void_note is null or char_length(void_note) <= 300),
  add column voided_by uuid,
  add column voided_by_name text;

-- Any admin can void a sale made in the last 24 hours (a wrong phone or buyer is caught at the counter); after that only an
-- owner can (a return or refund). The record stays: the pass shows VOID, the sales report leaves it out, and the log says who and why.
create or replace function public.void_warranty_slip(p_slip uuid, p_reason text, p_note text, p_relist boolean)
returns void language plpgsql security definer set search_path = public, auth as $$
declare s public.warranty_slips; who text;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_reason is null or p_reason not in ('mistake', 'returned', 'refunded', 'other') then raise exception 'Choose a reason'; end if;
  select * into s from public.warranty_slips where id = p_slip for update;
  if not found then raise exception 'Pass not found'; end if;
  if s.voided_at is not null then raise exception 'This pass is already void'; end if;
  if not public.is_owner() and now() - s.sold_at > interval '24 hours' then
    raise exception 'Only an owner can void a sale that is more than 24 hours old';
  end if;
  select coalesce(p.name, u.email, 'admin') into who from auth.users u left join public.profiles p on p.id = u.id where u.id = auth.uid();
  update public.warranty_slips
     set voided_at = now(), void_reason = p_reason, void_note = nullif(left(btrim(coalesce(p_note, '')), 300), ''),
         voided_by = auth.uid(), voided_by_name = coalesce(who, 'admin')
   where id = p_slip;
  -- the phone goes back on sale, unless another live pass already covers it (it was sold again)
  if p_relist and s.listing_id is not null and not exists (
       select 1 from public.warranty_slips o where o.listing_id = s.listing_id and o.id <> s.id and o.voided_at is null) then
    update public.listings set status = 'active', hold_until = null where id = s.listing_id and status = 'sold';
  end if;
  perform public.log_admin('voided a warranty pass', s.brand || ' ' || s.model, s.code || ' (' || p_reason || ')');
end $$;
revoke all on function public.void_warranty_slip(uuid, text, text, boolean) from public, anon;
grant execute on function public.void_warranty_slip(uuid, text, text, boolean) to authenticated;

-- no claims against a void pass
create or replace function public.claims_stamp() returns trigger
language plpgsql security definer set search_path = public, auth as $$
declare who text; c text; m text; v timestamptz;
begin
  new.admin_id := auth.uid();
  select coalesce(p.name, u.email, 'admin') into who from auth.users u left join public.profiles p on p.id = u.id where u.id = auth.uid();
  new.admin_name := coalesce(who, 'admin');
  new.note := btrim(new.note);
  select code, brand || ' ' || model, voided_at into c, m, v from public.warranty_slips where id = new.slip_id;
  if v is not null then raise exception 'This pass is void, so no claim can be logged against it'; end if;
  perform public.log_admin('logged a warranty claim', m, c);
  return new;
end $$;

-- ===================================================================================================================
-- 2. Recovery for two-step sign-in
-- ===================================================================================================================
-- Recovery codes: made while signed in with the second step, shown once, stored only as hashes, each works once. A code plus
-- the password turns two-step sign-in off for that account so it can be set up again on a new phone.
create table public.mfa_recovery_codes (
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (user_id, code_hash)
);
alter table public.mfa_recovery_codes enable row level security;
revoke all on public.mfa_recovery_codes from anon, authenticated; -- only the functions below touch it

create or replace function public.recovery_hash(uid uuid, code text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(uid::text || ':' || upper(regexp_replace(code, '[^A-Za-z0-9]', '', 'g')), 'utf8')), 'hex')
$$;
revoke all on function public.recovery_hash(uuid, text) from public, anon, authenticated;

-- 8 new codes (the old ones stop working). Only a session that passed the second step may ask.
create or replace function public.mfa_make_recovery_codes() returns text[]
language plpgsql security definer set search_path = public, auth, extensions as $$
declare alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- no I, O, 0, 1
        codes text[] := '{}'; c text; b bytea; i int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified') then
    raise exception 'Turn on two-step sign-in and enter your code first';
  end if;
  delete from public.mfa_recovery_codes where user_id = auth.uid();
  while coalesce(array_length(codes, 1), 0) < 8 loop
    b := gen_random_bytes(10); c := '';
    for i in 0..9 loop c := c || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); end loop; -- 256 is a multiple of 32: no bias
    c := substr(c, 1, 5) || '-' || substr(c, 6, 5);
    codes := codes || c;
    insert into public.mfa_recovery_codes (user_id, code_hash) values (auth.uid(), public.recovery_hash(auth.uid(), c)) on conflict do nothing;
  end loop;
  return codes;
end $$;
revoke all on function public.mfa_make_recovery_codes() from public, anon;
grant execute on function public.mfa_make_recovery_codes() to authenticated;

create or replace function public.mfa_recovery_left() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.mfa_recovery_codes where user_id = auth.uid() and used_at is null
$$;
revoke all on function public.mfa_recovery_left() from public, anon;
grant execute on function public.mfa_recovery_left() to authenticated;

-- Use a code (from a password-only session): two-step sign-in is turned off for the account and the unused codes are cleared.
-- A wrong code waits a moment before it answers, so guessing is slow.
create or replace function public.mfa_recover(p_code text) returns boolean
language plpgsql security definer set search_path = public, auth as $$
declare h text; hit boolean;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  h := public.recovery_hash(auth.uid(), coalesce(p_code, ''));
  update public.mfa_recovery_codes set used_at = now() where user_id = auth.uid() and code_hash = h and used_at is null;
  hit := found;
  if not hit then perform pg_sleep(1.5); return false; end if;
  delete from auth.mfa_factors where user_id = auth.uid();
  delete from public.mfa_recovery_codes where user_id = auth.uid();
  if exists (select 1 from public.admins where user_id = auth.uid()) then perform public.log_admin('used a recovery code', 'two-step sign-in', 'turned off; to be set up again'); end if;
  return true;
end $$;
revoke all on function public.mfa_recover(text) from public, anon;
grant execute on function public.mfa_recover(text) to authenticated;

-- An owner resets a teammate's two-step sign-in (a lost or broken phone). Not for yourself: use a recovery code.
create or replace function public.admin_reset_mfa(target_email text) returns void
language plpgsql security definer set search_path = public, auth as $$
declare u uuid; em text := lower(trim(target_email));
begin
  if not public.is_owner() then raise exception 'Only an owner can reset two-step sign-in'; end if;
  select a.user_id into u from public.admins a join auth.users x on x.id = a.user_id where lower(x.email) = em;
  if u is null then raise exception 'That person is not on the team'; end if;
  if u = auth.uid() then raise exception 'Use a recovery code to reset your own'; end if;
  delete from auth.mfa_factors where user_id = u;
  delete from public.mfa_recovery_codes where user_id = u;
  perform public.log_admin('reset two-step sign-in', em, null);
end $$;
revoke all on function public.admin_reset_mfa(text) from public, anon;
grant execute on function public.admin_reset_mfa(text) to authenticated;

-- the team list says who has two-step sign-in on
drop function public.admin_team();
create function public.admin_team() returns table (user_id uuid, email text, name text, role text, two_step boolean)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query select a.user_id, u.email::text, p.name, a.role,
                      exists (select 1 from auth.mfa_factors f where f.user_id = a.user_id and f.status = 'verified')
                 from public.admins a join auth.users u on u.id = a.user_id left join public.profiles p on p.id = a.user_id
                order by a.role desc, u.email;
end $$;
revoke all on function public.admin_team() from public, anon;
grant execute on function public.admin_team() to authenticated;
