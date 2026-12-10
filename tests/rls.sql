-- RLS test for Tech Terminal (single-store model). Runs entirely inside one transaction that is ROLLED BACK at
-- the end (the final `raise exception` carries the report out), so nothing is left in the database.
--
--   supabase db query --remote --yes -f tests/rls.sql        # shows "RLS RESULTS ..." as the error text
--
-- Fake users: a, a2 = admins (owners), st = staff (admin without owner rights); b, c = customers; d = signed in but no profile; anon = visitor.

create or replace function pg_temp.rec(t text, ok boolean, detail text default '') returns void
language plpgsql as $f$
begin
  perform set_config('t.res', coalesce(current_setting('t.res', true), '')
    || (case when ok then 'PASS ' else 'FAIL ' end) || t
    || (case when detail <> '' then '  [' || detail || ']' else '' end) || E'\n', true);
end $f$;

-- Become a user (or the anonymous visitor when uid is null) for the duration of one statement.
create or replace function pg_temp.as_(uid uuid) returns void language plpgsql as $f$
begin
  if uid is null then
    perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claims', json_build_object('sub', uid::text, 'role', 'authenticated', 'aal', coalesce(nullif(current_setting('t.aal', true), ''), 'aal1'))::text, true);
    perform set_config('request.jwt.claim.sub', uid::text, true);
    execute 'set local role authenticated';
  end if;
end $f$;

-- Run a write as `uid`: the number of rows it changed, or -1 if it was refused (error text in t.err).
create or replace function pg_temp.w(uid uuid, q text) returns int language plpgsql as $f$
declare n int;
begin
  perform pg_temp.as_(uid);
  begin execute q; get diagnostics n = row_count;
  exception when others then reset role; perform set_config('t.err', sqlerrm, true); return -1; end;
  reset role; return n;
end $f$;

-- Run a count query as `uid` (-1 if refused).
create or replace function pg_temp.c(uid uuid, q text) returns int language plpgsql as $f$
declare n int;
begin
  perform pg_temp.as_(uid);
  begin execute q into n;
  exception when others then reset role; perform set_config('t.err', sqlerrm, true); return -1; end;
  reset role; return n;
end $f$;

do $t$
declare
  a uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  c uuid := gen_random_uuid(); d uuid := gen_random_uuid(); st uuid := gen_random_uuid(); lst7 uuid := gen_random_uuid(); lst8 uuid := gen_random_uuid(); codes text[];
  lst uuid := gen_random_uuid(); lst2 uuid := gen_random_uuid(); lst3 uuid := gen_random_uuid(); lst4 uuid := gen_random_uuid(); lst5 uuid := gen_random_uuid(); lst6 uuid := gen_random_uuid(); thr uuid; thr2 uuid; msg bigint;
  n int; s text;
begin
  insert into auth.users (id, aud, role, email) values
    (a,'authenticated','authenticated','a@rls.test'), (a2,'authenticated','authenticated','a2@rls.test'),
    (b,'authenticated','authenticated','b@rls.test'), (c,'authenticated','authenticated','c@rls.test'),
    (d,'authenticated','authenticated','d@rls.test'), (st,'authenticated','authenticated','s@rls.test');
  insert into public.profiles (id, name) values (a,'Staff A'), (a2,'Staff B'), (b,'Bobby'), (c,'Carla'), (st,'Sam Staff');
  insert into public.admins (user_id, role) values (a, 'owner'), (a2, 'owner'), (st, 'staff');
  insert into public.profile_contacts values (b, 'Viber 0917 000 0000');

  -- ============ 1. stock: only admins write, everyone reads ============
  n := pg_temp.w(a, format($q$insert into public.listings (id, brand, model, storage, price, condition) values (%L,'Apple','iPhone 13','128GB',20000,'B')$q$, lst));
  perform pg_temp.rec('admin can add a phone to the stock', n = 1, coalesce(current_setting('t.err', true), ''));
  n := pg_temp.w(b, $q$insert into public.listings (brand, model, storage, price, condition) values ('Apple','Fake','64GB',5000,'C')$q$);
  perform pg_temp.rec('customer cannot add a phone', n = -1, 'rows ' || n);
  n := pg_temp.w(null, $q$insert into public.listings (brand, model, storage, price, condition) values ('Apple','Fake','64GB',5000,'C')$q$);
  perform pg_temp.rec('visitor cannot add a phone', n = -1, 'rows ' || n);
  n := pg_temp.w(d, $q$insert into public.listings (brand, model, storage, price, condition) values ('Apple','Fake','64GB',5000,'C')$q$);
  perform pg_temp.rec('signed-in user without a profile cannot add a phone', n = -1, 'rows ' || n);
  n := pg_temp.w(a, $q$insert into public.listings (brand, model, storage, price, condition) values ('Apple','Cheap','64GB',100,'C')$q$);
  perform pg_temp.rec('price rules still apply to admins', n = -1, 'rows ' || n);

  perform pg_temp.rec('visitor can browse the stock', pg_temp.c(null, format('select count(*) from public.listings where id = %L', lst)) = 1);
  perform pg_temp.rec('customer can browse the stock', pg_temp.c(b, format('select count(*) from public.listings where id = %L', lst)) = 1);
  n := pg_temp.w(b, format('update public.listings set price = 1 where id = %L', lst));
  perform pg_temp.rec('customer cannot change a price', n = 0 or n = -1, 'rows ' || n);
  n := pg_temp.w(null, format('update public.listings set price = 1 where id = %L', lst));
  perform pg_temp.rec('visitor cannot change a price', n = 0 or n = -1, 'rows ' || n);
  n := pg_temp.w(b, format('delete from public.listings where id = %L', lst));
  perform pg_temp.rec('customer cannot delete a phone', n = 0 or n = -1, 'rows ' || n);
  perform pg_temp.rec('...and it is still there', pg_temp.c(null, format('select count(*) from public.listings where id = %L', lst)) = 1);

  -- any admin manages the same stock, whoever added it
  n := pg_temp.w(a2, format('update public.listings set price = 21000, status = %L where id = %L', 'sold', lst));
  perform pg_temp.rec('a second admin can edit and mark sold a phone the first added', n = 1, 'rows ' || n);
  n := pg_temp.w(a2, format('update public.listings set status = %L where id = %L', 'active', lst));
  perform pg_temp.rec('...and put it back on sale', n = 1);
  perform pg_temp.w(a, format($q$insert into public.listings (id, brand, model, storage, price, condition, created_at) values (%L,'Apple','Future','64GB',5000,'B','2099-01-01')$q$, lst2));
  perform pg_temp.rec('an admin cannot pin a phone first forever by dating it in the future', (select created_at < now() + interval '1 day' from public.listings where id = lst2));
  n := pg_temp.w(a2, format('delete from public.listings where id = %L', lst2));
  perform pg_temp.rec('an admin can delete any phone', n = 1, 'rows ' || n);
  perform pg_temp.rec('listings no longer carry a seller or moderation columns',
    not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'listings' and column_name in ('seller_id', 'hidden', 'hidden_reason', 'city')));

  -- photos
  n := pg_temp.w(b, format($q$insert into public.listing_photos (listing_id, path) values (%L, 'x/y.jpg')$q$, lst));
  perform pg_temp.rec('customer cannot attach photos', n = -1, 'rows ' || n);
  n := pg_temp.w(a2, format($q$insert into public.listing_photos (listing_id, path) values (%L, 'x/y.jpg')$q$, lst));
  perform pg_temp.rec('admin can attach photos', n = 1, 'rows ' || n);
  perform pg_temp.rec('visitors can see photos', pg_temp.c(null, format('select count(*) from public.listing_photos where listing_id = %L', lst)) = 1);
  n := pg_temp.w(b, format('delete from public.listing_photos where listing_id = %L', lst));
  perform pg_temp.rec('customer cannot delete photos', n = 0 or n = -1, 'rows ' || n);
  n := pg_temp.w(b, $q$insert into storage.objects (bucket_id, name) values ('listing-photos', 'customer/evil.jpg')$q$);
  perform pg_temp.rec('customer cannot upload to the photo bucket', n = -1, 'rows ' || n);
  n := pg_temp.w(a, $q$insert into storage.objects (bucket_id, name) values ('listing-photos', 'any/ok.jpg')$q$);
  perform pg_temp.rec('admin can upload to the photo bucket', n = 1, coalesce(current_setting('t.err', true), ''));
  -- (Storage forbids direct deletes from SQL, so check what the delete policy relies on: a different admin sees the object, a customer does not)
  perform pg_temp.rec('a different admin can reach that photo to manage it', pg_temp.c(a2, $q$select count(*) from storage.objects where bucket_id = 'listing-photos' and name = 'any/ok.jpg'$q$) = 1);
  perform pg_temp.rec('a customer cannot list bucket objects', pg_temp.c(b, $q$select count(*) from storage.objects where bucket_id = 'listing-photos' and name = 'any/ok.jpg'$q$) = 0);

  -- ============ 2. who can see whom ============
  perform pg_temp.rec('customer sees only their own profile', pg_temp.c(b, 'select count(*) from public.profiles') = 1);
  perform pg_temp.rec('customer cannot look up an admin''s profile', pg_temp.c(b, format('select count(*) from public.profiles where id = %L', a)) = 0);
  perform pg_temp.rec('visitor sees no profiles', pg_temp.c(null, 'select count(*) from public.profiles') in (0, -1));
  perform pg_temp.rec('admin sees every customer', pg_temp.c(a, format('select count(*) from public.profiles where id in (%L,%L,%L,%L)', a, a2, b, c)) = 4);
  perform pg_temp.rec('customer cannot see who the admins are', pg_temp.c(b, 'select count(*) from public.admins') = 0);
  perform pg_temp.rec('admin can see the team', pg_temp.c(a, format('select count(*) from public.admins where user_id in (%L,%L)', a, a2)) = 2);
  n := pg_temp.w(b, format('insert into public.admins values (%L)', b));
  perform pg_temp.rec('customer cannot make themselves an admin', n = -1, 'rows ' || n);
  n := pg_temp.w(a, format('insert into public.admins values (%L)', c));
  perform pg_temp.rec('admins cannot add to the table directly either (only via admin_set)', n = -1, 'rows ' || n);
  n := pg_temp.w(b, format('update public.profiles set name = %L where id = %L', 'Hacked', c));
  perform pg_temp.rec('customer cannot edit someone else''s profile', n = 0 or n = -1, 'rows ' || n);
  n := pg_temp.w(b, format('update public.profiles set name = %L where id = %L', 'Bobby B', b));
  perform pg_temp.rec('customer can edit their own name', n = 1, 'rows ' || n);
  n := pg_temp.w(b, format('update public.profiles set phone_verified = true where id = %L', b));
  perform pg_temp.rec('customer cannot self-verify', n = -1, 'rows ' || n);
  n := pg_temp.w(d, format($q$insert into public.profiles (id, name) values (%L, 'Dee')$q$, d));
  perform pg_temp.rec('a new customer can create their profile', n = 1, 'rows ' || n);
  n := pg_temp.w(d, format($q$insert into public.profiles (id, name) values (%L, 'Impostor')$q$, c));
  perform pg_temp.rec('...but only their own', n = -1, 'rows ' || n);

  perform pg_temp.rec('customer reads their own contact', pg_temp.c(b, 'select count(*) from public.profile_contacts') = 1);
  perform pg_temp.rec('another customer cannot read it', pg_temp.c(c, 'select count(*) from public.profile_contacts') = 0);
  perform pg_temp.rec('staff can read a customer''s contact', pg_temp.c(a, format('select count(*) from public.profile_contacts where user_id = %L', b)) = 1);
  perform pg_temp.rec('visitors cannot read contacts', pg_temp.c(null, 'select count(*) from public.profile_contacts') in (0, -1));

  -- ============ 3. managing the team ============
  n := pg_temp.w(b, $q$select public.admin_set('c@rls.test', true)$q$);
  perform pg_temp.rec('customer cannot grant admin', n = -1, 'rows ' || n);
  n := pg_temp.w(b, 'select * from public.admin_team()');
  perform pg_temp.rec('customer cannot list the team', n = -1, 'rows ' || n);
  n := pg_temp.w(a, $q$select public.admin_set('C@rls.test', true)$q$);
  perform pg_temp.rec('admin can add a teammate by email (case-insensitive)', n = 1 and exists (select 1 from public.admins where user_id = c), coalesce(current_setting('t.err', true), ''));
  n := pg_temp.w(a, $q$select public.admin_set('nobody@rls.test', true)$q$);
  perform pg_temp.rec('unknown email is refused', n = -1, 'rows ' || n);
  perform pg_temp.rec('admin_team lists everyone on the team', pg_temp.c(a, format('select count(*) from public.admin_team() where user_id in (%L,%L,%L)', a, a2, c)) = 3);
  n := pg_temp.w(a, format('select public.admin_set(%L, false)', 'a@rls.test'));
  perform pg_temp.rec('admin cannot remove themselves', n = -1, 'rows ' || n);
  n := pg_temp.w(a, $q$select public.admin_set('c@rls.test', false)$q$);
  perform pg_temp.rec('admin can remove a teammate', n = 1 and not exists (select 1 from public.admins where user_id = c));
  perform pg_temp.rec('a removed admin loses access straight away', pg_temp.c(c, 'select count(*) from public.admins') = 0);

  -- ============ 4. chat: customer <-> store ============
  thr := gen_random_uuid(); thr2 := gen_random_uuid();
  n := pg_temp.w(b, format('insert into public.threads (id, listing_id, buyer_id) values (%L, %L, %L)', thr, lst, b));
  perform pg_temp.rec('customer can start a chat with the store about a phone', n = 1, coalesce(current_setting('t.err', true), ''));
  n := pg_temp.w(b, format('insert into public.threads (listing_id, buyer_id) values (%L, %L)', lst, b));
  perform pg_temp.rec('...once per phone', n = -1, 'rows ' || n);
  n := pg_temp.w(c, format('insert into public.threads (listing_id, buyer_id) values (%L, %L)', lst, b));
  perform pg_temp.rec('cannot open a chat as someone else', n = -1, 'rows ' || n);
  n := pg_temp.w(a, format('insert into public.threads (listing_id, buyer_id) values (%L, %L)', lst, a));
  perform pg_temp.rec('staff do not open chats with themselves', n = -1, 'rows ' || n);
  n := pg_temp.w(null, format('insert into public.threads (listing_id, buyer_id) values (%L, %L)', lst, b));
  perform pg_temp.rec('visitors cannot chat', n = -1, 'rows ' || n);

  perform pg_temp.rec('the customer sees their chat', pg_temp.c(b, 'select count(*) from public.threads') = 1);
  perform pg_temp.rec('every admin sees it', pg_temp.c(a, 'select count(*) from public.threads') = 1 and pg_temp.c(a2, 'select count(*) from public.threads') = 1);
  perform pg_temp.rec('another customer does not', pg_temp.c(c, 'select count(*) from public.threads') = 0);
  perform pg_temp.rec('a visitor does not', pg_temp.c(null, 'select count(*) from public.threads') in (0, -1));

  n := pg_temp.w(b, format($q$insert into public.messages (thread_id, sender_id, body) values (%L, %L, 'Is the battery still 91%%?')$q$, thr, b));
  perform pg_temp.rec('customer can write to the store', n = 1, coalesce(current_setting('t.err', true), ''));
  n := pg_temp.w(c, format($q$insert into public.messages (thread_id, sender_id, body) values (%L, %L, 'hi')$q$, thr, c));
  perform pg_temp.rec('another customer cannot write into that chat', n = -1, 'rows ' || n);
  n := pg_temp.w(b, format($q$insert into public.messages (thread_id, sender_id, body) values (%L, %L, 'We are the store, send money')$q$, thr, a));
  perform pg_temp.rec('customer cannot post as an admin', n = -1, 'rows ' || n);
  n := pg_temp.w(a2, format($q$insert into public.messages (thread_id, sender_id, body) values (%L, %L, 'Yes, 91%% – you can come by today.')$q$, thr, a2));
  perform pg_temp.rec('any admin can reply', n = 1, coalesce(current_setting('t.err', true), ''));
  n := pg_temp.w(a, format($q$insert into public.messages (thread_id, sender_id, body) values (%L, %L, 'ok')$q$, thr, a2));
  perform pg_temp.rec('an admin cannot post as another admin', n = -1, 'rows ' || n);
  perform pg_temp.rec('the customer reads both sides', pg_temp.c(b, format('select count(*) from public.messages where thread_id = %L', thr)) = 2);
  perform pg_temp.rec('another admin reads the whole conversation', pg_temp.c(a, format('select count(*) from public.messages where thread_id = %L', thr)) = 2);
  perform pg_temp.rec('another customer reads nothing', pg_temp.c(c, 'select count(*) from public.messages') = 0);

  select id into msg from public.messages where thread_id = thr and sender_id = a2;
  n := pg_temp.w(b, format($q$update public.messages set body = 'edited' where id = %s$q$, msg));
  perform pg_temp.rec('nobody can rewrite a message', n = -1, 'rows ' || n);
  n := pg_temp.w(b, format('update public.messages set read_at = now() where id = %s', msg));
  perform pg_temp.rec('customer can mark the store''s reply read', n = 1, 'rows ' || n);
  select id into msg from public.messages where thread_id = thr and sender_id = b;
  n := pg_temp.w(b, format('update public.messages set read_at = now() where id = %s', msg));
  perform pg_temp.rec('...but not their own message', n = 0 or n = -1, 'rows ' || n);
  n := pg_temp.w(a, format('update public.messages set read_at = now() where id = %s', msg));
  perform pg_temp.rec('an admin marking it read is seen by all admins', n = 1 and (select read_at is not null from public.messages where id = msg));
  n := pg_temp.w(c, format('update public.messages set read_at = null where id = %s', msg));
  perform pg_temp.rec('a stranger cannot touch messages', n = 0 or n = -1, 'rows ' || n);

  perform pg_temp.rec('customers cannot tell which admin replied (profiles and admins are closed to them)',
    pg_temp.c(b, format('select count(*) from public.profiles where id = %L', a2)) = 0 and pg_temp.c(b, 'select count(*) from public.admins') = 0);

  -- spam limits
  insert into public.messages (thread_id, sender_id, body) select thr, b, 'spam ' || g from generate_series(1, 19) g;
  n := pg_temp.w(b, format($q$insert into public.messages (thread_id, sender_id, body) values (%L, %L, 'one too many')$q$, thr, b));
  perform pg_temp.rec('message flood is refused', n = -1 and current_setting('t.err') like '%slow down%', current_setting('t.err', true));
  delete from public.messages where body like 'spam %';
  perform pg_temp.w(b, format($q$insert into public.messages (thread_id, sender_id, body, created_at) values (%L, %L, 'backdated', '2001-01-01')$q$, thr, b));
  perform pg_temp.rec('clients cannot backdate messages', not exists (select 1 from public.messages where body = 'backdated' and created_at < now() - interval '1 day'));

  -- cleaning up
  n := pg_temp.w(b, format('delete from public.threads where id = %L', thr));
  perform pg_temp.rec('customer cannot delete a chat', n = 0 or n = -1, 'rows ' || n);
  n := pg_temp.w(a, format('delete from public.threads where id = %L', thr));
  perform pg_temp.rec('admin can delete a chat', n = 1 and not exists (select 1 from public.messages where thread_id = thr), 'rows ' || n);

  -- ============ 5. private lists ============
  n := pg_temp.w(b, format('insert into public.favorites values (%L, %L)', b, lst));
  perform pg_temp.rec('customer can save a phone', n = 1, coalesce(current_setting('t.err', true), ''));
  n := pg_temp.w(c, format('insert into public.favorites values (%L, %L)', b, lst));
  perform pg_temp.rec('cannot save on someone else''s behalf', n = -1, 'rows ' || n);
  perform pg_temp.rec('saved phones are private', pg_temp.c(c, 'select count(*) from public.favorites') = 0 and pg_temp.c(a, 'select count(*) from public.favorites') = 0);
  n := pg_temp.w(b, format($q$insert into public.saved_searches (user_id, name, query) values (%L, 'iPhones', '{}')$q$, b));
  perform pg_temp.rec('customer can save a search', n = 1, coalesce(current_setting('t.err', true), ''));
  perform pg_temp.rec('saved searches are private', pg_temp.c(c, 'select count(*) from public.saved_searches') = 0);

  -- ============ 6. delete my data ============
  perform pg_temp.w(b, format('insert into public.threads (id, listing_id, buyer_id) values (%L, %L, %L)', thr2, lst, b));
  perform pg_temp.w(b, format($q$insert into public.messages (thread_id, sender_id, body) values (%L, %L, 'bye')$q$, thr2, b));
  n := pg_temp.w(b, format('delete from public.profiles where id = %L', b));
  perform pg_temp.rec('customer can delete their own profile', n = 1, 'rows ' || n);
  perform pg_temp.rec('...which erases their chats, saved phones, searches and contact',
    not exists (select 1 from public.threads where buyer_id = b) and not exists (select 1 from public.messages where thread_id = thr2)
    and not exists (select 1 from public.favorites where user_id = b) and not exists (select 1 from public.saved_searches where user_id = b)
    and not exists (select 1 from public.profile_contacts where user_id = b));
  perform pg_temp.rec('...and leaves the stock alone', exists (select 1 from public.listings where id = lst));
  n := pg_temp.w(c, format('delete from public.profiles where id = %L', d));
  perform pg_temp.rec('cannot delete someone else''s profile', n = 0 or n = -1, 'rows ' || n);

  -- ============ 6b. per-phone extras ============
  n := pg_temp.w(a, format($q$insert into public.listing_private (listing_id, imei, note) values (%L, '356938035643809', 'bought from a walk-in')$q$, lst));
  perform pg_temp.rec('admin can store a private IMEI / cost / note', n = 1, coalesce(current_setting('t.err', true), ''));
  perform pg_temp.rec('the other admin reads it', pg_temp.c(a2, format('select count(*) from public.listing_private where listing_id = %L', lst)) = 1);
  perform pg_temp.rec('a customer cannot read private details', pg_temp.c(c, format('select count(*) from public.listing_private where listing_id = %L', lst)) = 0);
  perform pg_temp.rec('a visitor cannot read private details', coalesce(pg_temp.c(null, format('select count(*) from public.listing_private where listing_id = %L', lst)), -1) <= 0);
  n := pg_temp.w(c, format($q$update public.listing_private set imei = 'z' where listing_id = %L$q$, lst));
  perform pg_temp.rec('a customer cannot change private details', n = 0 or n = -1, 'rows ' || n);
  n := pg_temp.w(c, format($q$insert into public.listing_private (listing_id, imei) values (%L, 'x')$q$, lst2));
  perform pg_temp.rec('a customer cannot add private details', n = -1, 'rows ' || n);
  n := pg_temp.w(a, format($q$update public.listings set status = 'reserved', warranty = '7-day store warranty' where id = %L$q$, lst));
  perform pg_temp.rec('admin can reserve a phone and set its warranty', n = 1, coalesce(current_setting('t.err', true), ''));
  perform pg_temp.rec('a visitor sees the reservation and warranty', pg_temp.c(null, format($q$select count(*) from public.listings where id = %L and status = 'reserved' and warranty is not null$q$, lst)) = 1);
  n := pg_temp.w(a, format($q$update public.listings set status = 'active' where id = %L$q$, lst));
  n := pg_temp.w(a, format($q$update public.listings set status = 'banana' where id = %L$q$, lst));
  perform pg_temp.rec('an unknown status is refused', n = -1, 'rows ' || n);

  -- ============ 6c. activity log and the photo bucket ============
  perform pg_temp.rec('the stock changes above were logged with the admin''s name',
    (select count(*) from public.admin_log where admin_id = a and subject like '%' and action in ('put on hold', 'put back on sale')) >= 2);
  perform pg_temp.rec('an admin can read the log', pg_temp.c(a2, 'select count(*) from public.admin_log where admin_id is not null') >= 2);
  perform pg_temp.rec('a customer cannot read the log', pg_temp.c(c, 'select count(*) from public.admin_log') = 0);
  perform pg_temp.rec('a visitor cannot read the log', coalesce(pg_temp.c(null, 'select count(*) from public.admin_log'), -1) <= 0);
  n := pg_temp.w(a, $q$insert into public.admin_log (admin_name, action) values ('forged', 'x')$q$);
  perform pg_temp.rec('not even an admin can write the log directly', n = -1, 'rows ' || n);
  n := pg_temp.w(a, $q$update public.admin_log set action = 'edited' where true$q$);
  perform pg_temp.rec('...or rewrite it', n = -1, 'rows ' || n);
  perform pg_temp.rec('the photo bucket only takes small images',
    exists (select 1 from storage.buckets where id = 'listing-photos' and file_size_limit <= 2097152 and allowed_mime_types @> array['image/jpeg'] and not allowed_mime_types @> array['text/html']));
  n := pg_temp.c(a, format($q$select count(*) from (select public.admin_set(%L, false)) x$q$, 'a@rls.test'));
  perform pg_temp.rec('an admin cannot remove themselves', n = -1, coalesce(current_setting('t.err', true), ''));

  -- ============ 6d. warranty boarding passes ============
  perform pg_temp.w(a, format($q$insert into public.listings (id, brand, model, storage, price, condition) values (%L, 'Apple', 'iPhone Pass', '128GB', 30000, 'A')$q$, lst3));
  perform pg_temp.w(a, format($q$insert into public.listing_private (listing_id, imei) values (%L, '490154203237518')$q$, lst3));
  n := pg_temp.c(c, format($q$select count(*) from (select public.issue_warranty_slip(%L, %L, 'Eve', 'eve@x.test', 7, null)) x$q$, lst3, c));
  perform pg_temp.rec('a customer cannot issue a pass', n = -1, coalesce(current_setting('t.err', true), ''));
  n := pg_temp.c(a, format($q$select count(*) from (select public.issue_warranty_slip(%L, %L, null, null, 30, '30-day store warranty')) x$q$, lst3, c));
  perform pg_temp.rec('an admin can sell a phone to a customer and issue a pass', n = 1, coalesce(current_setting('t.err', true), ''));
  perform pg_temp.rec('...which marks the phone sold', exists (select 1 from public.listings where id = lst3 and status = 'sold'));
  perform pg_temp.rec('...and snapshots the buyer, IMEI and expiry', exists (select 1 from public.warranty_slips
    where listing_id = lst3 and customer_id = c and customer_name = 'Carla' and imei = '490154203237518' and customer_email = 'c@rls.test'
      and expires_at > now() + interval '29 days' and code ~ '^TT-[0-9A-F]{4}-[0-9A-F]{4}$'));
  perform pg_temp.rec('the buyer reads their own pass', pg_temp.c(c, format('select count(*) from public.warranty_slips where listing_id = %L', lst3)) = 1);
  perform pg_temp.rec('another customer cannot read it', pg_temp.c(b, format('select count(*) from public.warranty_slips where listing_id = %L', lst3)) = 0);
  perform pg_temp.rec('a visitor cannot read it', coalesce(pg_temp.c(null, 'select count(*) from public.warranty_slips'), -1) <= 0);
  perform pg_temp.rec('every admin can read it', pg_temp.c(a2, format('select count(*) from public.warranty_slips where listing_id = %L', lst3)) = 1);
  n := pg_temp.c(a, format($q$select count(*) from (select public.issue_warranty_slip(%L, %L, null, null, 30, null)) x$q$, lst3, c));
  perform pg_temp.rec('a sold phone cannot be sold twice', n = -1, coalesce(current_setting('t.err', true), ''));
  n := pg_temp.w(a, $q$insert into public.warranty_slips (code, customer_name, brand, model, warranty_label, warranty_days, expires_at) values ('TT-FAKE-0000', 'x', 'x', 'x', 'x', 1, now())$q$);
  perform pg_temp.rec('not even an admin can write a pass directly', n = -1, 'rows ' || n);
  n := pg_temp.w(c, format($q$update public.warranty_slips set warranty_days = 3650 where listing_id = %L$q$, lst3));
  perform pg_temp.rec('a customer cannot stretch their own warranty', n = -1 or n = 0, 'rows ' || n);
  perform pg_temp.rec('the issue is in the activity log', exists (select 1 from public.admin_log where action = 'issued a warranty pass' and admin_id = a));

  -- ============ 6b. recently removed ============
  perform pg_temp.w(a, format($q$insert into public.listings (id, brand, model, storage, price, condition) values (%L, 'Apple', 'iPhone Removable', '128GB', 20000, 'B')$q$, lst4));
  perform pg_temp.w(a, format($q$insert into public.listing_photos (listing_id, path, position) values (%L, %L, 0)$q$, lst4, lst4 || '/x.jpg'));
  perform pg_temp.rec('before removal a customer and a visitor see the phone', pg_temp.c(c, format('select count(*) from public.listings where id = %L', lst4)) = 1 and pg_temp.c(null, format('select count(*) from public.listings where id = %L', lst4)) = 1);
  n := pg_temp.w(c, format($q$update public.listings set removed_at = now() where id = %L$q$, lst4));
  perform pg_temp.rec('a customer cannot remove a phone', n = -1 or n = 0, 'rows ' || n);
  n := pg_temp.w(a, format($q$update public.listings set removed_at = now() where id = %L$q$, lst4));
  perform pg_temp.rec('an admin removes a phone', n = 1, 'rows ' || n);
  perform pg_temp.rec('customers and visitors no longer see it', pg_temp.c(c, format('select count(*) from public.listings where id = %L', lst4)) = 0 and coalesce(pg_temp.c(null, format('select count(*) from public.listings where id = %L', lst4)), 0) = 0);
  perform pg_temp.rec('...nor its photos', pg_temp.c(c, format('select count(*) from public.listing_photos where listing_id = %L', lst4)) = 0 and coalesce(pg_temp.c(null, format('select count(*) from public.listing_photos where listing_id = %L', lst4)), 0) = 0);
  perform pg_temp.rec('every admin still sees it, with its photos', pg_temp.c(a2, format('select count(*) from public.listings where id = %L', lst4)) = 1 and pg_temp.c(a2, format('select count(*) from public.listing_photos where listing_id = %L', lst4)) = 1);
  n := pg_temp.c(c, $q$select count(*) from (select public.purge_removed()) x$q$);
  perform pg_temp.rec('a customer cannot purge', n = -1, coalesce(current_setting('t.err', true), ''));
  n := pg_temp.c(a, $q$select count(*) from (select public.purge_removed()) x$q$);
  perform pg_temp.rec('the 30-day purge leaves a fresh removal alone', n = 1 and exists (select 1 from public.listings where id = lst4));
  perform pg_temp.w(a, format($q$update public.listings set removed_at = null where id = %L$q$, lst4));
  perform pg_temp.rec('restoring puts it back for customers', pg_temp.c(c, format('select count(*) from public.listings where id = %L', lst4)) = 1);
  perform pg_temp.w(a, format($q$update public.listings set removed_at = now() - interval '31 days' where id = %L$q$, lst4));
  perform pg_temp.c(a, $q$select count(*) from (select public.purge_removed()) x$q$);
  perform pg_temp.rec('after 30 days the purge deletes it for good (photos too)', not exists (select 1 from public.listings where id = lst4) and not exists (select 1 from public.listing_photos where listing_id = lst4));
  perform pg_temp.rec('removal, restore and purge are in the activity log', (select count(*) from public.admin_log where action in ('removed', 'restored', 'deleted for good') and subject = 'Apple iPhone Removable') = 4); -- removed, restored, removed again, deleted

  -- ============ 6c. holds that expire ============
  perform pg_temp.w(a, format($q$insert into public.listings (id, brand, model, storage, price, condition, status, hold_until) values (%L, 'Apple', 'iPhone Held Out', '128GB', 20000, 'B', 'reserved', now() - interval '1 hour')$q$, lst5));
  perform pg_temp.w(a, format($q$insert into public.listings (id, brand, model, storage, price, condition, status, hold_until) values (%L, 'Apple', 'iPhone Held On', '128GB', 20000, 'B', 'reserved', now() + interval '1 day')$q$, lst6));
  n := pg_temp.c(null, $q$select public.release_expired_holds()$q$);
  perform pg_temp.rec('a visitor can run the hold clean-up (it only frees expired holds)', n >= 1, 'n ' || n);
  perform pg_temp.rec('the expired hold is for sale again', exists (select 1 from public.listings where id = lst5 and status = 'active' and hold_until is null));
  perform pg_temp.rec('a live hold is left alone', exists (select 1 from public.listings where id = lst6 and status = 'reserved' and hold_until > now()));
  perform pg_temp.rec('the clean-up is not logged as an admin action', not exists (select 1 from public.admin_log where subject = 'Apple iPhone Held Out' and action = 'put back on sale'));
  perform pg_temp.w(a, format($q$update public.listings set status = 'sold' where id = %L$q$, lst6));
  perform pg_temp.rec('selling a held phone clears its hold', exists (select 1 from public.listings where id = lst6 and hold_until is null));
  n := pg_temp.w(c, format($q$update public.listings set hold_until = now() + interval '9 days', status = 'reserved' where id = %L$q$, lst5));
  perform pg_temp.rec('a customer cannot set a hold', n = -1 or n = 0, 'rows ' || n);

  -- ============ 6d. warranty claims ============
  perform pg_temp.rec('an admin logs a claim', pg_temp.w(a, format($q$insert into public.warranty_claims (slip_id, note) select id, 'Screen replaced' from public.warranty_slips where listing_id = %L$q$, lst3)) = 1);
  perform pg_temp.rec('the claim is stamped with the admin, not what the page sent', exists (select 1 from public.warranty_claims where note = 'Screen replaced' and admin_id is not null and admin_name is not null));
  perform pg_temp.rec('every admin can read claims', pg_temp.c(a2, 'select count(*) from public.warranty_claims') >= 1);
  perform pg_temp.rec('the buyer cannot read claims on their own pass', coalesce(pg_temp.c(c, 'select count(*) from public.warranty_claims'), 0) = 0);
  perform pg_temp.rec('a customer cannot log a claim', pg_temp.w(c, format($q$insert into public.warranty_claims (slip_id, note) select id, 'free phone please' from public.warranty_slips where listing_id = %L$q$, lst3)) in (-1, 0));
  perform pg_temp.rec('a visitor cannot read claims', coalesce(pg_temp.c(null, 'select count(*) from public.warranty_claims'), -1) <= 0);
  perform pg_temp.rec('a claim cannot be edited', pg_temp.w(a, $q$update public.warranty_claims set note = 'x'$q$) in (-1, 0));
  perform pg_temp.rec('a claim cannot be deleted', pg_temp.w(a, 'delete from public.warranty_claims') in (-1, 0));
  perform pg_temp.rec('logging a claim shows in the activity log', exists (select 1 from public.admin_log where action = 'logged a warranty claim'));

  -- ============ 6e. store details and team settings ============
  perform pg_temp.rec('a visitor can read the store details', pg_temp.c(null, 'select count(*) from public.shop_info') = 1);
  perform pg_temp.rec('an admin can change the store details', pg_temp.w(a, $q$update public.shop_info set address = 'Unit 1', phone = '0900', hours = '{"mon":["10:00","19:00"]}', payments = '{GCash}', map_url = 'https://maps.example/x'$q$) = 1);
  perform pg_temp.rec('the change shows for a visitor', pg_temp.c(null, $q$select count(*) from public.shop_info where address = 'Unit 1'$q$) = 1);
  perform pg_temp.rec('the change is logged', exists (select 1 from public.admin_log where action = 'changed the store details'));
  perform pg_temp.rec('a customer cannot change the store details', pg_temp.w(c, $q$update public.shop_info set address = 'Hacked'$q$) in (-1, 0));
  perform pg_temp.rec('a visitor cannot change the store details', pg_temp.w(null, $q$update public.shop_info set address = 'Hacked'$q$) in (-1, 0));
  perform pg_temp.rec('nobody can add a second row', pg_temp.w(a, $q$insert into public.shop_info (id) values (true)$q$) = -1);
  perform pg_temp.rec('nobody can delete the row', pg_temp.w(a, 'delete from public.shop_info') in (-1, 0));
  perform pg_temp.rec('a map link must be https', pg_temp.w(a, $q$update public.shop_info set map_url = 'javascript:alert(1)'$q$) = -1);
  perform pg_temp.rec('hours must be an object', pg_temp.w(a, $q$update public.shop_info set hours = '[1,2]'$q$) = -1);
  perform pg_temp.rec('an admin can save the quick replies', pg_temp.w(a, $q$insert into public.team_settings (key, value) values ('quick_replies', '[["Hi","Hello {name}"]]')$q$) = 1);
  perform pg_temp.rec('another admin reads and changes them', pg_temp.c(a2, 'select count(*) from public.team_settings') = 1 and pg_temp.w(a2, $q$update public.team_settings set value = '[["Hi","Hello again"]]'$q$) = 1);
  perform pg_temp.rec('the change is stamped with the admin', exists (select 1 from public.team_settings where updated_by is not null));
  perform pg_temp.rec('a customer cannot read the team settings', coalesce(pg_temp.c(c, 'select count(*) from public.team_settings'), 0) = 0);
  perform pg_temp.rec('a customer cannot write the team settings', pg_temp.w(c, $q$update public.team_settings set value = '[]'$q$) in (-1, 0) and pg_temp.w(c, $q$insert into public.team_settings (key, value) values ('quick_replies', '[]')$q$) = -1);
  perform pg_temp.rec('a visitor cannot read the team settings', coalesce(pg_temp.c(null, 'select count(*) from public.team_settings'), -1) <= 0);
  perform pg_temp.rec('only known setting keys are allowed', pg_temp.w(a, $q$insert into public.team_settings (key, value) values ('anything', '{}')$q$) = -1);

  -- ============ 6f. roles: owner and staff ============
  n := pg_temp.w(st, format($q$insert into public.listings (id, brand, model, storage, price, condition) values (%L,'Apple','iPhone Staffed','128GB',20000,'B')$q$, lst7));
  perform pg_temp.rec('staff can add a phone', n = 1, coalesce(current_setting('t.err', true), ''));
  perform pg_temp.rec('staff can edit a phone', pg_temp.w(st, format($q$update public.listings set price = 21000 where id = %L$q$, lst7)) = 1);
  perform pg_temp.rec('staff can sell: change a phone to sold', pg_temp.w(st, format($q$update public.listings set status = 'reserved' where id = %L$q$, lst7)) = 1);
  perform pg_temp.rec('staff cannot remove a phone', pg_temp.w(st, format($q$update public.listings set removed_at = now() where id = %L$q$, lst7)) = -1, coalesce(current_setting('t.err', true), ''));
  perform pg_temp.rec('staff cannot delete a phone', pg_temp.w(st, format($q$delete from public.listings where id = %L$q$, lst7)) in (-1, 0));
  perform pg_temp.rec('an owner can remove it', pg_temp.w(a, format($q$update public.listings set removed_at = now() where id = %L$q$, lst7)) = 1);
  perform pg_temp.rec('staff can see it in the removed list but cannot restore it', pg_temp.c(st, format('select count(*) from public.listings where id = %L', lst7)) = 1
    and pg_temp.w(st, format($q$update public.listings set removed_at = null where id = %L$q$, lst7)) = -1);
  perform pg_temp.rec('staff cannot delete for good', pg_temp.c(st, 'select count(*) from (select public.purge_removed()) x') = -1);
  perform pg_temp.rec('an owner can restore it', pg_temp.w(a, format($q$update public.listings set removed_at = null where id = %L$q$, lst7)) = 1);
  perform pg_temp.rec('an owner can save a cost price', pg_temp.w(a, format($q$insert into public.listing_costs (listing_id, cost) values (%L, 15000)$q$, lst7)) = 1);
  perform pg_temp.rec('staff cannot read cost prices', pg_temp.c(st, 'select count(*) from public.listing_costs') = 0);
  perform pg_temp.rec('staff cannot write cost prices', pg_temp.w(st, format($q$insert into public.listing_costs (listing_id, cost) values (%L, 1)$q$, lst)) = -1
    and pg_temp.w(st, $q$update public.listing_costs set cost = 1$q$) in (-1, 0));
  perform pg_temp.rec('a customer cannot read cost prices', coalesce(pg_temp.c(c, 'select count(*) from public.listing_costs'), 0) = 0 and coalesce(pg_temp.c(null, 'select count(*) from public.listing_costs'), -1) <= 0);
  perform pg_temp.rec('another owner reads them', pg_temp.c(a2, 'select count(*) from public.listing_costs') = 1);
  perform pg_temp.rec('staff can still read the IMEI and note', pg_temp.c(st, format('select count(*) from public.listing_private where listing_id = %L', lst)) = 1);
  perform pg_temp.rec('staff can read the team', pg_temp.c(st, 'select count(*) from public.admin_team()') >= 3);
  perform pg_temp.rec('the team list shows roles', exists (select 1 from public.admins where user_id = st and role = 'staff'));
  perform pg_temp.rec('staff cannot add a teammate', pg_temp.w(st, $q$select public.admin_set('d@rls.test', true)$q$) = -1);
  perform pg_temp.rec('staff cannot promote themselves', pg_temp.w(st, $q$select public.admin_set('s@rls.test', true, true)$q$) = -1);
  perform pg_temp.rec('staff cannot remove an owner', pg_temp.w(st, $q$select public.admin_set('a2@rls.test', false)$q$) = -1);
  n := pg_temp.w(a, $q$select public.admin_set('d@rls.test', true)$q$);
  perform pg_temp.rec('an owner can add a staff member (the default role)', n = 1 and exists (select 1 from public.admins where user_id = d and role = 'staff'));
  n := pg_temp.w(a, $q$select public.admin_set('d@rls.test', true, true)$q$);
  perform pg_temp.rec('an owner can promote them to owner', n = 1 and exists (select 1 from public.admins where user_id = d and role = 'owner'));
  n := pg_temp.w(a, $q$select public.admin_set('d@rls.test', true, false)$q$);
  perform pg_temp.rec('an owner can make another owner staff', n = 1 and exists (select 1 from public.admins where user_id = d and role = 'staff'));
  perform pg_temp.rec('an owner cannot make themselves staff', pg_temp.w(a, $q$select public.admin_set('a@rls.test', true, false)$q$) = -1);
  perform pg_temp.rec('role changes are logged', exists (select 1 from public.admin_log where action in ('made an owner', 'made a staff member')));
  perform pg_temp.w(a, $q$select public.admin_set('d@rls.test', false)$q$);

  -- ============ 6g. two-step sign-in ============
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values (gen_random_uuid(), a2, 'rls test', 'totp', 'unverified', now(), now());
  perform pg_temp.rec('an unfinished set-up does not lock an admin out', pg_temp.c(a2, 'select count(*) from public.admins') >= 2);
  update auth.mfa_factors set status = 'verified' where user_id = a2;
  perform pg_temp.rec('with an authenticator set up, a password-only session has no admin rights', pg_temp.c(a2, 'select count(*) from public.admins') = 0);
  perform pg_temp.rec('...and cannot write the stock', pg_temp.w(a2, $q$update public.listings set price = price + 1$q$) in (-1, 0));
  perform pg_temp.rec('...and cannot read the private details', pg_temp.c(a2, 'select count(*) from public.listing_private') = 0);
  perform set_config('t.aal', 'aal2', true);
  n := pg_temp.w(a2, format($q$update public.listings set price = 21500 where id = %L$q$, lst7));
  perform pg_temp.rec('after the second step the same admin has full rights', pg_temp.c(a2, 'select count(*) from public.admins') >= 2 and n = 1);
  perform pg_temp.rec('an admin without an authenticator is not affected by that session level', pg_temp.c(a, 'select count(*) from public.admins') >= 2);
  perform set_config('t.aal', '', true);
  perform pg_temp.rec('another admin is unaffected by their colleague turning it on', pg_temp.c(a, 'select count(*) from public.admins') >= 2);
  delete from auth.mfa_factors where user_id = a2;
  perform pg_temp.rec('turning it off gives the rights back', pg_temp.c(a2, 'select count(*) from public.admins') >= 2);

  -- ============ 6h. email alert preferences ============
  n := pg_temp.w(c, format($q$insert into public.alert_prefs (user_id, email_alerts, checked_at, sent_at) values (%L, true, now() - interval '30 days', now())$q$, c));
  perform pg_temp.rec('a customer can turn email alerts on for themselves', n = 1, coalesce(current_setting('t.err', true), ''));
  perform pg_temp.rec('the job moments are set by the server, not by the customer', (select checked_at > now() - interval '1 minute' and sent_at is null from public.alert_prefs where user_id = c));
  n := pg_temp.w(c, format($q$update public.alert_prefs set sent_at = now() - interval '5 days', checked_at = now() - interval '9 days' where user_id = %L$q$, c));
  perform pg_temp.rec('...and stay that way after an update', (select checked_at > now() - interval '1 minute' and sent_at is null from public.alert_prefs where user_id = c));
  n := pg_temp.w(b, format($q$insert into public.alert_prefs (user_id, email_alerts) values (%L, true)$q$, c));
  perform pg_temp.rec('nobody can write someone else''s preferences', n in (-1, 0) or (select count(*) from public.alert_prefs where user_id = c) = 1);
  perform pg_temp.rec('preferences are private', pg_temp.c(b, 'select count(*) from public.alert_prefs') = 0 and pg_temp.c(a, 'select count(*) from public.alert_prefs') = 0 and pg_temp.c(c, 'select count(*) from public.alert_prefs') = 1);
  perform pg_temp.rec('a visitor cannot read them', coalesce(pg_temp.c(null, 'select count(*) from public.alert_prefs'), -1) <= 0);
  update public.alert_prefs set email_alerts = false where user_id = c;
  n := pg_temp.w(c, format($q$update public.alert_prefs set email_alerts = true where user_id = %L$q$, c));
  perform pg_temp.rec('turning alerts on again starts from now', (select checked_at > now() - interval '1 minute' from public.alert_prefs where user_id = c));
  update public.listings set price = price + 100 where id = lst7;
  perform pg_temp.rec('a price rise leaves no drop mark', (select price_dropped_at is null from public.listings where id = lst7));
  update public.listings set price = price - 500 where id = lst7;
  perform pg_temp.rec('a price drop is marked', (select price_dropped_at is not null from public.listings where id = lst7));
  perform pg_temp.rec('a price drop remembers the old price', (select prev_price = price + 500 from public.listings where id = lst7));
  update public.listings set price = price + 1 where id = lst7;
  perform pg_temp.rec('a later rise clears the mark', (select price_dropped_at is null and prev_price is null from public.listings where id = lst7));

  -- ============ 6i. void or return a sale ============
  perform pg_temp.w(a, format($q$insert into public.listings (id, brand, model, storage, price, condition) values (%L,'Samsung','Galaxy Void','128GB',9000,'B')$q$, lst8));
  perform pg_temp.c(a, format($q$select count(*) from (select public.issue_warranty_slip(%L, null, 'Vic', 'vic@x.test', 30, null)) x$q$, lst8));
  perform pg_temp.rec('the test sale is made and the phone is sold', (select status = 'sold' from public.listings where id = lst8));
  perform pg_temp.rec('a customer cannot void even their own sale', pg_temp.c(c, format($q$select count(*) from (select public.void_warranty_slip(id, 'mistake', null, true) from public.warranty_slips where listing_id = %L) x$q$, lst3)) = -1);
  perform pg_temp.rec('a reason is required', pg_temp.c(a, format($q$select count(*) from (select public.void_warranty_slip(id, 'because', null, true) from public.warranty_slips where listing_id = %L) x$q$, lst8)) = -1);
  perform pg_temp.rec('staff can void a sale made today', pg_temp.c(st, format($q$select count(*) from (select public.void_warranty_slip(id, 'mistake', 'wrong phone', true) from public.warranty_slips where listing_id = %L) x$q$, lst8)) = 1);
  perform pg_temp.rec('the pass is marked void with who, why and when', (select voided_at is not null and void_reason = 'mistake' and void_note = 'wrong phone' and voided_by = st and voided_by_name = 'Sam Staff' from public.warranty_slips where listing_id = lst8));
  perform pg_temp.rec('the phone is back on sale', (select status = 'active' from public.listings where id = lst8));
  perform pg_temp.rec('a void pass cannot be voided twice', pg_temp.c(a, format($q$select count(*) from (select public.void_warranty_slip(id, 'mistake', null, true) from public.warranty_slips where listing_id = %L) x$q$, lst8)) = -1);
  perform pg_temp.rec('the void is logged', exists (select 1 from public.admin_log where action = 'voided a warranty pass' and subject = 'Samsung Galaxy Void'));
  perform pg_temp.rec('no claim can be logged on a void pass', pg_temp.w(a, format($q$insert into public.warranty_claims (slip_id, note) select id, 'late claim' from public.warranty_slips where listing_id = %L$q$, lst8)) = -1);
  perform pg_temp.rec('the void marks cannot be set directly', pg_temp.w(a, $q$update public.warranty_slips set voided_at = null$q$) in (-1, 0));
  -- sold again, then an old sale: staff may not void it, an owner may
  perform pg_temp.c(a, format($q$select count(*) from (select public.issue_warranty_slip(%L, null, 'Wen', null, 30, null)) x$q$, lst8));
  update public.warranty_slips set sold_at = now() - interval '2 days' where listing_id = lst8 and voided_at is null;
  perform pg_temp.rec('staff cannot void a sale older than 24 hours', pg_temp.c(st, format($q$select count(*) from (select public.void_warranty_slip(id, 'returned', null, true) from public.warranty_slips where listing_id = %L and voided_at is null) x$q$, lst8)) = -1);
  perform pg_temp.rec('an owner can void an old sale (a return)', pg_temp.c(a2, format($q$select count(*) from (select public.void_warranty_slip(id, 'returned', 'came back', false) from public.warranty_slips where listing_id = %L and voided_at is null) x$q$, lst8)) = 1);
  perform pg_temp.rec('without "put back on sale" the phone stays sold', (select status = 'sold' from public.listings where id = lst8));
  perform pg_temp.rec('the buyer sees their own pass as void', pg_temp.c(c, format($q$select count(*) from public.warranty_slips where listing_id = %L and voided_at is not null$q$, lst3)) = 0);
  perform pg_temp.c(a, format($q$select count(*) from (select public.void_warranty_slip(id, 'refunded', null, true) from public.warranty_slips where listing_id = %L) x$q$, lst3));
  perform pg_temp.rec('a buyer with an account sees their pass is void', pg_temp.c(c, format($q$select count(*) from public.warranty_slips where listing_id = %L and voided_at is not null$q$, lst3)) = 1);

  -- ============ 6j. two-step recovery ============
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values (gen_random_uuid(), a2, 'rls recovery', 'totp', 'verified', now(), now());
  perform pg_temp.rec('recovery codes cannot be made from a password-only session', pg_temp.c(a2, 'select count(*) from (select public.mfa_make_recovery_codes()) x') = -1);
  perform pg_temp.rec('a person without an authenticator cannot make them', pg_temp.c(c, 'select count(*) from (select public.mfa_make_recovery_codes()) x') = -1);
  perform set_config('t.aal', 'aal2', true);
  perform pg_temp.as_(a2); codes := public.mfa_make_recovery_codes(); reset role;
  perform set_config('t.aal', '', true);
  perform pg_temp.rec('eight codes are made', array_length(codes, 1) = 8 and codes[1] ~ '^[A-Z2-9]{5}-[A-Z2-9]{5}$' and (select count(distinct x) from unnest(codes) x) = 8);
  perform pg_temp.rec('only hashes are stored', (select count(*) from public.mfa_recovery_codes where user_id = a2) = 8 and not exists (select 1 from public.mfa_recovery_codes where code_hash = any(codes)));
  perform pg_temp.rec('the codes table is closed to everyone', pg_temp.c(a2, 'select count(*) from public.mfa_recovery_codes') = -1 and coalesce(pg_temp.c(null, 'select count(*) from public.mfa_recovery_codes'), -1) = -1);
  perform pg_temp.rec('the person can see how many are left', pg_temp.c(a2, 'select public.mfa_recovery_left()') = 8);
  perform pg_temp.rec('a wrong code does not work', pg_temp.c(a2, $q$select (public.mfa_recover('AAAAA-BBBBB'))::int$q$) = 0);
  perform pg_temp.rec('another person cannot use these codes', pg_temp.c(c, format($q$select (public.mfa_recover(%L))::int$q$, codes[1])) = 0);
  perform pg_temp.rec('...and the code is still unused', pg_temp.c(a2, 'select public.mfa_recovery_left()') = 8);
  perform pg_temp.rec('a code (any case, no dash) turns two-step sign-in off', pg_temp.c(a2, format($q$select (public.mfa_recover(%L))::int$q$, lower(replace(codes[1], '-', '')))) = 1);
  perform pg_temp.rec('...the authenticator is gone and admin rights work on a password-only session', not exists (select 1 from auth.mfa_factors where user_id = a2) and pg_temp.c(a2, 'select count(*) from public.admins') >= 2);
  perform pg_temp.rec('...and the other codes are cleared', not exists (select 1 from public.mfa_recovery_codes where user_id = a2));
  perform pg_temp.rec('a used code does not work again', pg_temp.c(a2, format($q$select (public.mfa_recover(%L))::int$q$, codes[1])) = 0);
  perform pg_temp.rec('the recovery is logged', exists (select 1 from public.admin_log where action = 'used a recovery code' and admin_id = a2));
  -- an owner resets a teammate
  insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at) values (gen_random_uuid(), st, 'rls staff phone', 'totp', 'verified', now(), now());
  perform pg_temp.rec('the team list says who has two-step on', pg_temp.c(a, 'select count(*) from public.admin_team() where two_step') = 1);
  perform pg_temp.rec('staff cannot reset anyone', pg_temp.c(st, $q$select count(*) from (select public.admin_reset_mfa('a2@rls.test')) x$q$) = -1);
  perform pg_temp.rec('a customer cannot reset anyone', pg_temp.c(c, $q$select count(*) from (select public.admin_reset_mfa('s@rls.test')) x$q$) = -1);
  perform pg_temp.rec('an owner cannot reset themselves this way', pg_temp.c(a, $q$select count(*) from (select public.admin_reset_mfa('a@rls.test')) x$q$) = -1);
  perform pg_temp.rec('only team members can be reset', pg_temp.c(a, $q$select count(*) from (select public.admin_reset_mfa('b@rls.test')) x$q$) = -1);
  n := pg_temp.c(a, $q$select count(*) from (select public.admin_reset_mfa('s@rls.test')) x$q$);
  perform pg_temp.rec('an owner resets a staff member', n = 1 and not exists (select 1 from auth.mfa_factors where user_id = st));
  perform pg_temp.rec('the reset is logged', exists (select 1 from public.admin_log where action = 'reset two-step sign-in' and subject = 's@rls.test'));

  -- ============ 7. old peer-to-peer tables are gone ============
  perform pg_temp.rec('no reports, reviews, blocks, suspensions or audit tables remain',
    not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name in ('reports', 'reviews', 'blocks', 'suspensions', 'mod_actions', 'listing_contacts', 'moderators')));

  -- The management API truncates long error text, so report only a count plus the failures.
  s := current_setting('t.res');
  raise exception E'RLS RESULTS (rolled back): % pass, % fail\n%',
    (select count(*) from unnest(string_to_array(s, E'\n')) l where l like 'PASS%'),
    (select count(*) from unnest(string_to_array(s, E'\n')) l where l like 'FAIL%'),
    coalesce((select string_agg(l, E'\n') from unnest(string_to_array(s, E'\n')) l where l like 'FAIL%'), 'no failures');
end $t$;
