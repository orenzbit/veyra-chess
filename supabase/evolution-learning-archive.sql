-- Proposed additive storage setup. Apply only after review, before deploying the new API.
-- No backfill deletes or modifies DNA reports. Legacy learnedGames migrate on a confirmed scan.
create table if not exists public.user_evolution_learning_games (
  user_id uuid not null references auth.users(id) on delete cascade,
  fingerprint text not null check (length(fingerprint) between 1 and 256),
  game_json jsonb not null check (jsonb_typeof(game_json) = 'object' and game_json->>'fingerprint' = fingerprint and length(game_json->>'pgn') > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, fingerprint)
);
alter table public.user_evolution_learning_games enable row level security;
revoke all on table public.user_evolution_learning_games from public, anon, authenticated, service_role;
grant select, insert on table public.user_evolution_learning_games to service_role;
