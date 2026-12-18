-- Provider-specific Lichess history cursor; kept separate from Chess.com state.
begin;

create table if not exists public.user_chess_memory_provider_imports (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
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
  primary key (user_id, provider, username),
  constraint user_chess_memory_provider_import_provider_chk check (provider = 'lichess'),
  constraint user_chess_memory_provider_import_username_chk check (username ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$' and username !~ '\.\.'),
  constraint user_chess_memory_provider_import_cursor_chk check (jsonb_typeof(cursor) = 'object'),
  constraint user_chess_memory_provider_import_counts_chk check (
    revision >= 0 and games_seen >= 0 and games_added >= 0 and games_duplicate >= 0 and games_unverified >= 0
  )
);
create index if not exists user_chess_memory_provider_import_owner_idx
  on public.user_chess_memory_provider_imports(user_id, provider, updated_at desc);

alter table public.user_chess_memory_provider_imports enable row level security;
revoke all on table public.user_chess_memory_provider_imports from public, anon, authenticated, service_role;
grant select, insert, update on table public.user_chess_memory_provider_imports to service_role;

commit;
