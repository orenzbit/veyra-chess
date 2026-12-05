import assert from 'node:assert/strict';
import {
  DEFAULT_COACH_MAX_OUTPUT_TOKENS,
  getAIProviderAdapter,
  listAIProviderAdapters,
  normalizeOpenAiChatResponse,
  OPENAI_COMPATIBLE_ADAPTER_ID,
  sendWithAIProvider,
} from '../netlify/functions/lib/ai-provider-adapters.mjs';

const apiKeyFixture = 'fixture-key-material-for-unit-tests-only';

const validMessages = [
  { role: 'system', content: 'fixed system policy' },
  { role: 'user', content: 'Explain this chess position.' },
];

const passed = [];
async function test(name, run) {
  await run();
  passed.push(name);
  console.log('PASS:', name);
}

await test('registry exposes only compiled, explicit adapters', async () => {
  const adapters = listAIProviderAdapters();
  assert.equal(adapters.length, 1);
  assert.equal(adapters[0].id, OPENAI_COMPATIBLE_ADAPTER_ID);
  assert.equal(adapters[0].capabilities.streaming, false);
  assert.equal(adapters[0].capabilities.tools, false);
  assert.equal(getAIProviderAdapter('user-supplied-code'), null);
  assert.equal(getAIProviderAdapter('constructor'), null);
  assert.equal(getAIProviderAdapter('toString'), null);
});

await test('normalizes a standard Chat Completions response and usage', async () => {
  const result = normalizeOpenAiChatResponse({
    id: 'req-fixture-001',
    model: 'model-fixture',
    choices: [{ message: { role: 'assistant', content: '  The move develops a piece.  ' }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 123, completion_tokens: 45, total_tokens: 168 },
  });
  assert.deepEqual(result, {
    text: 'The move develops a piece.',
    usage: { inputTokens: 123, outputTokens: 45, totalTokens: 168 },
    finishReason: 'stop',
    providerRequestId: 'req-fixture-001',
    providerModel: 'model-fixture',
  });
});

await test('normalizes text content blocks without exposing provider payload', async () => {
  const result = normalizeOpenAiChatResponse({
    choices: [{ message: { content: [{ type: 'text', text: 'First point.' }, { type: 'image', image_url: 'not-forwarded' }, { type: 'text', text: 'Second point.' }] } }],
  });
  assert.equal(result.text, 'First point.\nSecond point.');
  assert.equal(Object.hasOwn(result, 'raw'), false);
});

await test('rejects empty and malformed provider responses', async () => {
  assert.throws(() => normalizeOpenAiChatResponse(null), /AI_PROVIDER_INVALID_RESPONSE/);
  assert.throws(() => normalizeOpenAiChatResponse({ choices: [] }), /AI_PROVIDER_EMPTY_RESPONSE/);
  assert.throws(() => normalizeOpenAiChatResponse({ choices: [{ message: { content: null } }] }), /AI_PROVIDER_EMPTY_RESPONSE/);
});

await test('uses only the manually selected adapter and connection', async () => {
  const calls = [];
  const fakeRequest = async (input) => {
    calls.push(input);
    return { choices: [{ message: { content: 'Verified adapter response.' }, finish_reason: 'stop' }] };
  };
  const result = await sendWithAIProvider({
    adapterId: OPENAI_COMPATIBLE_ADAPTER_ID,
    connection: { baseUrl: 'https://provider.example.invalid/v1', apiKey: apiKeyFixture, modelId: 'fixture-model' },
    messages: validMessages,
  }, { requestOpenAiCompatible: fakeRequest });

  assert.equal(calls.length, 1, 'one provider request only');
  assert.equal(calls[0].model, 'fixture-model');
  assert.equal(calls[0].baseUrl, 'https://provider.example.invalid/v1');
  assert.equal(calls[0].apiKey, apiKeyFixture);
  assert.equal(calls[0].maxOutputTokens, DEFAULT_COACH_MAX_OUTPUT_TOKENS);
  assert.equal(result.text, 'Verified adapter response.');
});

await test('does not silently fall back and rejects unsupported adapters', async () => {
  let called = false;
  await assert.rejects(
    () => sendWithAIProvider({
      adapterId: 'not-registered',
      connection: { baseUrl: 'https://provider.example.invalid', apiKey: 'fixture', modelId: 'm' },
      messages: validMessages,
    }, { requestOpenAiCompatible: async () => { called = true; return {}; } }),
    /AI_PROVIDER_ADAPTER_UNSUPPORTED/,
  );
  assert.equal(called, false);
});

await test('enforces output-token limits before provider use', async () => {
  let called = false;
  const adapter = getAIProviderAdapter(OPENAI_COMPATIBLE_ADAPTER_ID);
  await assert.rejects(
    () => adapter.send({
      baseUrl: 'https://provider.example.invalid',
      apiKey: 'fixture',
      modelId: 'fixture-model',
      messages: validMessages,
      maxOutputTokens: 9000,
    }, { requestOpenAiCompatible: async () => { called = true; return {}; } }),
    /AI_PROVIDER_OUTPUT_LIMIT_INVALID/,
  );
  assert.equal(called, false);
});

await test('rejects provider-generated action requests even if they include text',async()=>{
  for(const message of [{content:'hello',tool_calls:[{id:'fixture'}]},{content:'hello',function_call:{name:'fixture'}}]) assert.throws(()=>normalizeOpenAiChatResponse({choices:[{message}]}),/AI_PROVIDER_UNSUPPORTED_ACTION/);
  assert.throws(()=>normalizeOpenAiChatResponse({choices:[{message:{content:'hello'},finish_reason:'tool_calls'}]}),/AI_PROVIDER_UNSUPPORTED_ACTION/);
});
assert.equal(passed.length, 8);
console.log('PASS: ' + passed.length + '/8 AI provider adapter suites');
