-- Apply only after the memory plies migration. The caller has replayed the
-- archived PGN and checked the immutable normalized rows against that replay.
begin;
create or replace function public.repair_user_chess_memory_validation(
  p_user_id uuid, p_identity_key text, p_expected jsonb, p_status text, p_ply_count integer
) returns boolean
language plpgsql security invoker set search_path = pg_catalog
as $$
begin
  if p_status is null or p_status not in ('ready', 'invalid', 'unsupported_variant')
     or (p_status = 'ready' and (p_ply_count is null or p_ply_count not between 1 and 10000))
     or (p_status <> 'ready' and p_ply_count is not null) then
    return false;
  end if;
  -- The composite PK guarantees distinct indices. The range and count
  -- together reject missing, extra or out-of-order source projections.
  update public.user_chess_memory_games as g
  set game_json = g.game_json || jsonb_build_object(
    'legalPgn', p_status <> 'invalid',
    'plyCount', p_ply_count,
    'plyFactsStatus', p_status,
    'memoryPgnValidation', jsonb_build_object('version', 1, 'legal', p_status <> 'invalid')
  )
  where g.user_id = p_user_id and g.identity_key = p_identity_key
    and g.game_json = p_expected
    and (p_status <> 'ready' or (
      lower(btrim(coalesce(g.game_json->>'variant', 'standard'))) = 'standard'
      and (select count(*) = p_ply_count and min(ply_index) = 0 and max(ply_index) = p_ply_count - 1
           from public.user_chess_memory_plies as p
           where p.user_id = g.user_id and p.identity_key = g.identity_key)
    ));
  return found;
end;
$$;
revoke all on function public.repair_user_chess_memory_validation(uuid, text, jsonb, text, integer) from public, anon, authenticated;
grant execute on function public.repair_user_chess_memory_validation(uuid, text, jsonb, text, integer) to service_role;
commit;
