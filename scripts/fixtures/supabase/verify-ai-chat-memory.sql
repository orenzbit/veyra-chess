-- Run after the AI connection manager and AI chat/memory migrations.
DO $ai_chat_test$
DECLARE
  owner_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  owner_b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  conversation_a uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  request_a uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  request_b uuid := 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  result_code text;
  consent_value boolean;
  usage_row record;
BEGIN
  INSERT INTO auth.users(id) VALUES (owner_a), (owner_b) ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.ai_settings(user_id) VALUES (owner_a)
  ON CONFLICT (user_id) DO NOTHING;
  SELECT provider_consent INTO consent_value
  FROM public.ai_settings WHERE user_id = owner_a;
  IF consent_value IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'provider consent must default to false';
  END IF;

  INSERT INTO public.ai_connections (
    id, user_id, display_name, adapter_id, base_url, model_id,
    api_key_ciphertext, api_key_iv, api_key_tag, encryption_version, status
  ) VALUES (
    '11111111-1111-4111-8111-111111111111', owner_a, 'Consent binding fixture',
    'openai-compatible-chat-completions', 'https://api.provider.com/v1', 'fixture-model',
    'ciphertext-fixture', 'abcdefghijklmnop', 'abcdefghijklmnopqrstuv', 1, 'connected'
  );

  UPDATE public.ai_settings
  SET selected_connection_id = '11111111-1111-4111-8111-111111111111',
      provider_consent = true,
      provider_consent_connection_id = '11111111-1111-4111-8111-111111111111',
      provider_consent_at = now()
  WHERE user_id = owner_a;

  BEGIN
    INSERT INTO public.ai_settings(user_id, provider_consent_connection_id)
    VALUES (owner_b, '11111111-1111-4111-8111-111111111111');
    RAISE EXCEPTION 'a user bound provider consent to another user connection';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  DELETE FROM public.ai_connections
  WHERE id = '11111111-1111-4111-8111-111111111111' AND user_id = owner_a;

  IF EXISTS (
    SELECT 1 FROM public.ai_settings
    WHERE user_id = owner_a
      AND (selected_connection_id IS NOT NULL OR provider_consent_connection_id IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'deleting a provider did not clear selected/consented provider references';
  END IF;

  INSERT INTO public.ai_conversations(id, user_id, title)
  VALUES (conversation_a, owner_a, 'Private chess conversation')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.ai_messages(user_id, conversation_id, role, content)
  VALUES (owner_a, conversation_a, 'user', 'Explain this position');

  BEGIN
    INSERT INTO public.ai_messages(user_id, conversation_id, role, content)
    VALUES (owner_b, conversation_a, 'user', 'Cross-account access attempt');
    RAISE EXCEPTION 'a user inserted a message into another user conversation';
  EXCEPTION WHEN foreign_key_violation THEN
    NULL;
  END;

  INSERT INTO public.ai_memory_notes(user_id, notes)
  VALUES (owner_a, 'Prefers short explanations')
  ON CONFLICT (user_id) DO UPDATE SET notes = EXCLUDED.notes;

  DELETE FROM public.ai_usage_daily WHERE user_id IN (owner_a, owner_b);
  DELETE FROM public.ai_request_leases WHERE user_id IN (owner_a, owner_b);

  result_code := public.reserve_ai_request(owner_a, request_a, 1, 1);
  IF result_code <> 'reserved' THEN
    RAISE EXCEPTION 'first request should reserve, got %', result_code;
  END IF;

  result_code := public.reserve_ai_request(owner_a, request_b, 1, 1);
  IF result_code <> 'parallel_limit' THEN
    RAISE EXCEPTION 'parallel request limit should block second request, got %', result_code;
  END IF;

  IF NOT public.complete_ai_request(owner_a, request_a, 24, 7) THEN
    RAISE EXCEPTION 'request completion should update usage and release lease';
  END IF;

  SELECT request_count, input_tokens, output_tokens INTO usage_row
  FROM public.ai_usage_daily
  WHERE user_id = owner_a AND usage_date = (now() at time zone 'utc')::date;
  IF usage_row.request_count <> 1 OR usage_row.input_tokens <> 24 OR usage_row.output_tokens <> 7 THEN
    RAISE EXCEPTION 'daily usage counters were not updated correctly';
  END IF;

  result_code := public.reserve_ai_request(owner_a, request_b, 1, 1);
  IF result_code <> 'daily_limit' THEN
    RAISE EXCEPTION 'daily quota should block the next request, got %', result_code;
  END IF;

  IF public.reserve_ai_request(owner_b, request_b, 5, 1) <> 'reserved' THEN
    RAISE EXCEPTION 'a separate user should have an independent quota';
  END IF;
  IF NOT public.release_ai_request(owner_b, request_b) THEN
    RAISE EXCEPTION 'release should remove the reserved lease';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ai_request_leases WHERE request_id = request_b) THEN
    RAISE EXCEPTION 'released request lease still exists';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_conversations'::regclass) OR
     NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_messages'::regclass) OR
     NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_memory_notes'::regclass) OR
     NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_usage_daily'::regclass) OR
     NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.ai_request_leases'::regclass) THEN
    RAISE EXCEPTION 'RLS must be enabled on every AI chat/memory/usage table';
  END IF;

  IF has_table_privilege('anon', 'public.ai_conversations', 'SELECT') OR
     has_table_privilege('authenticated', 'public.ai_conversations', 'SELECT') OR
     has_table_privilege('anon', 'public.ai_messages', 'SELECT') OR
     has_table_privilege('authenticated', 'public.ai_messages', 'SELECT') OR
     has_table_privilege('anon', 'public.ai_memory_notes', 'SELECT') OR
     has_table_privilege('authenticated', 'public.ai_memory_notes', 'SELECT') OR
     has_table_privilege('anon', 'public.ai_usage_daily', 'SELECT') OR
     has_table_privilege('authenticated', 'public.ai_usage_daily', 'SELECT') OR
     has_table_privilege('anon', 'public.ai_request_leases', 'SELECT') OR
     has_table_privilege('authenticated', 'public.ai_request_leases', 'SELECT') THEN
    RAISE EXCEPTION 'browser roles unexpectedly have access to private AI tables';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.ai_conversations', 'SELECT,INSERT,UPDATE,DELETE') OR
     NOT has_table_privilege('service_role', 'public.ai_messages', 'SELECT,INSERT,UPDATE,DELETE') OR
     NOT has_table_privilege('service_role', 'public.ai_memory_notes', 'SELECT,INSERT,UPDATE,DELETE') OR
     NOT has_table_privilege('service_role', 'public.ai_usage_daily', 'SELECT,INSERT,UPDATE,DELETE') OR
     NOT has_table_privilege('service_role', 'public.ai_request_leases', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'service_role is missing private AI table privileges';
  END IF;

  IF has_function_privilege('anon', 'public.reserve_ai_request(uuid,uuid,integer,integer)', 'EXECUTE') OR
     has_function_privilege('authenticated', 'public.reserve_ai_request(uuid,uuid,integer,integer)', 'EXECUTE') OR
     NOT has_function_privilege('service_role', 'public.reserve_ai_request(uuid,uuid,integer,integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'AI reservation function grants are incorrect';
  END IF;

  DELETE FROM public.ai_conversations WHERE user_id = owner_a;
  DELETE FROM public.ai_memory_notes WHERE user_id = owner_a;
  DELETE FROM public.ai_usage_daily WHERE user_id IN (owner_a, owner_b);
  DELETE FROM public.ai_request_leases WHERE user_id IN (owner_a, owner_b);
  DELETE FROM public.ai_settings WHERE user_id = owner_a;
END
$ai_chat_test$;
