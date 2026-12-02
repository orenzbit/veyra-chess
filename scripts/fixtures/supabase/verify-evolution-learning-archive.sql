begin;
insert into auth.users(id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
set local role service_role;
insert into public.user_evolution_learning_games(user_id,fingerprint,game_json)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'game-'||i, jsonb_build_object('fingerprint','game-'||i,'pgn','1. e4 e5 2. Nf3 Nc6','playerColor','white') from generate_series(1,500) i;
insert into public.user_evolution_learning_games(user_id,fingerprint,game_json)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','game-1','{"fingerprint":"game-1","pgn":"duplicate"}') on conflict do nothing;
do $$ begin
  if (select count(*) from public.user_evolution_learning_games) <> 500 then raise exception 'archive lost or duplicated games'; end if;
  if (select game_json->>'pgn' from public.user_evolution_learning_games where fingerprint='game-1') <> '1. e4 e5 2. Nf3 Nc6' then raise exception 'duplicate overwrote original'; end if;
end $$;
reset role;
do $$ begin
  if has_table_privilege('anon','public.user_evolution_learning_games','SELECT') or has_table_privilege('authenticated','public.user_evolution_learning_games','INSERT') or has_table_privilege('service_role','public.user_evolution_learning_games','DELETE') then raise exception 'unexpected archive grant'; end if;
  if not (select relrowsecurity from pg_class where oid='public.user_evolution_learning_games'::regclass) then raise exception 'RLS disabled'; end if;
end $$;
rollback;
