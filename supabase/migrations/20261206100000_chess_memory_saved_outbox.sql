-- Durable, owner-scoped projection work for newly saved user_games.
begin;

create table if not exists public.user_chess_memory_saved_outbox (
  user_id uuid not null references auth.users(id) on delete cascade,
  source_game_id uuid not null,
  pgn_hash text not null,
  status text not null default 'pending',
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  lease_id uuid,
  lease_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (user_id, source_game_id),
  constraint user_chess_memory_saved_outbox_hash_chk check (pgn_hash ~ '^[a-f0-9]{64}$'),
  constraint user_chess_memory_saved_outbox_status_chk check (status in ('pending','processing','completed','discarded')),
  constraint user_chess_memory_saved_outbox_attempts_chk check (attempts >= 0),
  constraint user_chess_memory_saved_outbox_lease_chk check (
    (status = 'processing') = (lease_id is not null and lease_until is not null)
    and (lease_id is null) = (lease_until is null)
  ),
  constraint user_chess_memory_saved_outbox_error_chk check (last_error is null or length(last_error) <= 200)
);
create index if not exists user_chess_memory_saved_outbox_due_idx
  on public.user_chess_memory_saved_outbox(status, available_at, created_at)
  where status in ('pending','processing');

alter table public.user_chess_memory_saved_outbox enable row level security;
revoke all on table public.user_chess_memory_saved_outbox from public, anon, authenticated, service_role;
grant select, insert, update on table public.user_chess_memory_saved_outbox to service_role;

-- The queue row is committed in the same transaction as a new saved game. The
-- scheduled worker can then recover even if the API process exits immediately.
create or replace function public.enqueue_saved_game_chess_memory_outbox()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
  insert into public.user_chess_memory_saved_outbox(user_id, source_game_id, pgn_hash)
  values (new.user_id, new.id, new.pgn_hash)
  on conflict (user_id, source_game_id) do nothing;
  return new;
end;
$function$;

drop trigger if exists user_games_chess_memory_outbox on public.user_games;
create trigger user_games_chess_memory_outbox
after insert on public.user_games
for each row execute function public.enqueue_saved_game_chess_memory_outbox();

revoke all on function public.enqueue_saved_game_chess_memory_outbox() from public, anon, authenticated;

-- Enforce the existing 500-game account cap atomically while treating an exact
-- re-save as success even after the account reaches the cap.
create or replace function public.save_user_game_with_limit(
  p_user_id uuid, p_pgn_hash text, p_pgn text, p_meta jsonb
)
returns table(outcome text, game_id uuid)
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_game_id uuid;
  v_game_count bigint;
begin
  if p_pgn_hash is null or p_pgn_hash !~ '^[a-f0-9]{64}$'
    or p_pgn is null or length(p_pgn) < 1 or octet_length(p_pgn) > 204800
    or p_meta is null or jsonb_typeof(p_meta) <> 'object' then
    raise exception 'invalid_saved_game';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 913271));

  select g.id into v_game_id
    from public.user_games as g
    where g.user_id = p_user_id and g.pgn_hash = p_pgn_hash
    limit 1;
  if found then
    insert into public.user_chess_memory_saved_outbox(user_id, source_game_id, pgn_hash)
      values (p_user_id, v_game_id, p_pgn_hash)
      on conflict (user_id, source_game_id) do nothing;
    return query select 'existing'::text, v_game_id;
    return;
  end if;

  select count(*) into v_game_count from public.user_games as g where g.user_id = p_user_id;
  if v_game_count >= 500 then
    return query select 'game_limit'::text, null::uuid;
    return;
  end if;

  insert into public.user_games(user_id, pgn_hash, pgn, meta)
    values (p_user_id, p_pgn_hash, p_pgn, p_meta)
    on conflict (user_id, pgn_hash) do nothing
    returning id into v_game_id;

  if v_game_id is null then
    select g.id into v_game_id
      from public.user_games as g
      where g.user_id = p_user_id and g.pgn_hash = p_pgn_hash
      limit 1;
  end if;
  if v_game_id is null then raise exception 'saved_game_not_confirmed'; end if;
  insert into public.user_chess_memory_saved_outbox(user_id, source_game_id, pgn_hash)
    values (p_user_id, v_game_id, p_pgn_hash)
    on conflict (user_id, source_game_id) do nothing;
  return query select 'saved'::text, v_game_id;
end;
$function$;
revoke all on function public.save_user_game_with_limit(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_user_game_with_limit(uuid, text, text, jsonb) to service_role;

commit;
