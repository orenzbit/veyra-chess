import crypto from 'node:crypto';
import { clientIp, json, rateLimit, sameOrigin, strictSameOrigin, supabaseRequest } from '../_lib.mjs';
import { liveSession } from '../auth.mjs';
import { decryptApiKey, encryptApiKey, parseProviderBaseUrl, safeAiError } from './ai-security.mjs';
import { DEFAULT_COACH_MAX_OUTPUT_TOKENS, getAIProviderAdapter, sendWithAIProvider } from './ai-provider-adapters.mjs';
import { VEYRA_COACH_SYSTEM_PROMPT } from './ai-coach-policy.mjs';

const RATE = new Map();
const NO_STORE = { 'cache-control': 'no-store' };
const MAX_BODY_BYTES = 16 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONNECTION_SELECT = 'id,user_id,display_name,adapter_id,base_url,model_id,api_key_ciphertext,api_key_iv,api_key_tag,encryption_version,status,last_tested_at,last_error_code,created_at,updated_at';
const PUBLIC_CONNECTION_SELECT = 'id,display_name,adapter_id,base_url,model_id,status,last_tested_at,last_error_code,created_at,updated_at';

function fail(status, error) {
  return json(status, { ok: false, error }, NO_STORE);
}

function plainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function safeText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function boundedText(value, max) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text && text.length <= max && !/[\r\n\u0000-\u001f]/.test(text) ? text : null;
}

function parseBody(event) {
  if (Buffer.byteLength(String(event.body || ''), 'utf8') > MAX_BODY_BYTES) return { error: 'too_large' };
  try {
    const value = JSON.parse(event.body || '{}');
    return plainObject(value) ? { body: value } : { error: 'invalid_json' };
  } catch {
    return { error: 'invalid_json' };
  }
}

function safeConnection(row) {
  if (!row) return null;
  return {
    id: row.id,
    displayName: row.display_name,
    adapterId: row.adapter_id,
    baseUrl: row.base_url,
    modelId: row.model_id,
    status: row.status,
    lastTestedAt: row.last_tested_at || null,
    lastErrorCode: row.last_error_code || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
    apiKeyConfigured: true,
  };
}

function defaultSettings() {
  return {
    selectedConnectionId: null,
    coachBehavior: 'both',
    memoryMode: 'hybrid',
    providerSelection: 'manual',
    shareChessContext: false,
    providerConsent: false,
    proactiveEnabled: false,
    defaultOutputTokens: DEFAULT_COACH_MAX_OUTPUT_TOKENS,
    dailyRequestLimit: 50,
    maxParallelRequests: 2,
  };
}

function publicSettings(row) {
  const defaults = defaultSettings();
  if (!row) return defaults;
  return {
    selectedConnectionId: row.selected_connection_id || null,
    coachBehavior: row.coach_behavior || defaults.coachBehavior,
    memoryMode: row.memory_mode || defaults.memoryMode,
    providerSelection: 'manual',
    shareChessContext: row.share_chess_context === true,
    providerConsent: row.provider_consent === true &&
      Boolean(row.provider_consent_connection_id) &&
      row.provider_consent_connection_id === row.selected_connection_id,
    proactiveEnabled: row.proactive_enabled === true,
    defaultOutputTokens: Number.isInteger(row.default_output_tokens) ? row.default_output_tokens : defaults.defaultOutputTokens,
    dailyRequestLimit: Number.isInteger(row.daily_request_limit) ? row.daily_request_limit : defaults.dailyRequestLimit,
    maxParallelRequests: Number.isInteger(row.max_parallel_requests) ? row.max_parallel_requests : defaults.maxParallelRequests,
  };
}

function safeProviderError(error) {
  const code = safeAiError(error);
  return code === 'AI_PROVIDER_ERROR' ? 'AI_CONNECTION_FAILED' : code;
}

async function authorize(event, write, dependencies) {
  if (!sameOrigin(event)) return { response: fail(403, 'forbidden') };
  if (write && !strictSameOrigin(event)) return { response: fail(403, 'forbidden') };
  const user = await dependencies.session(event);
  if (!user?.user_id || !UUID_RE.test(String(user.user_id))) return { response: fail(401, 'UNAUTHENTICATED') };
  const userId = String(user.user_id);
  const key = clientIp(event) + '|' + userId;
  if (!dependencies.limit(RATE, key, 30, 60_000)) return { response: fail(429, 'rate_limited') };
  return { userId };
}

async function connectionFor(db, userId, connectionId) {
  if (!UUID_RE.test(String(connectionId || ''))) return null;
  const rows = await db('ai_connections?select=' + CONNECTION_SELECT +
    '&id=eq.' + encodeURIComponent(connectionId) +
    '&user_id=eq.' + encodeURIComponent(userId) + '&limit=1');
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function settingsFor(db, userId) {
  const rows = await db('ai_settings?select=user_id,selected_connection_id,coach_behavior,memory_mode,provider_selection,share_chess_context,provider_consent,provider_consent_at,provider_consent_connection_id,proactive_enabled,default_output_tokens,daily_request_limit,max_parallel_requests' +
    '&user_id=eq.' + encodeURIComponent(userId) + '&limit=1');
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function writeSettings({ db, userId, patch, now }) {
  const currentRow = await settingsFor(db, userId);
  const current = publicSettings(currentRow);
  const next = { ...current, ...patch };
  if (patch.selectedConnectionId !== undefined &&
      patch.selectedConnectionId !== current.selectedConnectionId &&
      patch.providerConsent === undefined) next.providerConsent = false;
  if (patch.selectedConnectionId !== undefined &&
      patch.selectedConnectionId !== current.selectedConnectionId &&
      patch.shareChessContext === undefined) next.shareChessContext = false;
  if (next.providerConsent && !next.selectedConnectionId) return { error: 'provider_not_selected' };
  if (!next.providerConsent) next.shareChessContext = false;
  if (next.selectedConnectionId !== null && !await connectionFor(db, userId, next.selectedConnectionId)) {
    return { error: 'connection_not_found' };
  }
  const row = {
    user_id: userId,
    selected_connection_id: next.selectedConnectionId,
    coach_behavior: next.coachBehavior,
    memory_mode: next.memoryMode,
    provider_selection: 'manual',
    share_chess_context: next.shareChessContext,
    provider_consent: next.providerConsent,
    provider_consent_connection_id: next.providerConsent ? next.selectedConnectionId : null,
    provider_consent_at: next.providerConsent
      ? (currentRow?.provider_consent_connection_id === next.selectedConnectionId ? currentRow.provider_consent_at : null) || now().toISOString()
      : null,
    proactive_enabled: next.proactiveEnabled,
    default_output_tokens: next.defaultOutputTokens,
    daily_request_limit: next.dailyRequestLimit,
    max_parallel_requests: next.maxParallelRequests,
    updated_at: now().toISOString(),
  };
  const saved = await db('ai_settings?on_conflict=user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify(row),
  });
  return { settings: publicSettings(Array.isArray(saved) ? saved[0] : row) };
}

function validateNewConnection(body) {
  const adapterId = boundedText(body.adapterId, 80);
  const displayName = boundedText(body.displayName, 80);
  const modelId = boundedText(body.modelId, 200);
  const baseUrl = boundedText(body.baseUrl, 2048);
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  if (!adapterId || !getAIProviderAdapter(adapterId)) return { error: 'AI_PROVIDER_ADAPTER_UNSUPPORTED' };
  if (!displayName || !modelId || !baseUrl) return { error: 'invalid_connection' };
  if (!apiKey || apiKey.length > 8192 || /[\u0000-\u001f\u007f]/.test(apiKey)) return { error: 'AI_PROVIDER_CREDENTIAL_INVALID' };
  try { parseProviderBaseUrl(baseUrl); } catch { return { error: 'AI_PROVIDER_URL_INVALID' }; }
  return { value: { adapterId, displayName, modelId, baseUrl, apiKey } };
}

async function createConnection({ db, env, userId, body, now }) {
  const input = validateNewConnection(body);
  if (input.error) return fail(400, input.error);
  const existing = await db('ai_connections?select=id&user_id=eq.' + encodeURIComponent(userId) + '&limit=10');
  if (Array.isArray(existing) && existing.length >= 10) return fail(409, 'connection_limit_reached');
  const id = crypto.randomUUID();
  let encrypted;
  try {
    encrypted = encryptApiKey(input.value.apiKey, { userId, connectionId: id, masterKey: env.AI_CONNECTOR_ENCRYPTION_KEY });
  } catch (error) {
    const code = safeProviderError(error);
    return fail(code === 'AI_ENCRYPTION_NOT_CONFIGURED' ? 503 : 400, code);
  }
  let inserted;
  try {
    inserted = await db('ai_connections', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        id, user_id: userId,
        display_name: input.value.displayName,
        adapter_id: input.value.adapterId,
        base_url: input.value.baseUrl,
        model_id: input.value.modelId,
        ...encrypted,
        status: 'untested',
        last_tested_at: null,
        last_error_code: null,
        updated_at: now().toISOString(),
      }),
    });
  } catch (error) {
    if (error?.body?.code === '23514' || String(error?.body?.message || '').includes('AI_CONNECTION_LIMIT_REACHED')) {
      return fail(409, 'connection_limit_reached');
    }
    throw error;
  }
  const row = Array.isArray(inserted) ? inserted[0] : null;
  if (!row) return fail(500, 'connection_save_failed');
  return json(201, { ok: true, connection: safeConnection(row) }, NO_STORE);
}

function buildConnectionPatch({ body, existing, userId, env, connectionId, now }) {
  const patch = { updated_at: now().toISOString() };
  let changed = false;
  let providerChanged = false;
  if (body.displayName !== undefined) {
    const value = boundedText(body.displayName, 80);
    if (!value) return { error: 'invalid_display_name' };
    patch.display_name = value;
    changed = true;
  }
  if (body.modelId !== undefined) {
    const value = boundedText(body.modelId, 200);
    if (!value) return { error: 'AI_PROVIDER_MODEL_INVALID' };
    patch.model_id = value;
    changed = true;
    providerChanged = true;
  }
  if (body.baseUrl !== undefined) {
    const value = boundedText(body.baseUrl, 2048);
    if (!value) return { error: 'AI_PROVIDER_URL_INVALID' };
    try { parseProviderBaseUrl(value); } catch { return { error: 'AI_PROVIDER_URL_INVALID' }; }
    patch.base_url = value;
    changed = true;
    providerChanged = true;
  }
  if (body.adapterId !== undefined) {
    const value = boundedText(body.adapterId, 80);
    if (!value || !getAIProviderAdapter(value)) return { error: 'AI_PROVIDER_ADAPTER_UNSUPPORTED' };
    patch.adapter_id = value;
    changed = true;
    providerChanged = true;
  }
  if (body.apiKey !== undefined) {
    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    if (!apiKey || apiKey.length > 8192 || /[\u0000-\u001f\u007f]/.test(apiKey)) return { error: 'AI_PROVIDER_CREDENTIAL_INVALID' };
    try {
      Object.assign(patch, encryptApiKey(apiKey, { userId, connectionId, masterKey: env.AI_CONNECTOR_ENCRYPTION_KEY }));
    } catch (error) {
      return { error: safeProviderError(error) };
    }
    changed = true;
    providerChanged = true;
  }
  if (!changed) return { error: 'no_connection_changes' };
  if (providerChanged) Object.assign(patch, { status: 'untested', last_tested_at: null, last_error_code: null });
  return { patch };
}

async function updateConnection({ db, env, userId, body, now }) {
  const connectionId = boundedText(body.connectionId, 64);
  const existing = await connectionFor(db, userId, connectionId);
  if (!existing) return fail(404, 'connection_not_found');
  const result = buildConnectionPatch({ body, existing, userId, env, connectionId, now });
  if (result.error) return fail(result.error === 'AI_ENCRYPTION_NOT_CONFIGURED' ? 503 : 400, result.error);
  if (result.patch.status === 'untested') {
    await db(
      'ai_settings?user_id=eq.' + encodeURIComponent(userId) +
      '&selected_connection_id=eq.' + encodeURIComponent(connectionId),
      {
        method: 'PATCH',
        body: JSON.stringify({
          provider_consent: false,
          provider_consent_at: null,
          provider_consent_connection_id: null,
          share_chess_context: false,
        }),
      },
    );
  }
  const updated = await db('ai_connections?id=eq.' + encodeURIComponent(connectionId) + '&user_id=eq.' + encodeURIComponent(userId), {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(result.patch),
  });
  const row = Array.isArray(updated) ? updated[0] : null;
  if (!row) return fail(404, 'connection_not_found');
  return json(200, { ok: true, connection: safeConnection(row) }, NO_STORE);
}

async function updateConnectionStatus({ db, userId, connectionId, status, code, now }) {
  const testedAt = now().toISOString();
  const updated = await db('ai_connections?id=eq.' + encodeURIComponent(connectionId) + '&user_id=eq.' + encodeURIComponent(userId), {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ status, last_tested_at: testedAt, last_error_code: code || null, updated_at: testedAt }),
  });
  return Array.isArray(updated) ? updated[0] || null : null;
}

async function testConnection({ db, env, userId, body, event, limit, send, now }) {
  const connectionId = boundedText(body.connectionId, 64);
  const existing = await connectionFor(db, userId, connectionId);
  if (!existing) return fail(404, 'connection_not_found');
  if (!limit(RATE, clientIp(event) + '|test|' + userId, 5, 60_000)) return fail(429, 'rate_limited');
  let apiKey;
  try {
    apiKey = decryptApiKey(existing, { userId, connectionId, masterKey: env.AI_CONNECTOR_ENCRYPTION_KEY });
  } catch {
    return fail(503, 'AI_ENCRYPTION_DECRYPT_FAILED');
  }
  const started = Date.now();
  try {
    const response = await send({
      adapterId: existing.adapter_id,
      connection: { baseUrl: existing.base_url, apiKey, modelId: existing.model_id },
      messages: [
        { role: 'system', content: VEYRA_COACH_SYSTEM_PROMPT },
        { role: 'user', content: 'Reply with the single word OK. This is a connection test; do not request or disclose personal information.' },
      ],
      maxOutputTokens: 64,
    });
    if (!response || typeof response.text !== 'string' || !response.text.trim()) throw new Error('AI_PROVIDER_EMPTY_RESPONSE');
    const row = await updateConnectionStatus({ db, userId, connectionId, status: 'connected', now });
    return json(200, {
      ok: true,
      connection: safeConnection(row || { ...existing, status: 'connected' }),
      latencyMs: Math.max(0, Date.now() - started),
      usage: response.usage || { inputTokens: null, outputTokens: null, totalTokens: null },
    }, NO_STORE);
  } catch (error) {
    const code = safeProviderError(error);
    await updateConnectionStatus({ db, userId, connectionId, status: 'error', code, now });
    return fail(502, code);
  }
}

async function deleteConnection({ db, userId, connectionId }) {
  if (!UUID_RE.test(String(connectionId || ''))) return fail(400, 'invalid_connection_id');
  const deleted = await db('ai_connections?id=eq.' + encodeURIComponent(connectionId) + '&user_id=eq.' + encodeURIComponent(userId), {
    method: 'DELETE',
    headers: { Prefer: 'return=representation' },
  });
  if (!Array.isArray(deleted) || deleted.length === 0) return fail(404, 'connection_not_found');
  return json(200, { ok: true, deleted: true }, NO_STORE);
}

function parseSettingsPatch(body) {
  const patch = {};
  if (body.coachBehavior !== undefined) {
    if (!['both', 'chat_only', 'proactive_only'].includes(body.coachBehavior)) return { error: 'invalid_coach_behavior' };
    patch.coachBehavior = body.coachBehavior;
  }
  if (body.memoryMode !== undefined) {
    if (!['hybrid', 'persistent', 'private_only'].includes(body.memoryMode)) return { error: 'invalid_memory_mode' };
    patch.memoryMode = body.memoryMode;
  }
  if (body.shareChessContext !== undefined) {
    if (typeof body.shareChessContext !== 'boolean') return { error: 'invalid_sharing_setting' };
    patch.shareChessContext = body.shareChessContext;
  }
  if (body.providerConsent !== undefined) {
    if (typeof body.providerConsent !== 'boolean') return { error: 'invalid_provider_consent' };
    patch.providerConsent = body.providerConsent;
  }
  if (body.proactiveEnabled !== undefined) {
    if (typeof body.proactiveEnabled !== 'boolean') return { error: 'invalid_proactive_setting' };
    patch.proactiveEnabled = body.proactiveEnabled;
  }
  if (body.defaultOutputTokens !== undefined) {
    if (!Number.isInteger(body.defaultOutputTokens) || body.defaultOutputTokens < 64 || body.defaultOutputTokens > 8192) return { error: 'AI_PROVIDER_OUTPUT_LIMIT_INVALID' };
    patch.defaultOutputTokens = body.defaultOutputTokens;
  }
  if (body.dailyRequestLimit !== undefined) {
    if (!Number.isInteger(body.dailyRequestLimit) || body.dailyRequestLimit < 1 || body.dailyRequestLimit > 500) return { error: 'invalid_daily_request_limit' };
    patch.dailyRequestLimit = body.dailyRequestLimit;
  }
  if (body.maxParallelRequests !== undefined) {
    if (!Number.isInteger(body.maxParallelRequests) || body.maxParallelRequests < 1 || body.maxParallelRequests > 2) return { error: 'invalid_parallel_limit' };
    patch.maxParallelRequests = body.maxParallelRequests;
  }
  if (body.selectedConnectionId !== undefined) {
    let id = null;
    if (body.selectedConnectionId !== null) {
      id = boundedText(body.selectedConnectionId, 64);
      if (!id || !UUID_RE.test(id)) return { error: 'invalid_connection_id' };
    }
    patch.selectedConnectionId = id;
  }
  return Object.keys(patch).length ? { patch } : { error: 'no_settings_changes' };
}

async function handleSettings({ db, userId, body, now }) {
  const parsed = parseSettingsPatch(body);
  if (parsed.error) return fail(400, parsed.error);
  const saved = await writeSettings({ db, userId, patch: parsed.patch, now });
  if (saved.error) return fail(saved.error === 'provider_not_selected' ? 409 : 404, saved.error);
  return json(200, { ok: true, settings: saved.settings }, NO_STORE);
}

async function handleRequest(event, dependencies) {
  if (String(dependencies.env.AI_COACH_ENABLED || '').trim().toLowerCase() !== 'true') return fail(404, 'DISABLED');
  const method = event.httpMethod || 'GET';
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(method)) return fail(405, 'method_not_allowed');
  const auth = await authorize(event, method !== 'GET', dependencies);
  if (auth.response) return auth.response;
  const userId = auth.userId;
  const query = event.queryStringParameters || {};
  if (method === 'GET') {
    if (!query.action || query.action === 'list') {
      const rows = await dependencies.db('ai_connections?select=' + PUBLIC_CONNECTION_SELECT +
        '&user_id=eq.' + encodeURIComponent(userId) + '&order=created_at.desc&limit=10');
      return json(200, { ok: true, connections: (Array.isArray(rows) ? rows : []).map(safeConnection) }, NO_STORE);
    }
    if (query.action === 'settings') {
      return json(200, { ok: true, settings: publicSettings(await settingsFor(dependencies.db, userId)) }, NO_STORE);
    }
    return fail(400, 'bad_action');
  }
  const parsed = parseBody(event);
  if (parsed.error) return fail(parsed.error === 'too_large' ? 413 : 400, parsed.error);
  const body = parsed.body;
  const action = safeText(query.action || body.action, 40);
  const args = { ...dependencies, userId, body, event };
  if (method === 'POST' && action === 'create') return createConnection(args);
  if (method === 'POST' && action === 'test') return testConnection(args);
  if (method === 'POST' && action === 'select') return handleSettings({ ...args, body: { selectedConnectionId: body.connectionId } });
  if ((method === 'POST' || method === 'PATCH') && action === 'settings') return handleSettings(args);
  if (method === 'PATCH' && action === 'update') return updateConnection(args);
  if (method === 'DELETE') return deleteConnection({ db: dependencies.db, userId, connectionId: query.connectionId || query.id });
  return fail(400, 'bad_action');
}

export function createAIConnectionsHandler(options = {}) {
  const dependencies = {
    env: options.env || process.env,
    db: options.db || supabaseRequest,
    session: options.session || liveSession,
    limit: options.limit || rateLimit,
    send: options.send || sendWithAIProvider,
    now: options.now || (() => new Date()),
  };
  return async function handler(event) {
    try {
      return await handleRequest(event, dependencies);
    } catch (error) {
      console.error('ai-connections failed', safeProviderError(error));
      return fail(500, 'server_error');
    }
  };
}
