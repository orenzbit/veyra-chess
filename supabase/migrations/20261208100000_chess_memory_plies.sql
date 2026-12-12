-- Durable pre-move positions for legal source games plus resumable legacy backfill.
begin;

create table if not exists public.user_chess_memory_plies (
  user_id uuid not null,
  identity_key text not null,
  ply_index integer not null,
  fen_before text not null,
  played_uci text not null,
  mover_color text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, identity_key, ply_index),
  foreign key (user_id, identity_key)
    references public.user_chess_memory_games(user_id, identity_key) on delete cascade,
  constraint user_chess_memory_plies_index_chk check (ply_index between 0 and 9999),
  constraint user_chess_memory_plies_fen_chk check (
    length(fen_before) between 10 and 200 and split_part(fen_before, ' ', 2) in ('w','b')
  ),
  constraint user_chess_memory_plies_uci_chk check (played_uci ~ '^[a-h][1-8][a-h][1-8][qrbn]?$'),
  constraint user_chess_memory_plies_color_chk check (mover_color in ('w','b'))
);
create index if not exists user_chess_memory_plies_owner_identity_idx
  on public.user_chess_memory_plies(user_id, identity_key, ply_index);

create table if not exists public.user_chess_memory_ply_backfill (
  user_id uuid primary key references auth.users(id) on delete cascade,
  cursor jsonb not null default '{}'::jsonb,
  completed boolean not null default false,
  revision bigint not null default 0,
  lease_id uuid,
  lease_until timestamptz,
  games_seen bigint not null default 0,
  games_unverified bigint not null default 0,
  last_error text,
  updated_at timestamptz not null default now(),
  constraint user_chess_memory_ply_backfill_cursor_chk check (jsonb_typeof(cursor) = 'object'),
  constraint user_chess_memory_ply_backfill_counts_chk check (revision >= 0 and games_seen >= 0 and games_unverified >= 0)
);

alter table public.user_chess_memory_plies enable row level security;
alter table public.user_chess_memory_ply_backfill enable row level security;
revoke all on table public.user_chess_memory_plies, public.user_chess_memory_ply_backfill from public, anon, authenticated, service_role;
grant select, insert on table public.user_chess_memory_plies to service_role;
grant select, insert, update on table public.user_chess_memory_ply_backfill to service_role;

create or replace function public.get_user_chess_memory_alias_flags(p_user_id uuid, p_identity_keys text[])
returns table(identity_key text, provider_eligible boolean, bot_practice boolean)
language sql stable security definer set search_path = pg_catalog, public
as $$
  select a.identity_key,
    bool_or(a.source in ('chesscom','lichess') and a.provider_verified and a.training_eligible) as provider_eligible,
    bool_or(a.training_exclusion_reason = 'bot_practice') as bot_practice
  from public.user_chess_memory_aliases as a
  where a.user_id = p_user_id and a.identity_key = any(coalesce(p_identity_keys, array[]::text[]))
  group by a.identity_key
$$;
revoke all on function public.get_user_chess_memory_alias_flags(uuid, text[]) from public, anon, authenticated;
grant execute on function public.get_user_chess_memory_alias_flags(uuid, text[]) to service_role;

commit;
