#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
container="veyra-ai-schema-test-$$"
trap 'docker rm -f "$container" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$container" -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 >/dev/null
ready=false
for _ in {1..60}; do
  if docker exec "$container" pg_isready -U postgres >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
$ready || { echo 'Postgres 17 did not start'; exit 1; }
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
psql_local -1 < supabase/migrations/20261205210000_ai_connections_and_settings.sql >/dev/null
psql_local < scripts/fixtures/supabase/verify-ai-connections.sql >/dev/null
psql_local -1 < supabase/migrations/20261205220000_ai_chat_memory_and_usage.sql >/dev/null
psql_local < scripts/fixtures/supabase/verify-ai-chat-memory.sql >/dev/null
# Reapply both migrations to confirm idempotent DDL.
psql_local -1 < supabase/migrations/20261205210000_ai_connections_and_settings.sql >/dev/null
psql_local -1 < supabase/migrations/20261205220000_ai_chat_memory_and_usage.sql >/dev/null
psql_local < scripts/fixtures/supabase/verify-ai-connections.sql >/dev/null
psql_local < scripts/fixtures/supabase/verify-ai-chat-memory.sql >/dev/null
echo 'PASS: AI connection, chat, memory, consent, quota, concurrency, RLS, grants and ownership migrations'
