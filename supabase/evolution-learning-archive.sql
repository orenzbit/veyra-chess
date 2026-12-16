-- Standalone equivalent of migrations/20261202193000_evolution_learning_archive.sql.
-- Prefer the formal migration for deployments. No backfill deletes or modifies DNA reports.
begin;
create table if not exists public.user_evolution_learning_games (
  user_id uuid not null references auth.users(id) on delete cascade,
  fingerprint text not null,
  game_json jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, fingerprint)
);
alter table public.user_evolution_learning_games
  drop constraint if exists user_evolution_learning_games_fingerprint_check,
  drop constraint if exists user_evolution_learning_games_game_json_check,
  drop constraint if exists fingerprint_check,
  drop constraint if exists game_json_check;
alter table public.user_evolution_learning_games
  add constraint user_evolution_learning_games_fingerprint_check
    check (length(btrim(fingerprint)) between 1 and 256 and fingerprint !~ '[[:cntrl:]]') not valid,
  add constraint user_evolution_learning_games_game_json_check
    check ((jsonb_typeof(game_json) = 'object' and game_json ? 'fingerprint' and game_json->>'fingerprint' = fingerprint
      and game_json ? 'pgn' and jsonb_typeof(game_json->'pgn') = 'string' and length(btrim(game_json->>'pgn')) > 10
      and game_json ? 'playerColor' and game_json->>'playerColor' in ('white','black')) is true) not valid;
alter table public.user_evolution_learning_games
  validate constraint user_evolution_learning_games_fingerprint_check,
  validate constraint user_evolution_learning_games_game_json_check;
alter table public.user_evolution_learning_games enable row level security;
revoke all on table public.user_evolution_learning_games from public, anon, authenticated, service_role;
grant select, insert on table public.user_evolution_learning_games to service_role;
commit;
