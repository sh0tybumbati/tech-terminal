-- RLS test for Tech Terminal. Runs entirely inside one transaction that is ROLLED BACK at the end
-- (the final `raise exception` carries the report out), so nothing is left in the database.
--
--   supabase db query --remote --yes -f tests/rls.sql        # shows "RLS RESULTS ..." as the error text
--
-- Acts as four fake users via `set local role authenticated` + a JWT sub claim:
--   a = seller, b = buyer, c = stranger, m = moderator.

create or replace function pg_temp.rec(t text, ok boolean, detail text default '') returns void
language plpgsql as $f$
begin
  perform set_config('t.res', coalesce(current_setting('t.res', true), '')
    || (case when ok then 'PASS ' else 'FAIL ' end) || t
    || (case when detail <> '' then '  [' || detail || ']' else '' end) || E'\n', true);
end $f$;

create or replace function pg_temp.act(uid uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid::text, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
  execute 'set local role authenticated';
end $f$;

create or replace function pg_temp.anon() returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $f$;

do $t$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  c uuid := gen_random_uuid(); m uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  lst uuid; thr uuid; msg bigint;
  ok boolean; det text; n int; s text;
begin
  insert into auth.users (id, aud, role, email) values
    (a,'authenticated','authenticated','a@rls.test'), (b,'authenticated','authenticated','b@rls.test'),
    (c,'authenticated','authenticated','c@rls.test'), (m,'authenticated','authenticated','m@rls.test'),
    (d,'authenticated','authenticated','d@rls.test');
  insert into public.profiles (id, name) values (a,'Alice'), (b,'Bobby'), (c,'Carla'), (m,'Mod');
  insert into public.moderators values (m);

  -- 1. listings: ownership
  perform pg_temp.act(a); ok := false; det := '';
  begin
    insert into public.listings (seller_id, brand, model, storage, price, condition)
      values (a,'Apple','iPhone 13','128GB',20000,'B') returning id into lst;
    ok := true;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('seller can insert own listing', ok, det);

  perform pg_temp.act(b); ok := false; det := 'allowed';
  begin
    insert into public.listings (seller_id, brand, model, storage, price, condition)
      values (a,'Apple','Fake','64GB',1000,'C');
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('cannot insert a listing as someone else', ok, det);

  perform pg_temp.act(b);
  select count(*) into n from public.listings where id = lst;
  reset role; perform pg_temp.rec('buyer sees visible listing', n = 1, 'saw ' || n);

  perform pg_temp.act(b);
  update public.listings set price = 1 where id = lst; get diagnostics n = row_count;
  reset role; perform pg_temp.rec('buyer cannot edit seller listing', n = 0, 'rows ' || n);

  perform pg_temp.act(b);
  delete from public.listings where id = lst; get diagnostics n = row_count;
  reset role; perform pg_temp.rec('buyer cannot delete seller listing', n = 0, 'rows ' || n);

  -- 2. block check (hole 1): a blocks b, then b must not see a's listings
  perform pg_temp.act(a);
  insert into public.blocks values (a, b);
  reset role;
  perform pg_temp.act(b);
  select count(*) into n from public.listings where seller_id = a;
  reset role; perform pg_temp.rec('blocked user cannot see blocker''s listings', n = 0, 'saw ' || n);
  delete from public.blocks where blocker_id = a;

  -- 3. moderation (hole 2): moderator hides, seller must not be able to unhide
  perform pg_temp.act(m);
  update public.listings set hidden = true where id = lst; get diagnostics n = row_count;
  reset role; perform pg_temp.rec('moderator can hide a listing', n = 1, 'rows ' || n);

  perform pg_temp.act(b);
  select count(*) into n from public.listings where id = lst;
  reset role; perform pg_temp.rec('hidden listing invisible to buyers', n = 0, 'saw ' || n);

  perform pg_temp.act(a);
  begin update public.listings set hidden = false where id = lst; exception when others then null; end;
  reset role;
  select hidden into ok from public.listings where id = lst;
  perform pg_temp.rec('seller cannot unhide a moderated listing', ok, 'hidden=' || ok);
  perform pg_temp.act(m); update public.listings set hidden = false where id = lst; reset role;  -- moderator restores it

  -- 4. chat (hole 3)
  perform pg_temp.act(b); ok := false; det := '';
  begin
    insert into public.threads (listing_id, buyer_id, seller_id) values (lst, b, a) returning id into thr;
    insert into public.messages (thread_id, sender_id, body) values (thr, b, 'hello') returning id into msg;
    ok := true;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('buyer can open a thread and send a message', ok, det);

  perform pg_temp.act(b); ok := false; det := 'allowed';
  begin insert into public.threads (listing_id, buyer_id, seller_id) values (lst, b, c);
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('cannot open a thread naming a fake seller', ok, det);

  perform pg_temp.act(c);
  select count(*) into n from public.threads where id = thr;
  reset role; perform pg_temp.rec('stranger cannot read the thread', n = 0, 'saw ' || n);
  perform pg_temp.act(c);
  select count(*) into n from public.messages where thread_id = thr;
  reset role; perform pg_temp.rec('stranger cannot read messages', n = 0, 'saw ' || n);
  perform pg_temp.act(c); ok := false; det := 'allowed';
  begin insert into public.messages (thread_id, sender_id, body) values (thr, c, 'spam');
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('stranger cannot post into the thread', ok, det);

  perform pg_temp.act(a);
  begin update public.messages set body = 'REWRITTEN' where id = msg; exception when others then null; end;
  reset role;
  select body into s from public.messages where id = msg;
  perform pg_temp.rec('recipient cannot rewrite a message body', s = 'hello', 'body=' || s);

  perform pg_temp.act(a); ok := false; det := '';
  begin update public.messages set read_at = now() where id = msg; get diagnostics n = row_count; ok := n = 1;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('recipient can mark a message read', ok, det);

  perform pg_temp.act(b);
  update public.messages set read_at = null where id = msg; get diagnostics n = row_count;
  reset role; perform pg_temp.rec('sender cannot touch own message read flag', n = 0, 'rows ' || n);

  -- blocked users cannot start or continue a conversation
  perform pg_temp.act(a); insert into public.blocks values (a, b); reset role;
  perform pg_temp.act(b); ok := false; det := 'allowed';
  begin insert into public.messages (thread_id, sender_id, body) values (thr, b, 'still here');
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('blocked user cannot message the blocker', ok, det);
  perform pg_temp.act(c); ok := false; det := '';
  begin insert into public.threads (listing_id, buyer_id, seller_id) values (lst, c, a); ok := true;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('non-blocked stranger can still open a thread', ok, det);
  delete from public.blocks where blocker_id = a;
  delete from public.threads where buyer_id = c;  -- keep c a true stranger for the review test

  -- 5. reviews need a thread
  perform pg_temp.act(c); ok := false; det := 'allowed';
  begin insert into public.reviews (reviewer_id, seller_id, stars) values (c, a, 5);
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('cannot review a seller you never chatted with', ok, det);
  perform pg_temp.act(b); ok := false; det := 'allowed';
  begin insert into public.reviews (reviewer_id, seller_id, stars) values (b, a, 4);
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('cannot review a seller who never replied', ok, det);
  perform pg_temp.act(a); insert into public.messages (thread_id, sender_id, body) values (thr, a, 'hi, still available'); reset role;
  perform pg_temp.act(b); ok := false; det := '';
  begin insert into public.reviews (reviewer_id, seller_id, stars) values (b, a, 4); ok := true;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('can review a seller who replied in a thread you opened', ok, det);
  perform pg_temp.act(a); ok := false; det := 'allowed';
  begin insert into public.reviews (reviewer_id, seller_id, stars) values (a, b, 5);
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('a seller cannot review the buyer (reviews are about sellers)', ok, det);

  -- 6. profiles
  perform pg_temp.act(b);
  update public.profiles set name = 'Hacked' where id = a; get diagnostics n = row_count;
  reset role; perform pg_temp.rec('cannot edit someone else''s profile', n = 0, 'rows ' || n);
  perform pg_temp.act(b);
  begin update public.profiles set phone_verified = true where id = b; exception when others then null; end;
  reset role;
  select phone_verified into ok from public.profiles where id = b;
  perform pg_temp.rec('user cannot self-grant phone_verified', not ok, 'phone_verified=' || ok);

  perform pg_temp.act(b); ok := false; det := '';
  begin update public.profiles set name = 'Bobby B', city = 'Manila' where id = b; get diagnostics n = row_count; ok := n = 1;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('user can edit own profile', ok, det);
  perform pg_temp.act(d); ok := false; det := 'allowed';
  begin insert into public.profiles (id, name, phone_verified) values (d, 'Dee Dee', true);
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('cannot sign up with phone_verified=true', ok, det);
  perform pg_temp.act(d); ok := false; det := '';
  begin insert into public.profiles (id, name, city) values (d, 'Dee Dee', 'Cebu'); ok := true;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('normal sign-up profile insert works', ok, det);

  -- 7. reports
  perform pg_temp.act(b); ok := false; det := '';
  begin insert into public.reports (listing_id, reporter_id, reason) values (lst, b, 'scam'); ok := true;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('user can file a report', ok, det);
  perform pg_temp.act(a);
  select count(*) into n from public.reports;
  reset role; perform pg_temp.rec('non-moderator cannot read reports', n = 0, 'saw ' || n);
  perform pg_temp.act(m);
  select count(*) into n from public.reports;
  reset role; perform pg_temp.rec('moderator can read reports', n = 1, 'saw ' || n);

  -- 8. private lists
  perform pg_temp.act(b);
  insert into public.favorites values (b, lst);
  reset role; perform pg_temp.act(a);
  select count(*) into n from public.favorites;
  reset role; perform pg_temp.rec('favorites are private', n = 0, 'saw ' || n);

  -- 9. anonymous visitors can browse, but nothing more
  perform pg_temp.anon();
  select count(*) into n from public.profiles;
  reset role; perform pg_temp.rec('anon can see profiles', n >= 4, 'saw ' || n);
  perform pg_temp.anon();
  select count(*) into n from public.listings where id = lst;
  reset role; perform pg_temp.rec('anon can see a visible listing', n = 1, 'saw ' || n);
  perform pg_temp.act(m); update public.listings set hidden = true where id = lst; reset role;
  perform pg_temp.anon();
  select count(*) into n from public.listings where id = lst;
  reset role; perform pg_temp.rec('anon cannot see a hidden listing', n = 0, 'saw ' || n);
  perform pg_temp.act(m); update public.listings set hidden = false where id = lst; reset role;
  perform pg_temp.anon();
  select count(*) into n from public.reviews;
  reset role; perform pg_temp.rec('anon can see reviews', n >= 1, 'saw ' || n);
  perform pg_temp.anon(); ok := false; det := 'allowed';
  begin insert into public.listings (seller_id, brand, model, storage, price, condition) values (a, 'Apple', 'Anon', '64GB', 5000, 'B');
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('anon cannot post a listing', ok, det);
  perform pg_temp.anon(); ok := false; det := 'allowed';
  begin insert into public.profiles (id, name) values (gen_random_uuid(), 'Ghost');
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('anon cannot create a profile', ok, det);
  perform pg_temp.anon();
  begin select count(*) into n from public.threads; exception when others then n := 0; end;
  reset role; perform pg_temp.rec('anon sees no threads', n = 0, 'saw ' || n);
  perform pg_temp.anon();
  begin select count(*) into n from public.messages; exception when others then n := 0; end;
  reset role; perform pg_temp.rec('anon sees no messages', n = 0, 'saw ' || n);
  perform pg_temp.anon();
  begin select count(*) into n from public.reports; exception when others then n := 0; end;
  reset role; perform pg_temp.rec('anon sees no reports', n = 0, 'saw ' || n);

  -- 9a. contact details: signed-in users only
  perform pg_temp.act(a); ok := false; det := '';
  begin insert into public.listing_contacts values (lst, 'Viber 0917 111 2222'); ok := true;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('seller can store a listing contact', ok, det);
  perform pg_temp.act(a); ok := false; det := '';
  begin insert into public.profile_contacts values (a, 'Viber 0917 111 2222'); ok := true;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('user can store a profile contact', ok, det);
  perform pg_temp.act(b);
  select count(*) into n from public.listing_contacts where listing_id = lst;
  reset role; perform pg_temp.rec('signed-in buyer can read a listing contact', n = 1, 'saw ' || n);
  perform pg_temp.anon();
  select count(*) into n from public.listing_contacts;
  reset role; perform pg_temp.rec('anon cannot read listing contacts', n = 0, 'saw ' || n);
  perform pg_temp.act(b);
  select count(*) into n from public.profile_contacts;
  reset role; perform pg_temp.rec('profile contacts are private to their owner', n = 0, 'saw ' || n);
  perform pg_temp.act(b);
  update public.listing_contacts set contact = 'hijacked' where listing_id = lst; get diagnostics n = row_count;
  reset role; perform pg_temp.rec('buyer cannot edit a seller''s listing contact', n = 0, 'rows ' || n);
  perform pg_temp.act(m); update public.listings set hidden = true where id = lst; reset role;
  perform pg_temp.act(b);
  select count(*) into n from public.listing_contacts where listing_id = lst;
  reset role; perform pg_temp.rec('contact of a hidden listing is hidden too', n = 0, 'saw ' || n);
  perform pg_temp.act(m); update public.listings set hidden = false where id = lst; reset role;

  -- 9b. created_at cannot be chosen by clients (board ordering / bump abuse)
  perform pg_temp.act(b); ok := false; det := '';
  begin
    insert into public.listings (seller_id, brand, model, storage, price, condition, created_at)
      values (b, 'Apple', 'Future', '64GB', 5000, 'B', '2100-01-01') returning created_at <= now() into ok;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('insert cannot set a future created_at', ok, det);
  perform pg_temp.act(a);
  update public.listings set created_at = '2100-01-01' where id = lst;
  reset role;
  select created_at <= now() into ok from public.listings where id = lst;
  perform pg_temp.rec('update cannot set a future created_at', ok);
  perform pg_temp.act(a);
  update public.listings set created_at = '2000-01-01' where id = lst;
  reset role;
  select created_at > now() - interval '1 minute' into ok from public.listings where id = lst;
  perform pg_temp.rec('bump sets created_at to now, not a chosen date', ok);

  -- 10. active-listing cap (a already has 1)
  perform pg_temp.act(a);
  insert into public.listings (seller_id, brand, model, storage, price, condition)
    select a, 'Apple', 'M' || g, '64GB', 5000, 'B' from generate_series(1, 14) g;
  reset role;
  perform pg_temp.act(a); ok := false; det := 'allowed';
  begin insert into public.listings (seller_id, brand, model, storage, price, condition)
    values (a, 'Apple', 'M16', '64GB', 5000, 'B');
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('16th active listing is rejected', ok, det);

  -- 11. storage: own folder only
  perform pg_temp.act(b); ok := false; det := '';
  begin insert into storage.objects (bucket_id, name, owner) values ('listing-photos', b || '/p.jpg', b); ok := true;
  exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('upload into own folder allowed', ok, det);
  perform pg_temp.act(b); ok := false; det := 'allowed';
  begin insert into storage.objects (bucket_id, name, owner) values ('listing-photos', a || '/p.jpg', b);
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('upload into someone else''s folder denied', ok, det);

  -- 11b. storage visibility: you can see (and so delete) only your own folder
  perform pg_temp.act(b);
  select count(*) into n from storage.objects where bucket_id = 'listing-photos' and name = b || '/p.jpg';
  reset role; perform pg_temp.rec('can see own storage object', n = 1, 'saw ' || n);
  perform pg_temp.act(a);
  select count(*) into n from storage.objects where bucket_id = 'listing-photos' and name = b || '/p.jpg';
  reset role; perform pg_temp.rec('cannot see another user''s storage object', n = 0, 'saw ' || n);

  -- 12. chat guard rails
  perform pg_temp.act(b);
  insert into public.messages (thread_id, sender_id, body, created_at) values (thr, b, 'time travel', now() + interval '10 years') returning id into msg;
  reset role;
  select (created_at < now() + interval '1 minute') into ok from public.messages where id = msg;
  perform pg_temp.rec('message created_at cannot be set in the future', ok);

  -- demo sellers cannot be messaged
  update public.profiles set is_demo = true where id = a;
  perform pg_temp.act(c); ok := false; det := 'allowed';
  begin insert into public.threads (listing_id, buyer_id, seller_id) values (lst, c, a);
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('cannot open a thread with a demo seller', ok, det);
  update public.profiles set is_demo = false where id = a;

  -- rate limit: the 21st message inside a minute is refused
  perform pg_temp.act(b); ok := false; det := 'allowed';
  begin
    for i in 1..25 loop insert into public.messages (thread_id, sender_id, body) values (thr, b, 'spam ' || i); end loop;
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('message flood is rate limited', ok, det);

  -- blocks are private to the blocker
  perform pg_temp.act(a); insert into public.blocks values (a, c); reset role;
  perform pg_temp.act(c); select count(*) into n from public.blocks; reset role;
  perform pg_temp.rec('a blocked user cannot see who blocked them', n = 0, 'saw ' || n);

  -- 13. moderation
  perform pg_temp.act(b); ok := false; det := 'allowed';
  begin perform public.mod_hide_listing(lst, 'nope'); exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('non-moderator cannot call mod_hide_listing', ok, det);
  perform pg_temp.act(b); ok := false; det := 'allowed';
  begin perform public.mod_set_suspended(a, true, 'nope'); exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('non-moderator cannot suspend anyone', ok, det);

  perform pg_temp.act(b); insert into public.reports (listing_id, reporter_id, reason) values (lst, b, 'Scam or fake listing'); reset role;
  perform pg_temp.act(c); insert into public.reports (listing_id, reporter_id, reason) values (lst, c, 'Other'); reset role;
  perform pg_temp.act(m); perform public.mod_hide_listing(lst, 'Scam or fake listing – photos are stolen'); reset role;
  select (hidden and hidden_reason like 'Scam%') into ok from public.listings where id = lst;
  perform pg_temp.rec('moderator can hide a listing with a reason', ok);
  select count(*) into n from public.reports where listing_id = lst and not resolved;
  perform pg_temp.rec('hiding resolves every open report on that listing', n = 0, 'open ' || n);
  perform pg_temp.act(a); update public.listings set hidden_reason = 'all good' where id = lst; reset role;
  select (hidden_reason like 'Scam%') into ok from public.listings where id = lst;
  perform pg_temp.rec('seller cannot rewrite the moderator''s reason', ok);
  perform pg_temp.act(a); select count(*) into n from public.listings where id = lst; reset role;
  perform pg_temp.rec('seller can still see their own hidden listing', n = 1, 'saw ' || n);
  perform pg_temp.act(m); perform public.mod_unhide_listing(lst); reset role;
  select (not hidden and hidden_reason is null) into ok from public.listings where id = lst;
  perform pg_temp.rec('moderator can unhide a listing', ok);

  -- suspensions
  perform pg_temp.act(m); perform public.mod_set_suspended(a, true, 'repeated scams'); reset role;
  select (hidden and hidden_reason = 'Seller suspended') into ok from public.listings where id = lst;
  perform pg_temp.rec('suspending a seller hides their listings', ok);
  perform pg_temp.act(a); ok := false; det := 'allowed';
  begin insert into public.listings (seller_id, brand, model, year, storage, price, condition) values (a, 'Other', 'Blocked phone', 2024, '128 GB', 5000, 'B');
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('a suspended seller cannot post', ok, det);
  perform pg_temp.act(a); ok := false; det := 'allowed';
  begin update public.listings set price = 5001 where id = lst; get diagnostics n = row_count; ok := false;
  exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('a suspended seller cannot edit listings', ok, det);
  perform pg_temp.act(a); ok := false; det := 'allowed';
  begin insert into public.messages (thread_id, sender_id, body) values (thr, a, 'hi'); exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('a suspended user cannot send messages', ok, det);
  perform pg_temp.act(a); select count(*) into n from public.suspensions; reset role;
  perform pg_temp.rec('a suspended user can read their own suspension (only)', n = 1, 'saw ' || n);
  perform pg_temp.act(c); select count(*) into n from public.suspensions; reset role;
  perform pg_temp.rec('other users cannot see suspensions', n = 0, 'saw ' || n);
  perform pg_temp.act(m); select count(*) into n from public.suspensions; reset role;
  perform pg_temp.rec('moderators can see suspensions', n = 1, 'saw ' || n);
  perform pg_temp.act(m); ok := false; det := 'allowed';
  begin perform public.mod_set_suspended(m, true, 'x'); exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('a moderator cannot suspend themselves', ok, det);
  perform pg_temp.act(m); perform public.mod_set_suspended(a, false, 'appeal accepted'); reset role;
  select (not hidden) into ok from public.listings where id = lst;
  perform pg_temp.rec('reinstating restores listings hidden by the suspension', ok);
  perform pg_temp.act(a); ok := false; det := '';
  begin update public.listings set price = 5002 where id = lst; ok := true; exception when others then det := sqlerrm; end;
  reset role; perform pg_temp.rec('a reinstated seller can edit again', ok, det);

  -- the audit log
  perform pg_temp.act(m); select count(*) into n from public.mod_actions; reset role;
  perform pg_temp.rec('moderators can read the audit log (hide, unhide, suspend, reinstate)', n >= 4, 'saw ' || n);
  perform pg_temp.act(b); select count(*) into n from public.mod_actions; reset role;
  perform pg_temp.rec('ordinary users cannot read the audit log', n = 0, 'saw ' || n);
  perform pg_temp.act(b); ok := false; det := 'allowed';
  begin insert into public.mod_actions (mod_id, action, subject) values (b, 'hide', 'forged'); exception when others then ok := true; det := ''; end;
  reset role; perform pg_temp.rec('the audit log cannot be written directly', ok, det);

  -- The management API truncates long error text, so report only a count plus the failures.
  s := current_setting('t.res');
  raise exception E'RLS RESULTS (rolled back): % pass, % fail\n%',
    (select count(*) from unnest(string_to_array(s, E'\n')) l where l like 'PASS%'),
    (select count(*) from unnest(string_to_array(s, E'\n')) l where l like 'FAIL%'),
    coalesce((select string_agg(l, E'\n') from unnest(string_to_array(s, E'\n')) l where l like 'FAIL%'), 'no failures');
end $t$;
