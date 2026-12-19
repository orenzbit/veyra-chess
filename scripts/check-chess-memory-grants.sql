-- For the two disposable migration-test databases. Do not grant any
-- privileges here. This test must observe the actual migration result.
begin;
do $$
declare
  suffix text;
  t regclass;
  browser_role text;
  alias_field text;
begin
  foreach suffix in array array['games','aliases','imports','provider_imports','ingest_state',
                                'decisions','plies','ply_backfill','saved_outbox'] loop
    t := format('public.%I', 'user_chess_memory_' || suffix)::regclass;
    if (select relrowsecurity from pg_class where oid = t) is not true then
      raise exception 'memory table missing row level security %', t;
    end if;
    foreach browser_role in array array['anon','authenticated'] loop
      if has_table_privilege(browser_role, t, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
         or has_any_column_privilege(browser_role, t, 'SELECT, INSERT, UPDATE, REFERENCES') then
        raise exception 'unexpected browser privilege on % for %', t, browser_role;
      end if;
    end loop;
    if not has_table_privilege('service_role', t, 'SELECT')
       or not has_table_privilege('service_role', t, 'INSERT')
       or has_table_privilege('service_role', t, 'DELETE, TRUNCATE') then
      raise exception 'incorrect server read, insert or removal rights on %', t;
    end if;
    if has_table_privilege('service_role', t, 'UPDATE') is distinct from
       (suffix not in ('aliases','decisions','plies')) then
      raise exception 'incorrect server update rights for %', t;
    end if;
  end loop;
  foreach alias_field in array array['training_eligible','provider_verified',
                                      'training_exclusion_reason','provider_context'] loop
    if not has_column_privilege('service_role', 'public.user_chess_memory_aliases', alias_field, 'UPDATE') then
      raise exception 'missing server write for alias field %', alias_field;
    end if;
  end loop;
  if has_column_privilege('service_role', 'public.user_chess_memory_aliases','user_id','UPDATE')
     or has_column_privilege('service_role', 'public.user_chess_memory_aliases','identity_key','UPDATE') then
    raise exception 'server may reassign an existing memory alias';
  end if;
end $$;
rollback;
