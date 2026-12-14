-- Re-evaluate pre-existing grants without deleting, rewriting or exposing
-- a saved game. A provider ID can authorize at most one game per owner.
begin;
create or replace function public.get_user_chess_memory_alias_flags(
  p_user_id uuid, p_identity_keys text[], p_with_context boolean
) returns table(identity_key text, provider_eligible boolean, bot_practice boolean,
                provider_context jsonb, provider_source text)
language sql stable security invoker set search_path = pg_catalog
as $$
  with aliases as (
    select a.*,
      (a.source in ('chesscom','lichess') and a.provider_verified and a.training_eligible) as eligible,
      -- Probe the entire owner/source key, including identities outside
      -- the requested page. This uses the existing composite primary key.
      exists (
        select 1 from public.user_chess_memory_aliases as other
        where other.user_id = a.user_id and other.source = a.source
          and other.source_game_id = a.source_game_id and other.identity_key <> a.identity_key
          and other.provider_verified and other.training_eligible
      ) as ambiguous
    from public.user_chess_memory_aliases as a
    where a.user_id = p_user_id and a.identity_key = any(coalesce(p_identity_keys, array[]::text[]))
  ), flags as (
    select a.identity_key,
      bool_or(a.eligible) and not bool_or(a.eligible and a.ambiguous)
        and count(distinct a.provider_context->>'playerColor') filter (where a.eligible) <= 1 as eligible,
      -- Verified provider aliases normally have a NULL exclusion reason.
      -- Always return a boolean so SQL and the private JS projections agree.
      bool_or(a.training_exclusion_reason is not distinct from 'bot_practice') as practice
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

-- Candidate and detail reads must agree, even for legacy conflicts.
create or replace function public.get_user_chess_memory_alias_flags(p_user_id uuid, p_identity_keys text[])
returns table(identity_key text, provider_eligible boolean, bot_practice boolean)
language sql stable security invoker set search_path = pg_catalog
as $$
  select f.identity_key, f.provider_eligible, f.bot_practice
  from public.get_user_chess_memory_alias_flags(p_user_id, p_identity_keys, false) as f
$$;
revoke all on function public.get_user_chess_memory_alias_flags(uuid,text[],boolean) from public, anon, authenticated;
revoke all on function public.get_user_chess_memory_alias_flags(uuid,text[]) from public, anon, authenticated;
grant execute on function public.get_user_chess_memory_alias_flags(uuid,text[],boolean) to service_role;
grant execute on function public.get_user_chess_memory_alias_flags(uuid,text[]) to service_role;
commit;
