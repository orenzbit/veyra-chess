-- Run with the scratch database owner in a disposable local Supabase schema.
-- All data is synthetic. Roll back the entire test including the user fixtures.
begin;

do $$
declare
  signature text := 'public.repair_user_chess_memory_validation(uuid,text,jsonb,text,integer)';
  owner_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  snapshot jsonb := jsonb_build_object('provider', 'saved', 'fingerprint', repeat('b', 64),
    'pgn', '[Result "*"]' || E'\n\n1. e4 e5 *', 'legalPgn', false, 'plyCount', null,
    'plyFactsStatus', 'invalid', 'trainingEligible', false, 'retained', 'original');
  result jsonb;
begin
  if has_function_privilege('anon', signature, 'EXECUTE')
    or has_function_privilege('authenticated', signature, 'EXECUTE')
    or not has_function_privilege('service_role', signature, 'EXECUTE')
    or (select prosecdef from pg_proc where oid = signature::regprocedure) then
    raise exception 'unexpected repair privileges';
  end if;
  insert into auth.users(id) values (owner_id), (other_id);
  set local role service_role;
  insert into public.user_chess_memory_games(user_id,identity_key,provider,fingerprint,game_json)
    values (owner_id,'repair','saved',repeat('b',64),snapshot), (other_id,'repair','saved',repeat('b',64),snapshot);
  insert into public.user_chess_memory_plies(user_id,identity_key,ply_index,fen_before,played_uci,mover_color)
    values (owner_id,'repair',0,'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1','e2e4','w'),
           (other_id,'repair',1,'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1','e7e5','b');
  if public.repair_user_chess_memory_validation(owner_id,'repair',snapshot,'ready',2)
    or public.repair_user_chess_memory_validation(other_id,'repair',snapshot,'ready',1)
    or public.repair_user_chess_memory_validation(owner_id,'repair',snapshot,'invalid',1)
    or public.repair_user_chess_memory_validation(owner_id,'repair',snapshot,'ready',null)
    or public.repair_user_chess_memory_validation(owner_id,'repair',snapshot,null,null) then
    raise exception 'invalid state or partial projection was certified';
  end if;
  insert into public.user_chess_memory_plies(user_id,identity_key,ply_index,fen_before,played_uci,mover_color)
    values (owner_id,'repair',1,'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1','e7e5','b');
  if public.repair_user_chess_memory_validation(owner_id,'repair',snapshot,'ready',1)
    or public.repair_user_chess_memory_validation(owner_id,'repair',snapshot || '{"retained":"changed"}','ready',2)
    or not public.repair_user_chess_memory_validation(owner_id,'repair',snapshot,'ready',2)
    or public.repair_user_chess_memory_validation(owner_id,'repair',snapshot,'invalid',null) then
    raise exception 'count, compare-and-set, or stale writer guard failed';
  end if;
  select game_json into strict result from public.user_chess_memory_games where user_id=owner_id and identity_key='repair';
  if result is distinct from (snapshot || '{"legalPgn":true,"plyCount":2,"plyFactsStatus":"ready","memoryPgnValidation":{"version":1,"legal":true}}'::jsonb)
    or (select game_json from public.user_chess_memory_games where user_id=other_id and identity_key='repair') is distinct from snapshot then
    raise exception 'repair changed unrelated metadata or another owner';
  end if;
end;
$$;

rollback;
