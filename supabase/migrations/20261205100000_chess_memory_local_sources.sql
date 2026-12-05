-- Private aliases, saved-history/DNA backfill checkpoints, and per-move DNA decisions.
begin;

create table if not exists public.user_chess_memory_aliases (
  user_id uuid not null,
  source text not null,
  source_game_id text not null,
  identity_key text not null,
  source_url text,
  training_eligible boolean not null default false,
  provider_verified boolean not null default false,
  training_exclusion_reason text,
  created_at timestamptz not null default now(),
  primary key (user_id, source, source_game_id, identity_key),
  foreign key (user_id, identity_key)
    references public.user_chess_memory_games(user_id, identity_key) on delete cascade,
  constraint user_chess_memory_alias_source_chk check (source in ('chesscom','lichess','saved','dna')),
  constraint user_chess_memory_alias_id_chk check (length(btrim(source_game_id)) between 1 and 300),
  constraint user_chess_memory_alias_url_chk check (source_url is null or (length(source_url) <= 500 and source_url ~ '^https://'))
);
create index if not exists user_chess_memory_alias_owner_identity_idx
  on public.user_chess_memory_aliases(user_id, identity_key);
alter table public.user_chess_memory_aliases
  add column if not exists training_eligible boolean not null default false,
  add column if not exists provider_verified boolean not null default false,
  add column if not exists training_exclusion_reason text;
alter table public.user_chess_memory_aliases alter column training_eligible set default false;
alter table public.user_chess_memory_aliases drop constraint if exists user_chess_memory_aliases_pkey;
alter table public.user_chess_memory_aliases add constraint user_chess_memory_aliases_pkey
  primary key (user_id, source, source_game_id, identity_key);
alter table public.user_chess_memory_aliases drop constraint if exists user_chess_memory_alias_reason_chk;
alter table public.user_chess_memory_aliases add constraint user_chess_memory_alias_reason_chk
  check (training_exclusion_reason is null or training_exclusion_reason in ('bot_practice','unknown_player','illegal_pgn','unverified_source'));

create table if not exists public.user_chess_memory_ingest_state (
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null,
  cursor jsonb not null default '{}'::jsonb,
  completed boolean not null default false,
  revision bigint not null default 0,
  lease_id uuid,
  lease_until timestamptz,
  games_seen bigint not null default 0,
  games_added bigint not null default 0,
  games_duplicate bigint not null default 0,
  games_unverified bigint not null default 0,
  games_training_excluded bigint not null default 0,
  last_error text,
  updated_at timestamptz not null default now(),
  primary key (user_id, source),
  constraint user_chess_memory_ingest_source_chk check (source in ('saved','dna')),
  constraint user_chess_memory_ingest_cursor_chk check (jsonb_typeof(cursor) = 'object'),
  constraint user_chess_memory_ingest_counts_chk check (
    revision >= 0 and games_seen >= 0 and games_added >= 0 and games_duplicate >= 0 and
    games_unverified >= 0 and games_training_excluded >= 0
  )
);

create table if not exists public.user_chess_memory_decisions (
  user_id uuid not null,
  identity_key text not null,
  engine_version text not null,
  analysis_schema_version integer not null,
  ply_index integer not null,
  mover_color text not null,
  played_uci text not null,
  classification text not null,
  white_chance_before numeric,
  white_chance_after numeric,
  clock_seconds numeric,
  cp_loss numeric,
  created_at timestamptz not null default now(),
  primary key (user_id, identity_key, engine_version, analysis_schema_version, ply_index),
  foreign key (user_id, identity_key)
    references public.user_chess_memory_games(user_id, identity_key) on delete cascade,
  constraint user_chess_memory_decision_version_chk check (length(engine_version) between 1 and 100 and analysis_schema_version > 0),
  constraint user_chess_memory_decision_ply_chk check (ply_index between 0 and 2999),
  constraint user_chess_memory_decision_color_chk check (mover_color in ('w','b')),
  constraint user_chess_memory_decision_uci_chk check (played_uci ~ '^[a-h][1-8][a-h][1-8][qrbn]?$'),
  constraint user_chess_memory_decision_class_chk check (length(btrim(classification)) between 1 and 32),
  constraint user_chess_memory_decision_chance_chk check (
    (white_chance_before is null or white_chance_before between 0 and 100) and
    (white_chance_after is null or white_chance_after between 0 and 100)
  ),
  constraint user_chess_memory_decision_clock_chk check (clock_seconds is null or clock_seconds >= 0),
  constraint user_chess_memory_decision_cp_chk check (cp_loss is null or cp_loss between 0 and 1000)
);
create index if not exists user_chess_memory_decisions_owner_game_idx
  on public.user_chess_memory_decisions(user_id, identity_key, ply_index);

alter table public.user_chess_memory_aliases enable row level security;
alter table public.user_chess_memory_ingest_state enable row level security;
alter table public.user_chess_memory_decisions enable row level security;
revoke all on table public.user_chess_memory_aliases, public.user_chess_memory_ingest_state,
  public.user_chess_memory_decisions from public, anon, authenticated, service_role;
grant select, insert on table public.user_chess_memory_aliases to service_role;
grant update (training_eligible, provider_verified, training_exclusion_reason) on table public.user_chess_memory_aliases to service_role;
grant select, insert, update on table public.user_chess_memory_ingest_state to service_role;
grant select, insert on table public.user_chess_memory_decisions to service_role;

commit;
