#!/usr/bin/env bash
# Restore drill: proves a backup can bring the store back. Needs docker, psql, openssl, node.
#   BACKUP_PASSPHRASE=... tools/drill.sh backup-DATE.tar.gz.enc
# 1. checks the archive (counts, links, photos)  2. starts a throw-away empty Postgres and builds the schema from the
# migrations on it  3. runs the whole security test suite on that blank database  4. restores the archive into it
# 5. checks the restored data (counts, the public can read the board, the owner is an owner).  Then the database is deleted.
set -euo pipefail
cd "$(dirname "$0")/.."
ARCHIVE="${1:?usage: tools/drill.sh <backup.tar.gz.enc>}"
case "$ARCHIVE" in *.enc) : "${BACKUP_PASSPHRASE:?set BACKUP_PASSPHRASE}";; esac
say() { printf '\n== %s\n' "$*"; }

say "1. check the archive"
node tools/restore.mjs "$ARCHIVE" --verify

say "2. empty database + schema from the migrations"
NAME="tt-drill-$$"; PORT=$((54000 + RANDOM % 900))
docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=drill -p "127.0.0.1:$PORT:5432" postgres:17-alpine >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
URL="postgresql://postgres:drill@127.0.0.1:$PORT/postgres"
for i in $(seq 1 60); do psql -X -q "$URL" -c 'select 1' >/dev/null 2>&1 && break; sleep 1; done
sleep 2; psql -X -q "$URL" -c 'select 1' >/dev/null
Q() { psql -X -q -A -t -v ON_ERROR_STOP=1 "$URL" "$@"; }
Q -f tools/drill/stubs.sql
for f in supabase/migrations/*.sql; do Q -f "$f" >/dev/null || { echo "migration failed: $f"; exit 1; }; done
echo "$(ls supabase/migrations | wc -l) migrations applied to a blank database"

say "3. the security test suite on the blank database"
OUT=$(psql -X -q -A -t "$URL" -f tests/rls.sql 2>&1 || true)
RES=$(printf '%s\n' "$OUT" | grep -o 'RLS RESULTS[^,]*, [0-9]* fail' | head -1 || true)
echo "${RES:-no result line found}"
printf '%s\n' "$OUT" | grep '^FAIL' || true
printf '%s' "$RES" | grep -q ', 0 fail' || { echo "the test suite failed on the blank database"; exit 1; }

say "4. restore the archive"
node tools/restore.mjs "$ARCHIVE" --db "$URL"

say "5. the restored store works"
LISTED=$(Q -c "select count(*) from public.listings where removed_at is null")
SEEN=$(Q -c "begin; set local role anon; select count(*) from public.listings; commit;" | head -1)
[ "$LISTED" = "$SEEN" ] || { echo "a visitor sees $SEEN phones but $LISTED are on sale"; exit 1; }
echo "a visitor can read the $SEEN phones on the board"
OWNER=$(Q -c "select user_id from public.admins where role = 'owner' limit 1")
IS=$(Q -c "begin; select set_config('request.jwt.claims', json_build_object('sub', '$OWNER', 'role', 'authenticated')::text, true); set local role authenticated; select public.is_owner(); commit;" | tail -1)
[ "$IS" = "t" ] || { echo "the restored owner is not an owner (got '$IS')"; exit 1; }
echo "the restored owner is an owner"
MAXM=$(Q -c "select coalesce(max(id), 0) from public.messages")
if [ "$MAXM" != "0" ]; then
  NEWID=$(Q -c "begin; set local session_replication_role = replica; insert into public.messages (thread_id, sender_id, body) select thread_id, sender_id, 'drill' from public.messages limit 1 returning id; rollback;" | head -1)
  [ "$NEWID" -gt "$MAXM" ] || { echo "a new message would get id $NEWID, but id $MAXM already exists"; exit 1; }
  echo "a new message gets id $NEWID, after the restored ones (up to $MAXM)"
fi
printf '\nRESTORE DRILL PASSED\n'
