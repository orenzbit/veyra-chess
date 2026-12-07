import assert from 'node:assert/strict';
import { createHandler } from '../netlify/functions/ai-connections.mjs';
import { encryptApiKey } from '../netlify/functions/lib/ai-security.mjs';

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ORIGIN = 'https://veyra.test';
const apiKeyFixture = 'fixture-key-material-for-unit-tests-only';
const encryptionKey = Buffer.alloc(32, 7);

function createFakeDb() {
  const connections = new Map();
  const settings = new Map();

  const filterValue = (params, name) => {
    const raw = params.get(name) || '';
    return raw.startsWith('eq.') ? raw.slice(3) : '';
  };

  const db = async (path, options = {}) => {
    const [table, query = ''] = path.split('?');
    const params = new URLSearchParams(query);
    const method = options.method || 'GET';
    const userId = filterValue(params, 'user_id');
    const id = filterValue(params, 'id');

    if (table === 'ai_connections') {
      if (method === 'GET') {
        let rows = [...connections.values()].filter((row) => !userId || row.user_id === userId);
        if (id) rows = rows.filter((row) => row.id === id);
        const limit = Number(params.get('limit') || 100);
        return rows.slice(0, limit);
      }
      if (method === 'POST') {
        const row = JSON.parse(options.body);
        const saved = { created_at: '2026-12-05T00:00:00.000Z', updated_at: '2026-12-05T00:00:00.000Z', ...row };
        connections.set(saved.id, saved);
        return [saved];
      }
      if (method === 'PATCH') {
        const row = [...connections.values()].find((item) => item.id === id && item.user_id === userId);
        if (!row) return [];
        Object.assign(row, JSON.parse(options.body));
        return [row];
      }
      if (method === 'DELETE') {
        const row = [...connections.values()].find((item) => item.id === id && item.user_id === userId);
        if (!row) return [];
        connections.delete(id);
        const setting = settings.get(userId);
        if (setting?.selected_connection_id === id) setting.selected_connection_id = null;
        return [row];
      }
    }

    if (table === 'ai_settings') {
      if (method === 'GET') {
        const row = settings.get(userId);
        return row ? [row] : [];
      }
      if (method === 'POST') {
        const row = JSON.parse(options.body);
        const ownerId = row.user_id || userId;
        const saved = { created_at: '2026-12-05T00:00:00.000Z', ...settings.get(ownerId), ...row };
        settings.set(ownerId, saved);
        return [saved];
      }
      if (method === 'PATCH') {
        const row = settings.get(userId);
        const selectedConnectionId = filterValue(params, 'selected_connection_id');
        if (!row || (selectedConnectionId && row.selected_connection_id !== selectedConnectionId)) return [];
        Object.assign(row, JSON.parse(options.body));
        return [row];
      }
    }
    throw new Error('Unexpected fake database request: ' + method + ' ' + path);
  };

  return { db, connections, settings };
}

function event(method, user, action, body, extra = {}) {
  const query = action ? '?action=' + action : '';
  return {
    httpMethod: method,
    queryStringParameters: action ? { action } : {},
    headers: { origin: ORIGIN, 'x-test-user': user },
    rawUrl: ORIGIN + '/api/ai-connections' + query,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    ...extra,
  };
}

const { db, connections, settings } = createFakeDb();
const providerCalls = [];
const handler = createHandler({
  env: { AI_COACH_ENABLED: 'true', AI_CONNECTOR_ENCRYPTION_KEY: encryptionKey },
  db,
  session: async (e) => ({ user_id: e.headers['x-test-user'] }),
  limit: () => true,
  now: () => new Date('2026-12-05T12:00:00.000Z'),
  send: async (request) => {
    providerCalls.push(request);
    return { text: 'OK', usage: { inputTokens: 24, outputTokens: 1, totalTokens: 25 } };
  },
});

const passed = [];
async function test(name, run) {
  await run();
  passed.push(name);
  console.log('PASS:', name);
}

await test('feature flag is closed by default', async () => {
  const off = createHandler({ env: {}, session: async () => ({ user_id: USER_A }) });
  const response = await off(event('GET', USER_A, 'list'));
  assert.equal(response.statusCode, 404);
});

await test('write endpoints require strict same-origin', async () => {
  const response = await handler(event('POST', USER_A, 'create', {
    displayName: 'Provider', adapterId: 'openai-compatible-chat-completions',
    baseUrl: 'https://api.provider.com/v1', modelId: 'model-fixture', apiKey: apiKeyFixture,
  }, { headers: { 'x-test-user': USER_A }, rawUrl: ORIGIN + '/api/ai-connections?action=create' }));
  assert.equal(response.statusCode, 403);
});

await test('creates an encrypted connection without testing or returning the API key', async () => {
  const response = await handler(event('POST', USER_A, 'create', {
    displayName: 'Primary model',
    adapterId: 'openai-compatible-chat-completions',
    baseUrl: 'https://api.provider.com/v1',
    modelId: 'model-fixture',
    apiKey: apiKeyFixture,
  }));
  assert.equal(response.statusCode, 201);
  const payload = JSON.parse(response.body);
  assert.equal(payload.connection.status, 'untested');
  assert.equal(payload.connection.apiKeyConfigured, true);
  assert.equal(Object.hasOwn(payload.connection, 'apiKey'), false);
  assert.equal(response.body.includes(apiKeyFixture), false);
  assert.equal(providerCalls.length, 0, 'saving a connection does not consume provider tokens');
  const stored = [...connections.values()][0];
  assert.notEqual(stored.api_key_ciphertext, apiKeyFixture);
  assert.equal(stored.user_id, USER_A);
});

const connectionId = [...connections.values()][0].id;

await test('lists only the authenticated user connections and never returns ciphertext', async () => {
  const a = await handler(event('GET', USER_A, 'list'));
  const b = await handler(event('GET', USER_B, 'list'));
  assert.equal(JSON.parse(a.body).connections.length, 1);
  assert.equal(JSON.parse(b.body).connections.length, 0);
  assert.equal(a.body.includes('api_key_ciphertext'), false);
  assert.equal(a.body.includes(apiKeyFixture), false);
});

await test('connection test sends one generic request only after explicit action', async () => {
  const response = await handler(event('POST', USER_A, 'test', { connectionId }));
  assert.equal(response.statusCode, 200);
  assert.equal(providerCalls.length, 1);
  assert.equal(providerCalls[0].connection.apiKey, apiKeyFixture);
  assert.equal(providerCalls[0].maxOutputTokens, 64);
  assert.equal(providerCalls[0].messages.length, 2);
  assert.match(providerCalls[0].messages[1].content, /connection test/);
  assert.equal(providerCalls[0].messages[1].content.includes(USER_A), false);
  assert.equal(JSON.parse(response.body).connection.status, 'connected');
  assert.equal(response.body.includes(apiKeyFixture), false);
});

await test('another user cannot test or select a foreign connection', async () => {
  const before = providerCalls.length;
  const tested = await handler(event('POST', USER_B, 'test', { connectionId }));
  const selected = await handler(event('POST', USER_B, 'select', { connectionId }));
  assert.equal(tested.statusCode, 404);
  assert.equal(selected.statusCode, 404);
  assert.equal(providerCalls.length, before);
  assert.equal(settings.has(USER_B), false);
});

await test('manual selection and approved settings persist without enabling auto-fallback', async () => {
  const selected = await handler(event('POST', USER_A, 'select', { connectionId }));
  assert.equal(selected.statusCode, 200);
  const saved = await handler(event('POST', USER_A, 'settings', {
    coachBehavior: 'both',
    memoryMode: 'hybrid',
    shareChessContext: true,
    providerConsent: true,
    proactiveEnabled: true,
    defaultOutputTokens: 600,
    dailyRequestLimit: 50,
    maxParallelRequests: 2,
  }));
  assert.equal(saved.statusCode, 200);
  const settingsResponse = await handler(event('GET', USER_A, 'settings'));
  const value = JSON.parse(settingsResponse.body).settings;
  assert.equal(value.selectedConnectionId, connectionId);
  assert.equal(value.coachBehavior, 'both');
  assert.equal(value.memoryMode, 'hybrid');
  assert.equal(value.providerSelection, 'manual');
  assert.equal(value.shareChessContext, true);
  assert.equal(value.providerConsent, true);
  assert.equal(value.proactiveEnabled, true);
  assert.equal(settings.get(USER_A).provider_consent_connection_id, connectionId);
  const disabledProactive = await handler(event('POST', USER_A, 'settings', { proactiveEnabled: false }));
  assert.equal(disabledProactive.statusCode, 200);
  assert.equal(JSON.parse(disabledProactive.body).settings.proactiveEnabled, false);
  assert.equal(value.maxParallelRequests, 2);
});

await test('rejects malformed selected connection identifiers', async () => {
  const response = await handler(event('POST', USER_A, 'settings', { selectedConnectionId: 42 }));
  assert.equal(response.statusCode, 400);
  const settingsResponse = await handler(event('GET', USER_A, 'settings'));
  assert.equal(JSON.parse(settingsResponse.body).settings.selectedConnectionId, connectionId);
});

await test('provider consent is revoked when the user switches connections', async () => {
  const secondId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  connections.set(secondId, {
    ...[...connections.values()][0],
    id: secondId,
    ...encryptApiKey('second-fixture-key', { userId: USER_A, connectionId: secondId, masterKey: encryptionKey }),
  });
  const switched = await handler(event('POST', USER_A, 'select', { connectionId: secondId }));
  assert.equal(switched.statusCode, 200);
  assert.equal(JSON.parse(switched.body).settings.providerConsent, false);
  assert.equal(JSON.parse(switched.body).settings.shareChessContext, false);
  assert.equal(settings.get(USER_A).provider_consent_connection_id, null);
  await handler(event('POST', USER_A, 'select', { connectionId }));
});

await test('display-name edits preserve a successful connection status', async () => {
  const response = await handler(event('PATCH', USER_A, 'update', {
    connectionId, displayName: 'Renamed provider',
  }));
  assert.equal(response.statusCode, 200);
  assert.equal(JSON.parse(response.body).connection.status, 'connected');
  assert.equal(JSON.parse(response.body).connection.displayName, 'Renamed provider');
});

await test('provider configuration edits require a fresh connection test and revoke consent', async () => {
  await handler(event('POST', USER_A, 'settings', { providerConsent: true, shareChessContext: true }));
  const response = await handler(event('PATCH', USER_A, 'update', {
    connectionId, modelId: 'model-fixture-v2',
  }));
  assert.equal(response.statusCode, 200);
  assert.equal(JSON.parse(response.body).connection.status, 'untested');
  const settingsResponse = await handler(event('GET', USER_A, 'settings'));
  assert.equal(JSON.parse(settingsResponse.body).settings.providerConsent, false);
  assert.equal(JSON.parse(settingsResponse.body).settings.shareChessContext, false);
});

await test('revoking provider consent also clears chess-context sharing', async () => {
  await handler(event('POST', USER_A, 'settings', { providerConsent: true, shareChessContext: true }));
  const revoked = await handler(event('POST', USER_A, 'settings', { providerConsent: false, shareChessContext: true }));
  assert.equal(revoked.statusCode, 200);
  assert.equal(JSON.parse(revoked.body).settings.providerConsent, false);
  assert.equal(JSON.parse(revoked.body).settings.shareChessContext, false);
});

await test('connection deletion is owner-scoped and clears the selected reference', async () => {
  const foreign = await handler(event('DELETE', USER_B, null, undefined, {
    queryStringParameters: { id: connectionId },
  }));
  assert.equal(foreign.statusCode, 404);
  const own = await handler(event('DELETE', USER_A, null, undefined, {
    queryStringParameters: { id: connectionId },
  }));
  assert.equal(own.statusCode, 200);
  const settingsResponse = await handler(event('GET', USER_A, 'settings'));
  assert.equal(JSON.parse(settingsResponse.body).settings.selectedConnectionId, null);
  assert.equal(connections.has(connectionId), false);
  connections.delete('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
});

await test('rejects unknown adapters and overlong input without saving', async () => {
  const unsupported = await handler(event('POST', USER_A, 'create', {
    displayName: 'Unsupported', adapterId: 'custom-user-code',
    baseUrl: 'https://api.provider.com/v1', modelId: 'model-fixture', apiKey: apiKeyFixture,
  }));
  const overlong = await handler(event('POST', USER_A, 'create', {
    displayName: 'Overlong', adapterId: 'openai-compatible-chat-completions',
    baseUrl: 'https://api.provider.com/v1', modelId: 'x'.repeat(201), apiKey: apiKeyFixture,
  }));
  assert.equal(unsupported.statusCode, 400);
  assert.equal(overlong.statusCode, 400);
  assert.equal(connections.size, 0);
});

assert.equal(passed.length, 14);
console.log('PASS: ' + passed.length + '/14 AI connection API suites');
