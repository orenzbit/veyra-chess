#!/usr/bin/env bash
# Real multi-connection races on a throwaway local PostgreSQL cluster (Unix socket only, no TCP).
# Needs the PostgreSQL server binaries; set PGBIN if they are elsewhere. Must not run as root.
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"
dir="$(mktemp -d)"
trap '"$PGBIN/pg_ctl" -D "$dir/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
"$PGBIN/initdb" -D "$dir/data" -U postgres -A trust >/dev/null
"$PGBIN/pg_ctl" -D "$dir/data" -o "-k $dir -c listen_addresses=''" -l "$dir/log" -w start >/dev/null
q() { "$PGBIN/psql" -X -At -v ON_ERROR_STOP=1 -h "$dir" -U postgres "$@"; }
q >/dev/null <<'SQL'
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create table auth.users(id uuid primary key);
SQL
q < supabase/proposals/bot-version-archive.sql >/dev/null
for round in 1 2 3 4 5; do
  u="00000000-0000-0000-0000-00000000000$round"; h=$(printf 'a%.0s' {1..64})
  q -c "insert into auth.users values ('$u')" >/dev/null
  # Eight identical first writes: one insert, seven idempotent repeats.
  out=$(for i in {1..8}; do q -c "select public.bot_archive_insert('$u','v1','t','$h','{}')" & done; wait)
  [ "$(grep -c inserted <<<"$out")" = 1 ] && [ "$(grep -c identical <<<"$out")" = 7 ] || { echo "insert race failed: $out"; exit 1; }
  q -c "select public.bot_archive_insert('$u','v2','t2','$h','{}')" -c "select public.bot_archive_transition('$u',2,'approved','v1','t')" -c "select public.bot_archive_transition('$u',3,'approved','v2','t')" >/dev/null
  # Eight activations from the same revision: exactly one commits.
  out=$(for i in {1..8}; do q -c "select public.bot_archive_transition('$u',4,'activated','v$((i%2+1))','t')" & done; wait)
  [ "$(grep -c '^t$' <<<"$out")" = 1 ] || { echo "activation race failed: $out"; exit 1; }
  [ "$(q -c "select revision || ':' || (select count(*) from public.bot_archive_events where user_id='$u') from public.bot_archive_state where user_id='$u'")" = "5:5" ] || { echo 'audit mismatch'; exit 1; }
  echo "PASS concurrency round $round"
done
