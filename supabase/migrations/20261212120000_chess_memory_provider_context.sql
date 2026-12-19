-- Provider-confirmed context for games whose original record was a local
-- upload or a DNA analysis. Keep the source and its raw PGN immutable.
begin;
alter table public.user_chess_memory_aliases
  add column if not exists provider_context jsonb;
alter table public.user_chess_memory_aliases
  drop constraint if exists user_chess_memory_provider_context_chk;
alter table public.user_chess_memory_aliases
  add constraint user_chess_memory_provider_context_chk check (
    provider_context is null or (
      provider_verified and source in ('chesscom','lichess')
      and jsonb_typeof(provider_context) = 'object'
      and provider_context ? 'playerColor'
      and coalesce(provider_context->>'playerColor', '') in ('white','black')
      and (provider_context - array['playerColor','date','playedAt','sourceCreatedAt','timeControl','timeClass',
        'whiteRating','blackRating','sourceClocksCentiseconds','pgnClocksAfterSeconds']) = '{}'::jsonb
    )
  );
grant update (provider_context) on table public.user_chess_memory_aliases to service_role;

-- Keep the original two-argument function for cheap candidate scans.
-- Resolve context and the authoritative practice veto in the same snapshot.
create or replace function public.get_user_chess_memory_alias_flags(
  p_user_id uuid, p_identity_keys text[], p_with_context boolean
) returns table(identity_key text, provider_eligible boolean, bot_practice boolean,
                provider_context jsonb, provider_source text)
language sql stable security invoker set search_path = pg_catalog
as $$
  with aliases as (
    select a.*, (a.source in ('chesscom','lichess') and a.provider_verified and a.training_eligible) as eligible
    from public.user_chess_memory_aliases as a
    where a.user_id = p_user_id and a.identity_key = any(coalesce(p_identity_keys, array[]::text[]))
  ), flags as (
    select a.identity_key,
      bool_or(a.eligible) and count(distinct a.provider_context->>'playerColor') filter (where a.eligible) <= 1 as eligible,
      bool_or(a.training_exclusion_reason = 'bot_practice') as practice
    from aliases a group by a.identity_key
  )
  select f.identity_key, f.eligible, f.practice, ctx.provider_context, ctx.source
  from flags f left join lateral (
    select a.provider_context, a.source from aliases a
    where p_with_context and f.eligible and a.identity_key = f.identity_key
      and a.eligible and a.provider_context is not null
    order by a.source, a.source_game_id limit 1
  ) ctx on true
$$;
revoke all on function public.get_user_chess_memory_alias_flags(uuid,text[],boolean) from public, anon, authenticated;
grant execute on function public.get_user_chess_memory_alias_flags(uuid,text[],boolean) to service_role;
commit;
