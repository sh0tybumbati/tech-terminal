-- In-app chat. The tables, read policies and block checks already exist; this adds the guard rails.

-- 1. Clients cannot choose when a thread or message was created.
drop trigger if exists threads_clamp_created on public.threads;
create trigger threads_clamp_created before insert or update on public.threads
  for each row execute function public.clamp_created_at();
drop trigger if exists messages_clamp_created on public.messages;
create trigger messages_clamp_created before insert or update on public.messages
  for each row execute function public.clamp_created_at();

-- 2. Spam limits (signed-in clients only; the service role and dashboard are exempt).
create or replace function public.limit_message_rate() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and (
    select count(*) from public.messages m where m.sender_id = new.sender_id and m.created_at > now() - interval '1 minute'
  ) >= 20 then
    raise exception 'Too many messages: slow down';
  end if;
  return new;
end $$;
drop trigger if exists messages_rate on public.messages;
create trigger messages_rate before insert on public.messages
  for each row execute function public.limit_message_rate();

create or replace function public.limit_thread_rate() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and (
    select count(*) from public.threads t where t.buyer_id = new.buyer_id and t.created_at > now() - interval '1 day'
  ) >= 30 then
    raise exception 'Too many conversations started today';
  end if;
  return new;
end $$;
drop trigger if exists threads_rate on public.threads;
create trigger threads_rate before insert on public.threads
  for each row execute function public.limit_thread_rate();

-- 3. Seeded demo sellers are not real people: nobody can open a conversation with one.
drop policy if exists threads_insert on public.threads;
create policy threads_insert on public.threads for insert to authenticated
  with check (buyer_id = auth.uid()
              and seller_id = (select l.seller_id from public.listings l where l.id = listing_id)
              and not public.is_blocked_by(seller_id)
              and not exists (select 1 from public.profiles p where p.id = seller_id and p.is_demo));

-- 4. A review needs a real exchange: you opened the thread as the buyer and the seller has written back.
drop policy if exists reviews_write on public.reviews;
create policy reviews_write on public.reviews for all to authenticated
  using (reviewer_id = auth.uid())
  with check (reviewer_id = auth.uid() and exists (
    select 1 from public.threads t join public.messages m on m.thread_id = t.id
    where t.buyer_id = auth.uid() and t.seller_id = reviews.seller_id and m.sender_id = t.seller_id));

-- 5. New conversations show up live for the seller.
alter publication supabase_realtime add table public.threads;
