-- Disposable local Supabase test only. Never apply as a migration.
begin;
do $$
declare
  signature text;
  owner_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  expected jsonb := '{"playerColor":"white","timeClass":"rapid","whiteRating":1450}'::jsonb;
  snapshot jsonb := jsonb_build_object('provider','saved','fingerprint',repeat('a',64),
                                      'pgn','[Result "*"]' || E'\n\n1. e4 e5 *');
  facts record;
begin
  foreach signature in array array['public.get_user_chess_memory_alias_flags(uuid,text[],boolean)',
                                   'public.get_user_chess_memory_alias_flags(uuid,text[])'] loop
    if has_function_privilege('anon',signature,'EXECUTE')
      or has_function_privilege('authenticated',signature,'EXECUTE')
      or not has_function_privilege('service_role',signature,'EXECUTE')
      or (select prosecdef from pg_proc where oid=signature::regprocedure) then
      raise exception 'unexpected alias context privileges';
    end if;
  end loop;
  insert into auth.users (id) values (owner_id), (other_id);
  set local role service_role;
  insert into public.user_chess_memory_games(user_id,identity_key,provider,fingerprint,game_json)
  values (owner_id,'context','saved',repeat('a',64),snapshot), (other_id,'context','saved',repeat('a',64),snapshot);
  insert into public.user_chess_memory_aliases
    (user_id,identity_key,source,source_game_id,provider_verified,training_eligible,provider_context)
  values (owner_id,'context','chesscom','fixture-a',true,true,expected),
         (other_id,'context','chesscom','fixture-a',true,true,'{"playerColor":"black"}'::jsonb);
  select * into strict facts from public.get_user_chess_memory_alias_flags(owner_id,array['context'],true);
  if facts.provider_context is distinct from expected or facts.provider_eligible is not true
    or facts.provider_source is distinct from 'chesscom' then raise exception 'incorrect owner context'; end if;
  if facts.bot_practice is not false then raise exception 'missing explicit non-practice flag'; end if;
  select * into strict facts from public.get_user_chess_memory_alias_flags(owner_id,array['context']);
  if facts.bot_practice is not false then raise exception 'missing explicit candidate non-practice flag'; end if;
  -- A legacy double grant must be visible even outside the requested page.
  -- An unverified saved link and the same provider ID on another account
  -- must not be able to disable an owner's valid source.
  insert into public.user_chess_memory_games(user_id,identity_key,provider,fingerprint,game_json)
  values (owner_id,'conflict','saved',repeat('b',64),
    snapshot || jsonb_build_object('fingerprint',repeat('b',64),'pgn','[Result "*"]' || E'\n\n1. d4 d5 *'));
  insert into public.user_chess_memory_aliases
    (user_id,identity_key,source,source_game_id,provider_verified,training_eligible)
  values (owner_id,'conflict','chesscom','fixture-a',false,false);
  select * into strict facts from public.get_user_chess_memory_alias_flags(owner_id,array['context']);
  if facts.provider_eligible is not true then raise exception 'unverified link denied a valid grant'; end if;
  update public.user_chess_memory_aliases set provider_verified=true, training_eligible=true, provider_context=expected
  where user_id=owner_id and identity_key='conflict';
  select * into strict facts from public.get_user_chess_memory_alias_flags(owner_id,array['context'],true);
  if facts.provider_eligible is not false or facts.provider_context is not null or facts.provider_source is not null then
    raise exception 'legacy double grant returned context'; end if;
  select * into strict facts from public.get_user_chess_memory_alias_flags(owner_id,array['conflict']);
  if facts.provider_eligible is not false then raise exception 'legacy double grant passed candidate scan'; end if;
  select * into strict facts from public.get_user_chess_memory_alias_flags(other_id,array['context'],true);
  if facts.provider_eligible is not true or facts.provider_context->>'playerColor' is distinct from 'black' then
    raise exception 'cross-account denial'; end if;
  update public.user_chess_memory_aliases set training_eligible=false, provider_context=null
  where user_id=owner_id and identity_key='conflict';
  select * into strict facts from public.get_user_chess_memory_alias_flags(owner_id,array['context'],true);
  if facts.provider_eligible is not true then raise exception 'single active grant did not recover'; end if;
  begin
    update public.user_chess_memory_aliases set provider_context=expected || '{"pgn":"never"}'::jsonb
    where user_id=owner_id and identity_key='context';
    raise exception 'unlisted alias field was allowed';
  exception when check_violation then null;
  end;
  begin
    insert into public.user_chess_memory_aliases
      (user_id,identity_key,source,source_game_id,provider_verified,training_eligible,provider_context)
    values (owner_id,'context','saved','local',false,false,expected);
    raise exception 'unverified context was allowed';
  exception when check_violation then null;
  end;
  insert into public.user_chess_memory_aliases
    (user_id,identity_key,source,source_game_id,provider_verified,training_eligible,provider_context)
  values (owner_id,'context','lichess','fixture-b',true,true,'{"playerColor":"black"}'::jsonb);
  select * into strict facts from public.get_user_chess_memory_alias_flags(owner_id,array['context'],true);
  if facts.provider_eligible is not false or facts.provider_context is not null then
    raise exception 'conflicting sides qualified'; end if;
  select * into strict facts from public.get_user_chess_memory_alias_flags(owner_id,array['context']);
  if facts.provider_eligible is not false then raise exception 'conflicting sides passed candidate scan'; end if;
  update public.user_chess_memory_aliases set provider_context=expected
  where user_id=owner_id and identity_key='context' and source='lichess';
  insert into public.user_chess_memory_aliases
    (user_id,identity_key,source,source_game_id,training_exclusion_reason)
  values (owner_id,'context','saved','bot','bot_practice');
  select * into strict facts from public.get_user_chess_memory_alias_flags(owner_id,array['context'],true);
  if facts.bot_practice is not true then raise exception 'bot practice veto missing'; end if;
  select * into strict facts from public.get_user_chess_memory_alias_flags(owner_id,array['context']);
  if facts.bot_practice is not true then raise exception 'candidate bot practice veto missing'; end if;
  if (select game_json from public.user_chess_memory_games where user_id=owner_id and identity_key='context') is distinct from snapshot then
    raise exception 'canonical source changed'; end if;
end;
$$;
rollback;
