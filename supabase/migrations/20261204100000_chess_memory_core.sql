-- Long-lived, private source games for Chess Memory. No browser table access.
begin;

create table if not exists public.user_chess_memory_games (
  user_id uuid not null references auth.users(id) on delete cascade,
  identity_key text not null,
  provider text not null,
  source_game_id text,
  fingerprint text not null,
  import_batch_key text,
  game_json jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, identity_key),
  constraint user_chess_memory_games_provider_chk check (provider in ('chesscom','lichess','saved','dna')),
  constraint user_chess_memory_games_identity_chk check (length(identity_key) between 1 and 300),
  constraint user_chess_memory_games_fingerprint_chk check (fingerprint ~ '^[a-f0-9]{64}$'),
  constraint user_chess_memory_games_batch_key_chk check (import_batch_key is null or import_batch_key ~ '^[a-f0-9]{64}$'),
  constraint user_chess_memory_games_json_chk check ((
    jsonb_typeof(game_json) = 'object'
    and game_json ? 'pgn'
    and jsonb_typeof(game_json->'pgn') = 'string'
    and length(btrim(game_json->>'pgn')) > 10
    and game_json ? 'provider'
    and game_json->>'provider' = provider
    and game_json ? 'fingerprint'
    and game_json->>'fingerprint' = fingerprint
  ) is true)
);

create unique index if not exists user_chess_memory_games_source_id_idx
  on public.user_chess_memory_games(user_id, provider, source_game_id)
  where source_game_id is not null;
create index if not exists user_chess_memory_games_fingerprint_idx
  on public.user_chess_memory_games(user_id, fingerprint);
create index if not exists user_chess_memory_games_date_idx
  on public.user_chess_memory_games(user_id, (game_json->>'playedAt') desc nulls last);

create table if not exists public.user_chess_memory_imports (
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  cursor jsonb not null default '{}'::jsonb,
  completed boolean not null default false,
  revision bigint not null default 0,
  lease_id uuid,
  lease_until timestamptz,
  games_seen bigint not null default 0,
  games_added bigint not null default 0,
  games_duplicate bigint not null default 0,
  games_unverified bigint not null default 0,
  last_error text,
  updated_at timestamptz not null default now(),
  primary key (user_id, username),
  constraint user_chess_memory_import_username_chk check (username ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$' and username !~ '\.\.'),
  constraint user_chess_memory_import_cursor_chk check (jsonb_typeof(cursor) = 'object'),
  constraint user_chess_memory_import_counts_chk check (revision >= 0 and games_seen >= 0 and games_added >= 0 and games_duplicate >= 0 and games_unverified >= 0)
);
create index if not exists user_chess_memory_imports_owner_idx on public.user_chess_memory_imports(user_id, updated_at desc);

alter table public.user_chess_memory_games enable row level security;
alter table public.user_chess_memory_imports enable row level security;
revoke all on table public.user_chess_memory_games, public.user_chess_memory_imports from public, anon, authenticated, service_role;
grant select, insert, update on table public.user_chess_memory_games, public.user_chess_memory_imports to service_role;

commit;
