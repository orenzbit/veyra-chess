-- Run against an isolated Postgres 17 database after the AI connection migration.
DO $$
DECLARE
  owner_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  owner_b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  connection_a uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  selected uuid;
BEGIN
  INSERT INTO auth.users(id) VALUES (owner_a), (owner_b) ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.ai_connections (
    id, user_id, display_name, adapter_id, base_url, model_id,
    api_key_ciphertext, api_key_iv, api_key_tag, encryption_version, status
  ) VALUES (
    connection_a, owner_a, 'Test provider', 'openai-compatible-chat-completions',
    'https://api.provider.com/v1', 'fixture-model',
    'ciphertext-fixture', 'abcdefghijklmnop', 'abcdefghijklmnopqrstuv', 1, 'untested'
  );

  INSERT INTO public.ai_settings(user_id, selected_connection_id)
  VALUES (owner_a, connection_a)
  ON CONFLICT (user_id) DO UPDATE SET selected_connection_id = EXCLUDED.selected_connection_id;

  SELECT selected_connection_id INTO selected
  FROM public.ai_settings WHERE user_id = owner_a;
  IF selected IS DISTINCT FROM connection_a THEN
    RAISE EXCEPTION 'owner A could not select their own connection';
  END IF;

  BEGIN
    INSERT INTO public.ai_settings(user_id, selected_connection_id)
    VALUES (owner_b, connection_a);
    RAISE EXCEPTION 'cross-owner selected connection was accepted';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  DELETE FROM public.ai_connections WHERE id = connection_a AND user_id = owner_a;
  SELECT selected_connection_id INTO selected
  FROM public.ai_settings WHERE user_id = owner_a;
  IF selected IS NOT NULL THEN
    RAISE EXCEPTION 'deleting a connection did not clear the selected connection';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_connections'::regclass) THEN
    RAISE EXCEPTION 'RLS is not enabled on ai_connections';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_settings'::regclass) THEN
    RAISE EXCEPTION 'RLS is not enabled on ai_settings';
  END IF;
  IF has_table_privilege('anon', 'public.ai_connections', 'SELECT') THEN
    RAISE EXCEPTION 'anon unexpectedly has SELECT on ai_connections';
  END IF;
  IF has_table_privilege('authenticated', 'public.ai_connections', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated unexpectedly has SELECT on ai_connections';
  END IF;
  IF has_table_privilege('anon', 'public.ai_settings', 'SELECT') THEN
    RAISE EXCEPTION 'anon unexpectedly has SELECT on ai_settings';
  END IF;
  IF has_table_privilege('authenticated', 'public.ai_settings', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated unexpectedly has SELECT on ai_settings';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.ai_connections', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'service_role is missing connection table privileges';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.ai_settings', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'service_role is missing settings table privileges';
  END IF;
  IF has_function_privilege('anon', 'public.enforce_ai_connection_limit()', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon unexpectedly has trigger function execution';
  END IF;
  IF has_function_privilege('authenticated', 'public.enforce_ai_connection_limit()', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated unexpectedly has trigger function execution';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.enforce_ai_connection_limit()', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role is missing trigger function execution';
  END IF;

  INSERT INTO public.ai_connections (
    user_id, display_name, adapter_id, base_url, model_id,
    api_key_ciphertext, api_key_iv, api_key_tag, encryption_version, status
  )
  SELECT owner_b, 'Cap test ' || n, 'openai-compatible-chat-completions',
    'https://api.provider.com/v1', 'fixture-model',
    'ciphertext-fixture', 'abcdefghijklmnop', 'abcdefghijklmnopqrstuv', 1, 'untested'
  FROM generate_series(1, 10) AS n;

  BEGIN
    INSERT INTO public.ai_connections (
      user_id, display_name, adapter_id, base_url, model_id,
      api_key_ciphertext, api_key_iv, api_key_tag, encryption_version, status
    ) VALUES (
      owner_b, 'Cap overflow', 'openai-compatible-chat-completions',
      'https://api.provider.com/v1', 'fixture-model',
      'ciphertext-fixture', 'abcdefghijklmnop', 'abcdefghijklmnopqrstuv', 1, 'untested'
    );
    RAISE EXCEPTION 'more than ten connections were accepted for one user';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  DELETE FROM public.ai_connections WHERE user_id = owner_b;
END $$;
