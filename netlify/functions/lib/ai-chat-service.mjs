import crypto from 'node:crypto';
import {
  clientIp, json, rateLimit, sameOrigin, strictSameOrigin, supabaseRequest,
} from '../_lib.mjs';
import { liveSession } from '../auth.mjs';
import { decryptApiKey, safeAiError } from './ai-security.mjs';
import { sendWithAIProvider } from './ai-provider-adapters.mjs';
import { analyzePositionForCoach, verifySuggestedMove } from './ai-chess-evidence.mjs';
import { buildCoachMessages, sanitizeCoachText } from './ai-coach-policy.mjs';
import { VEYRA_COACH_KNOWLEDGE } from './ai-knowledge-base.mjs';

const RATE = new Map();
const NO_STORE = { 'cache-control': 'no-store', pragma: 'no-cache' };
const MAX_BODY_BYTES = 16 * 1024;
const MAX_QUESTION_CHARS = 4_000;
const MAX_MEMORY_CHARS = 2_000;
const MAX_STORED_MESSAGE_CHARS = 8_000;
const HISTORY_LIMIT = 10;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REPORT_SCHEMA_VERSION = 2;
const SAFE_CHAT_ERRORS = new Set([
  'AI_PROVIDER_ERROR', 'AI_CONNECTION_FAILED', 'AI_PROVIDER_HTTP_ERROR',
  'AI_PROVIDER_TIMEOUT', 'AI_PROVIDER_TIMEOUT_INVALID', 'AI_PROVIDER_DNS_FAILED',
  'AI_PROVIDER_DNS_TIMEOUT', 'AI_PROVIDER_HOST_NOT_ALLOWED', 'AI_PROVIDER_REDIRECT_BLOCKED',
  'AI_PROVIDER_RESPONSE_TOO_LARGE', 'AI_PROVIDER_REQUEST_TOO_LARGE',
  'AI_PROVIDER_INVALID_RESPONSE', 'AI_PROVIDER_EMPTY_RESPONSE', 'AI_PROVIDER_UNSUPPORTED_ACTION', 'AI_SETTINGS_CHANGED',
  'AI_ENCRYPTION_NOT_CONFIGURED', 'AI_ENCRYPTION_KEY_INVALID',
  'AI_ENCRYPTION_DECRYPT_FAILED', 'AI_PROVIDER_SHARING_NOT_ALLOWED',
  'AI_COACH_QUESTION_INVALID', 'AI_CHESS_FEN_INVALID',
  'AI_CHESS_ENGINE_UNAVAILABLE', 'AI_CHESS_ENGINE_FAILED',
  'AI_CHESS_ENGINE_INVALID_RESULT', 'AI_CHESS_ENGINE_ILLEGAL_MOVE',
  'AI_CHESS_ENGINE_MOVE_MISSING',
]);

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
    const body = JSON.parse(event.body || '{}');
    return plainObject(body) ? { body } : { error: 'invalid_json' };
  } catch {
    return { error: 'invalid_json' };
  }
}

function safeError(error) {
  const code = safeAiError(error);
  if (SAFE_CHAT_ERRORS.has(code)) return code;
  const raw = typeof error?.message === 'string' ? error.message : '';
  return SAFE_CHAT_ERRORS.has(raw) ? raw : 'AI_PROVIDER_ERROR';
}

function rpcValue(value, name) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return rpcValue(value[0], name);
  if (plainObject(value)) return value[name] ?? value.value ?? null;
  return null;
}

function defaultSettings() {
  return {
    selected_connection_id: null,
    provider_consent: false,
    share_chess_context: false,
    memory_mode: 'hybrid',
    default_output_tokens: 600,
    daily_request_limit: 50,
    max_parallel_requests: 2,
  };
}

async function settingsFor(db, userId) {
  const rows = await db(
    'ai_settings?select=user_id,selected_connection_id,provider_consent,provider_consent_connection_id,share_chess_context,memory_mode,default_output_tokens,daily_request_limit,max_parallel_requests' +
    '&user_id=eq.' + encodeURIComponent(userId) + '&limit=1',
  );
  const row = Array.isArray(rows) ? rows.find(item => item?.user_id === userId) : null;
  const settings = { ...defaultSettings(), ...(row || {}) };
  settings.provider_consent = settings.provider_consent === true &&
    Boolean(settings.provider_consent_connection_id) &&
    settings.provider_consent_connection_id === settings.selected_connection_id;
  return settings;
}

async function connectionFor(db, userId, connectionId) {
  if (!UUID_RE.test(String(connectionId || ''))) return null;
  const rows = await db(
    'ai_connections?select=id,user_id,adapter_id,base_url,model_id,api_key_ciphertext,api_key_iv,api_key_tag,encryption_version,status' +
    '&id=eq.' + encodeURIComponent(connectionId) +
    '&user_id=eq.' + encodeURIComponent(userId) + '&limit=1',
  );
  return Array.isArray(rows) ? rows.find(row => row?.user_id === userId && row?.id === connectionId) || null : null;
}

function safeDnaSummary(report) {
  const source = report?.timeControls;
  if (!plainObject(source)) return null;
  const output = {};
  for (const timeClass of ['bullet', 'blitz', 'rapid']) {
    const section = source[timeClass];
    if (!plainObject(section)) continue;
    const safe = {};
    if (Number.isInteger(section.count) && section.count >= 0 && section.count <= 100) safe.count = section.count;
    if (Number.isFinite(section.averageAccuracy) && section.averageAccuracy >= 0 && section.averageAccuracy <= 100) safe.averageAccuracy = section.averageAccuracy;
    if (Number.isInteger(section.userMoves) && section.userMoves >= 0 && section.userMoves <= 100_000) safe.userMoves = section.userMoves;
    const classes = {};
    if (plainObject(section.classificationCounts)) {
      for (const key of ['best','brilliant','great','excellent','good','book','forced','inaccuracy','mistake','miss','blunder']) {
        const value = section.classificationCounts[key];
        if (Number.isInteger(value) && value >= 0 && value <= 100_000) classes[key] = value;
      }
    }
    if (Object.keys(classes).length) safe.classificationCounts = classes;
    const rates = {};
    if (plainObject(section.issueRatesPer100Moves)) {
      for (const key of ['inaccuracy','mistake','miss','blunder']) {
        const value = section.issueRatesPer100Moves[key];
        if (Number.isFinite(value) && value >= 0 && value <= 100) rates[key] = value;
      }
    }
    if (Object.keys(rates).length) safe.issueRatesPer100Moves = rates;
    if (Object.keys(safe).length) output[timeClass] = safe;
  }
  return Object.keys(output).length ? output : null;
}

async function latestDnaSummary(db, userId) {
  const rows = await db(
    'user_chess_dna_reports?select=user_id,report_json,report_schema_version,created_at' +
    '&user_id=eq.' + encodeURIComponent(userId) +
    '&report_schema_version=eq.' + REPORT_SCHEMA_VERSION +
    '&order=created_at.desc&limit=1',
  );
  return safeDnaSummary(Array.isArray(rows) ? rows.find(row => row?.user_id === userId)?.report_json : null);
}

function safeClientChessContext(input) {
  if (!plainObject(input)) return {};
  // Client values may describe the position, but cannot assert engine evaluations or best moves.
  const output = {};
  for (const key of ['fen', 'sideToMove', 'phase', 'playedMove', 'timeControl', 'motifs', 'mistakeCounts']) {
    if (input[key] !== undefined) output[key] = input[key];
  }
  return output;
}

async function reserveRequest(db, userId, requestId, settings) {
  const result = await db('rpc/reserve_ai_request', {
    method: 'POST',
    body: JSON.stringify({
      p_user_id: userId,
      p_request_id: requestId,
      p_daily_limit: settings.daily_request_limit,
      p_max_parallel: settings.max_parallel_requests,
    }),
  });
  return rpcValue(result, 'reserve_ai_request');
}

async function completeRequest(db, userId, requestId, usage) {
  await db('rpc/complete_ai_request', {
    method: 'POST',
    body: JSON.stringify({
      p_user_id: userId,
      p_request_id: requestId,
      p_input_tokens: Number.isInteger(usage?.inputTokens) ? Math.max(0, Math.min(10_000_000, usage.inputTokens)) : 0,
      p_output_tokens: Number.isInteger(usage?.outputTokens) ? Math.max(0, Math.min(10_000_000, usage.outputTokens)) : 0,
    }),
  });
}

async function releaseRequest(db, userId, requestId) {
  await db('rpc/release_ai_request', {
    method: 'POST',
    body: JSON.stringify({ p_user_id: userId, p_request_id: requestId }),
  });
}

async function conversationFor(db, userId, conversationId) {
  if (!UUID_RE.test(String(conversationId || ''))) return null;
  const rows = await db(
    'ai_conversations?select=id,user_id,title,created_at,updated_at' +
    '&id=eq.' + encodeURIComponent(conversationId) +
    '&user_id=eq.' + encodeURIComponent(userId) + '&limit=1',
  );
  return Array.isArray(rows) ? rows.find(row => row?.user_id === userId && row?.id === conversationId) || null : null;
}

async function createConversation(db, userId, question, now) {
  const title = sanitizeCoachText(question, 80).trim() || 'שיחת שחמט חדשה';
  const rows = await db('ai_conversations', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ user_id: userId, title, updated_at: now().toISOString() }),
  });
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function recentHistory(db, userId, conversationId) {
  const rows = await db(
    'ai_messages?select=user_id,conversation_id,role,content,created_at' +
    '&user_id=eq.' + encodeURIComponent(userId) +
    '&conversation_id=eq.' + encodeURIComponent(conversationId) +
    '&order=created_at.desc&limit=' + HISTORY_LIMIT,
  );
  return (Array.isArray(rows) ? rows : [])
    .slice().reverse()
    .filter((row) => row?.user_id === userId && row?.conversation_id === conversationId && ['user', 'assistant'].includes(row?.role) && typeof row?.content === 'string')
    .map((row) => ({ role: row.role, content: row.content }));
}

async function memoryNotesFor(db, userId) {
  const rows = await db(
    'ai_memory_notes?select=user_id,notes&user_id=eq.' + encodeURIComponent(userId) + '&limit=1',
  );
  const row = Array.isArray(rows) ? rows.find(item => item?.user_id === userId) : null;
  return typeof row?.notes === 'string' ? row.notes : '';
}

async function listConversations(db, userId) {
  const rows = await db(
    'ai_conversations?select=id,user_id,title,created_at,updated_at' +
    '&user_id=eq.' + encodeURIComponent(userId) +
    '&order=updated_at.desc&limit=30',
  );
  return Array.isArray(rows) ? rows.filter(row => row?.user_id === userId).map(({id,title,created_at,updated_at}) => ({id,title,created_at,updated_at})) : [];
}

async function listMessages(db, userId, conversationId) {
  const conversation = await conversationFor(db, userId, conversationId);
  if (!conversation) return null;
  const rows = await db(
    'ai_messages?select=id,user_id,conversation_id,role,content,created_at,input_tokens,output_tokens' +
    '&user_id=eq.' + encodeURIComponent(userId) +
    '&conversation_id=eq.' + encodeURIComponent(conversationId) +
    '&order=created_at.asc&limit=100',
  );
  const {id,title,created_at,updated_at} = conversation;
  return { conversation: {id,title,created_at,updated_at}, messages: Array.isArray(rows) ? rows.filter(row => row?.user_id === userId && row?.conversation_id === conversationId).map(({id,role,content,created_at,input_tokens,output_tokens}) => ({id,role,content,created_at,input_tokens,output_tokens})) : [] };
}

async function saveChatTurn({ db, userId, conversationId, question, answer, usage, now }) {
  const inputTokens = Number.isInteger(usage?.inputTokens) ? Math.max(0, Math.min(10_000_000, usage.inputTokens)) : null;
  const outputTokens = Number.isInteger(usage?.outputTokens) ? Math.max(0, Math.min(10_000_000, usage.outputTokens)) : null;
  await db('ai_messages', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify([
      { user_id: userId, conversation_id: conversationId, role: 'user', content: sanitizeCoachText(question, MAX_STORED_MESSAGE_CHARS) },
      { user_id: userId, conversation_id: conversationId, role: 'assistant', content: sanitizeCoachText(answer, MAX_STORED_MESSAGE_CHARS), input_tokens: inputTokens, output_tokens: outputTokens },
    ]),
  });
  await db('ai_conversations?id=eq.' + encodeURIComponent(conversationId) + '&user_id=eq.' + encodeURIComponent(userId), {
    method: 'PATCH',
    body: JSON.stringify({ updated_at: now().toISOString() }),
  });
}

async function deleteConversation(db, userId, conversationId) {
  if (!UUID_RE.test(String(conversationId || ''))) return false;
  const rows = await db(
    'ai_conversations?id=eq.' + encodeURIComponent(conversationId) +
    '&user_id=eq.' + encodeURIComponent(userId),
    { method: 'DELETE', headers: { Prefer: 'return=representation' } },
  );
  return Array.isArray(rows) && rows.length > 0;
}

async function purgeUserMemory(db, userId) {
  await db(
    'ai_conversations?user_id=eq.' + encodeURIComponent(userId),
    { method: 'DELETE' },
  );
  await db(
    'ai_memory_notes?user_id=eq.' + encodeURIComponent(userId),
    { method: 'DELETE' },
  );
  return true;
}

async function readMemory(db, userId, settings) {
  if (settings.memory_mode === 'private_only') return { notes: '', privateOnly: true };
  return { notes: await memoryNotesFor(db, userId), privateOnly: false };
}

async function writeMemory(db, userId, settings, notes, now) {
  if (settings.memory_mode === 'private_only') return fail(409, 'AI_MEMORY_PRIVATE_MODE');
  if (typeof notes !== 'string' || notes.length > MAX_MEMORY_CHARS) return fail(400, 'AI_MEMORY_INVALID');
  const safeNotes = sanitizeCoachText(notes.trim(), MAX_MEMORY_CHARS);
  await db('ai_memory_notes?on_conflict=user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({ user_id: userId, notes: safeNotes, updated_at: now().toISOString() }),
  });
  return json(200, { ok: true, notes: safeNotes }, NO_STORE);
}

async function handleChat({ db, env, userId, body, settings, send, analyzePosition, verifyMove, now }) {
  if (!UUID_RE.test(String(settings.selected_connection_id || ''))) return fail(409, 'AI_PROVIDER_NOT_SELECTED');
  const connection = await connectionFor(db, userId, settings.selected_connection_id);
  if (!connection) return fail(409, 'AI_PROVIDER_NOT_SELECTED');
  if (settings.provider_consent !== true) return fail(428, 'AI_PROVIDER_CONSENT_REQUIRED');
  if (connection.status !== 'connected') return fail(409, 'AI_CONNECTION_NOT_TESTED');

  // Client expectations only restrict execution; server settings remain authoritative.
  const expected = body.expectedSettings;
  if (!plainObject(expected) || expected.connectionId !== connection.id || expected.baseUrl !== connection.base_url || expected.modelId !== connection.model_id || expected.memoryMode !== settings.memory_mode || expected.shareChessContext !== (settings.share_chess_context === true)) return fail(409, 'AI_SETTINGS_CHANGED');

  let apiKey;
  try {
    apiKey = decryptApiKey(connection, {
      userId,
      connectionId: connection.id,
      masterKey: env.AI_CONNECTOR_ENCRYPTION_KEY,
    });
  } catch {
    return fail(503, 'AI_ENCRYPTION_DECRYPT_FAILED');
  }

  const redactCredential = value => typeof value === 'string' && apiKey.trim().length >= 8 ? value.split(apiKey.trim()).join('[credential redacted]') : value;
  const question = typeof body.question === 'string' ? redactCredential(body.question.trim()) : '';
  if (!question || question.length > MAX_QUESTION_CHARS) return fail(400, 'AI_COACH_QUESTION_INVALID');
  if (body.conversationId !== undefined && body.conversationId !== null && !UUID_RE.test(String(body.conversationId))) {
    return fail(400, 'AI_CONVERSATION_ID_INVALID');
  }

  const persistentMemory = settings.memory_mode !== 'private_only';
  if (!persistentMemory && body.conversationId) return fail(409, 'AI_MEMORY_PRIVATE_MODE');
  if (body.privateHistory !== undefined && (persistentMemory || !Array.isArray(body.privateHistory) || body.privateHistory.length > 6 || body.privateHistory.some(item => !plainObject(item) || !['user','assistant'].includes(item.role) || typeof item.content !== 'string' || item.content.length > 600))) return fail(400, 'AI_PRIVATE_HISTORY_INVALID');
  const privateHistory = persistentMemory ? [] : (body.privateHistory || []).map(({role,content}) => ({role,content:redactCredential(content)}));

  let conversation = null;
  let createdConversation = false;
  if (persistentMemory && body.conversationId) {
    conversation = await conversationFor(db, userId, body.conversationId);
    if (!conversation) return fail(404, 'AI_CONVERSATION_NOT_FOUND');
  }

  const requestId = crypto.randomUUID();
  const reservation = await reserveRequest(db, userId, requestId, settings);
  if (reservation !== 'reserved') {
    if (reservation === 'daily_limit') return fail(429, 'AI_DAILY_LIMIT_REACHED');
    if (reservation === 'parallel_limit') return fail(429, 'AI_PARALLEL_LIMIT_REACHED');
    return fail(503, 'AI_REQUEST_RESERVATION_FAILED');
  }

  let completed = false;
  let usage = null;
  try {
    if (persistentMemory && !conversation) {
      conversation = await createConversation(db, userId, question, now);
      if (!conversation?.id) return fail(500, 'AI_CONVERSATION_SAVE_FAILED');
      createdConversation = true;
    }

    const history = persistentMemory ? await recentHistory(db, userId, conversation.id) : [];
    const memory = persistentMemory ? await memoryNotesFor(db, userId) : '';

    const chessContext = settings.share_chess_context === true
      ? safeClientChessContext(body.chessContext)
      : {};
    if (settings.share_chess_context === true) {
      const dnaSummary = await latestDnaSummary(db, userId);
      if (dnaSummary) chessContext.dnaSummary = dnaSummary;
    }

    let engineEvidence = null;
    if (typeof chessContext.fen === 'string' && chessContext.fen.trim()) {
      try {
        engineEvidence = await analyzePosition({ fen: chessContext.fen.trim() });
        chessContext.engineEvidence = engineEvidence;
      } catch (error) {
        throw new Error(safeError(error));
      }
    }

    const messages = buildCoachMessages({
      question,
      chessContext,
      knowledge: VEYRA_COACH_KNOWLEDGE,
      conversationHistory: history.map(({role,content}) => ({role,content:redactCredential(content)})),
      learnerMemory: redactCredential(memory),
      privateHistory,
      shareConsent: settings.provider_consent === true,
    });

    // Recheck authoritative settings after the potentially slow history/engine work.
    const fresh = await settingsFor(db,userId);
    const freshConnection = await connectionFor(db,userId,connection.id);
    const unchanged = fresh.provider_consent === true && fresh.selected_connection_id === connection.id &&
      fresh.memory_mode === settings.memory_mode && fresh.share_chess_context === settings.share_chess_context &&
      freshConnection?.status === 'connected' && freshConnection.base_url === connection.base_url &&
      freshConnection.model_id === connection.model_id && freshConnection.adapter_id === connection.adapter_id &&
      freshConnection.api_key_ciphertext === connection.api_key_ciphertext && freshConnection.api_key_iv === connection.api_key_iv && freshConnection.api_key_tag === connection.api_key_tag;
    if (!unchanged) throw new Error('AI_SETTINGS_CHANGED');
    const response = await send({
      adapterId: connection.adapter_id,
      connection: { baseUrl: connection.base_url, apiKey, modelId: connection.model_id },
      messages,
      maxOutputTokens: settings.default_output_tokens,
    });
    if (!response || typeof response.text !== 'string' || !response.text.trim()) {
      throw new Error('AI_PROVIDER_EMPTY_RESPONSE');
    }

    let answer = sanitizeCoachText(redactCredential(response.text.trim()), MAX_STORED_MESSAGE_CHARS);
    if (!answer) throw new Error('AI_PROVIDER_EMPTY_RESPONSE');
    usage = response.usage || null;

    const moveChecks = [];
    if (engineEvidence) {
      const candidates = [...new Set(answer.match(/\b[a-h][1-8][a-h][1-8][qrbn]?\b/gi) || [])].slice(0, 5);
      for (const move of candidates) {
        moveChecks.push({ move: move.toLowerCase(), ...verifyMove({
          fen: engineEvidence.fen,
          suggestedMoveUci: move,
          engineBestMoveUci: engineEvidence.bestMoveUci,
        }) });
      }
      const illegal = moveChecks.filter(item => !item.legal);
      if (illegal.length) {
        answer += '\n\nאימות Veyra: ההצעה ' + illegal.map(item => item.move).join(', ') +
          ' אינה חוקית בעמדה שסופקה. אין להשתמש בה.';
      }
    }

    let memorySaved = false;
    if (persistentMemory && conversation?.id) {
      try {
        const current = await settingsFor(db,userId);
        if (current.memory_mode === settings.memory_mode && current.provider_consent === true && current.selected_connection_id === connection.id && current.share_chess_context === settings.share_chess_context) {
          await saveChatTurn({ db, userId, conversationId: conversation.id, question, answer, usage, now });
          memorySaved = true;
        } else if (createdConversation) await deleteConversation(db,userId,conversation.id);
      } catch (error) {
        console.error('ai-chat memory save failed', safeError(error));
      }
    }

    completed = true;
    return json(200, {
      ok: true,
      answer,
      conversationId: persistentMemory ? conversation.id : null,
      memorySaved,
      chessEvidence: engineEvidence ? {
        evaluationCp: engineEvidence.evaluationCp,
        evaluationPerspective: engineEvidence.evaluationPerspective,
        bestMoveUci: engineEvidence.bestMoveUci,
        depth: engineEvidence.depth,
        nodes: engineEvidence.nodes,
        engineVersion: engineEvidence.engineVersion,
        cacheHit: engineEvidence.cacheHit,
      } : null,
      moveChecks,
      usage: usage || { inputTokens: null, outputTokens: null, totalTokens: null },
    }, NO_STORE);
  } catch (error) {
    if (createdConversation && conversation?.id) {
      try { await deleteConversation(db, userId, conversation.id); } catch { /* keep provider error generic */ }
    }
    const code = safeError(error);
    console.error('ai-chat provider request failed', code);
    if (code === 'AI_SETTINGS_CHANGED') return fail(409, code);
    if (code === 'AI_CHESS_FEN_INVALID') return fail(422, code);
    if (code.startsWith('AI_CHESS_ENGINE_')) return fail(503, code);
    return fail(502, code);
  } finally {
    try {
      if (completed) await completeRequest(db, userId, requestId, usage);
      else await releaseRequest(db, userId, requestId);
    } catch (error) {
      console.error('ai-chat request lease cleanup failed', safeError(error));
    }
  }
}

async function handleRequest(event, dependencies) {
  if (String(dependencies.env.AI_COACH_ENABLED || '').trim().toLowerCase() !== 'true') return fail(404, 'DISABLED');
  const method = event.httpMethod || 'GET';
  if (!['GET', 'POST', 'DELETE'].includes(method)) return fail(405, 'method_not_allowed');
  if (!sameOrigin(event)) return fail(403, 'forbidden');
  if (method !== 'GET' && !strictSameOrigin(event)) return fail(403, 'forbidden');

  const user = await dependencies.session(event);
  if (!user?.user_id || !UUID_RE.test(String(user.user_id))) return fail(401, 'UNAUTHENTICATED');
  const userId = String(user.user_id);
  if (!dependencies.limit(RATE, clientIp(event) + '|ai-chat|' + userId, 30, 60_000)) return fail(429, 'rate_limited');

  const query = event.queryStringParameters || {};
  const action = safeText(query.action, 40);
  const settings = await settingsFor(dependencies.db, userId);

  if (method === 'GET') {
    if (action === 'conversations') {
      if (settings.memory_mode === 'private_only') return json(200, { ok: true, conversations: [] }, NO_STORE);
      return json(200, { ok: true, conversations: await listConversations(dependencies.db, userId) }, NO_STORE);
    }
    if (action === 'messages') {
      const conversationId = boundedText(query.conversationId, 64);
      if (!conversationId || !UUID_RE.test(conversationId)) return fail(400, 'AI_CONVERSATION_ID_INVALID');
      if (settings.memory_mode === 'private_only') return fail(409, 'AI_MEMORY_PRIVATE_MODE');
      const result = await listMessages(dependencies.db, userId, conversationId);
      return result ? json(200, { ok: true, ...result }, NO_STORE) : fail(404, 'AI_CONVERSATION_NOT_FOUND');
    }
    if (action === 'memory') {
      const result = await readMemory(dependencies.db, userId, settings);
      return json(200, { ok: true, ...result }, NO_STORE);
    }
    return fail(400, 'bad_action');
  }

  if (method === 'DELETE') {
    if (action === 'all-memory') {
      await purgeUserMemory(dependencies.db, userId);
      return json(200, { ok: true, deleted: true }, NO_STORE);
    }
    if (action !== 'conversation') return fail(400, 'bad_action');
    const conversationId = boundedText(query.conversationId, 64);
    if (!conversationId || !UUID_RE.test(conversationId)) return fail(400, 'AI_CONVERSATION_ID_INVALID');
    const deleted = await deleteConversation(dependencies.db, userId, conversationId);
    return deleted ? json(200, { ok: true, deleted: true }, NO_STORE) : fail(404, 'AI_CONVERSATION_NOT_FOUND');
  }

  const parsed = parseBody(event);
  if (parsed.error) return fail(parsed.error === 'too_large' ? 413 : 400, parsed.error);
  if (action === 'chat') return handleChat({ ...dependencies, userId, body: parsed.body, settings });
  if (action === 'memory') return writeMemory(dependencies.db, userId, settings, parsed.body.notes, dependencies.now);
  return fail(400, 'bad_action');
}

export function createAIChatHandler(options = {}) {
  const dependencies = {
    env: options.env || process.env,
    db: options.db || supabaseRequest,
    session: options.session || liveSession,
    limit: options.limit || rateLimit,
    send: options.send || sendWithAIProvider,
    analyzePosition: options.analyzePosition || analyzePositionForCoach,
    verifyMove: options.verifyMove || verifySuggestedMove,
    now: options.now || (() => new Date()),
  };
  return async function handler(event) {
    try {
      return await handleRequest(event, dependencies);
    } catch (error) {
      console.error('ai-chat request failed', safeError(error));
      return fail(500, 'server_error');
    }
  };
}
