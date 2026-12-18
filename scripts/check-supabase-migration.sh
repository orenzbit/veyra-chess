#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
container="veyra-migration-test-$$"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --network none --name "$container" -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
ready=false
for _ in {1..60}; do
  # The image first launches a temporary Unix-socket-only server for initdb.
  # Wait for the final server inside the isolated container before using psql.
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
$ready || { echo 'Postgres did not start'; exit 1; }
psql_local() { docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U postgres "$@"; }
psql_local >/dev/null <<'SQL'
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create table auth.identities(user_id uuid,provider text);
create table auth.sessions(id uuid,not_after timestamptz);
grant usage on schema public to anon,authenticated,service_role;
SQL
psql_local < public/data/supabase-schema.sql >/dev/null
# Simulate the observed live DB: ten absent feature tables and missing server grants.
psql_local >/dev/null <<'SQL'
drop table public.user_puzzles,public.user_puzzle_state,public.puzzle_attempts,public.puzzle_rush_runs,public.puzzle_jobs,public.puzzle_game_log,public.user_chess_dna_games,public.user_chess_dna_reports,public.user_daily_streak_settings,public.user_daily_streak_events;
revoke select,insert,update,delete on public.telemetry_events,public.adaptive_signals,public.bot_overrides,public.user_profiles,public.user_consents,public.user_training_events,public.signup_access_codes from service_role;
revoke all on sequence public.telemetry_events_id_seq,public.adaptive_signals_id_seq,public.user_consents_id_seq,public.user_training_events_id_seq from service_role;
insert into public.bot_overrides(slug,payload) values ('preserve','{"keep":true}');
SQL
migration=supabase/migrations/20261116214055_restore_feature_tables_and_server_grants.sql
evo_migration=supabase/migrations/20261201183006_evolution_state_and_public_oren_bot.sql
archive_migration=supabase/migrations/20261202193000_evolution_learning_archive.sql
psql_local -1 < "$migration" >/dev/null
psql_local -1 < "$evo_migration" >/dev/null
psql_local -1 < "$archive_migration" >/dev/null
psql_local < scripts/fixtures/supabase/verify-evolution-learning-archive.sql >/dev/null
psql_local -1 < supabase/puzzle-dna-report-queue.sql >/dev/null
psql_local < scripts/fixtures/supabase/verify-puzzle-report-queue.sql >/dev/null
psql_local < scripts/fixtures/supabase/verify-feature-tables.sql >/dev/null
# Reapplying after populated tables must preserve data and tolerate existing objects.
psql_local -1 < "$migration" >/dev/null
psql_local -1 < "$evo_migration" >/dev/null
psql_local -1 < "$archive_migration" >/dev/null
psql_local >/dev/null <<'SQL'
do $$ begin
  if (select payload from public.bot_overrides where slug='preserve') <> '{"keep":true}'::jsonb then raise exception 'existing data changed'; end if;
  if (select count(*) from public.user_chess_dna_reports) <> 1 then raise exception 'new data lost'; end if;
end $$;
SQL
# Validate the full snapshot in a separate fresh database as well.
psql_local -c 'create database fresh' >/dev/null
psql_local -d fresh >/dev/null <<'SQL'
create schema auth;
create table auth.users(id uuid primary key);
create table auth.identities(user_id uuid,provider text);
create table auth.sessions(id uuid,not_after timestamptz);
grant usage on schema public to anon,authenticated,service_role;
SQL
psql_local -d fresh < public/data/supabase-schema.sql >/dev/null
psql_local -d fresh -1 < "$migration" >/dev/null
psql_local -d fresh -1 < "$evo_migration" >/dev/null
psql_local -d fresh -1 < "$archive_migration" >/dev/null
psql_local -d fresh < scripts/fixtures/supabase/verify-evolution-learning-archive.sql >/dev/null
psql_local -d fresh -1 < supabase/puzzle-dna-report-queue.sql >/dev/null
psql_local -d fresh < scripts/fixtures/supabase/verify-puzzle-report-queue.sql >/dev/null
psql_local -d fresh < scripts/fixtures/supabase/verify-feature-tables.sql >/dev/null
# Run the memory chain on both the repaired schema and a fresh install.
# These migrations own their transactions. The SQL probes roll back fixtures.
memory_migrations=(supabase/migrations/[0-9]*_chess_memory_*.sql)
for database in postgres fresh; do
  for pass in 1 2; do
    for memory_migration in "${memory_migrations[@]}"; do
      psql_local -d "$database" < "$memory_migration" >/dev/null
    done
    for probe in grants repair context; do
      psql_local -d "$database" < "scripts/check-chess-memory-$probe.sql" >/dev/null
    done
    echo "PASS private chess memory on $database, pass $pass"
  done
done
echo 'PASS: Postgres 17 migration, server writes/generated IDs, browser denial, uniqueness, reapply/data preservation and schema snapshot'
