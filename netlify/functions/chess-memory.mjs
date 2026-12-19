import { clientIp, json, rateLimit, sameOrigin, strictSameOrigin, supabaseRequest } from './_lib.mjs';
import { liveSession } from './auth.mjs';
import { startMemoryRefresh } from './lib/chess-memory-refresh.mjs';
import { cleanUsername } from './lib/puzzle-sources.mjs';
import { chessMemoryStatusDto, getChessMemoryStatus, importNextChessComPage } from './lib/chess-memory-import.mjs';
import { getLichessMemoryStatus, importNextLichessPage, lichessStatusDto } from './lib/chess-memory-lichess.mjs';
import { getLocalIngestStatus, ingestLocalHistoryPage } from './lib/chess-memory-local.mjs';
import { backfillPlyPage, getMemoryHistoryPage, getPlyBackfillStatus, getTrainingMemoryPage } from './lib/chess-memory-plies.mjs';

const RATE = new Map();
const NO_STORE = { 'cache-control': 'no-store' };
const MAX_BODY_BYTES = 2000;
async function linkedProviderUsername(db, userId, provider) {
  const column = encodeURIComponent(`${provider}:data->usernames->>${provider}`);
  const rows = await db(`user_app_state?select=${column}&user_id=eq.${encodeURIComponent(userId)}&limit=1`);
  const username = cleanUsername(rows?.[0]?.[provider]);
  return username || '';
}

function linkedUsernameRequestError(requested, linked, supplied) {
  if (!supplied) return null;
  if (typeof requested !== 'string' || !cleanUsername(requested)) return 'bad_username';
  return requested.trim().toLowerCase() === linked.toLowerCase() ? null : 'provider_account_mismatch';
}

function parseBody(raw) {
  if (!raw || typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return null;
  try { const value = JSON.parse(raw); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; }
  catch { return null; }
}

export function createHandler({ sessionFor = liveSession, db = supabaseRequest, importPage = importNextChessComPage, readStatus = getChessMemoryStatus, importLichessPage = importNextLichessPage, readLichessStatus = getLichessMemoryStatus, ingestLocalPage = ingestLocalHistoryPage, readLocalStatus = getLocalIngestStatus } = {}) {
return async function handler(event) {
  const method = String(event.httpMethod || 'GET').toUpperCase();
  if (!['GET', 'POST'].includes(method)) return json(405, { ok: false, error: 'method_not_allowed' }, NO_STORE);
  if (!sameOrigin(event) || (method === 'POST' && !strictSameOrigin(event))) return json(403, { ok: false, error: 'forbidden' }, NO_STORE);
  const session = await sessionFor(event);
  if (!session?.user_id) return json(401, { ok: false, error: 'auth_required' }, NO_STORE);
  const ip = clientIp(event);
  if (!rateLimit(RATE, `${ip}|${session.user_id}`, 12, 60 * 1000)) return json(429, { ok: false, error: 'rate_limited' }, NO_STORE);
  const query = event.queryStringParameters || {};
  let body = {};
  if (method === 'POST') {
    body = parseBody(event.body || '');
    if (!body) return json(400, { ok: false, error: 'invalid_body' }, NO_STORE);
    if (!['import', 'refresh', 'ingest-local', 'backfill-plies'].includes(body.action)) return json(400, { ok: false, error: 'bad_action' }, NO_STORE);
  }
  const action = method === 'POST' ? body.action : String(query.action || 'status');
  const provider = method === 'GET' ? String(query.provider || 'chesscom') : String(body.provider || 'chesscom');
  let importUsername;
  try {
    if (method === 'GET') {
      if (action === 'memory-history' || action === 'training-memory') {
        const after = query.after || '';
        if (typeof after !== 'string' || after.length > 300) return json(400, { ok: false, error: 'bad_memory_cursor' }, NO_STORE);
        const identityKey = query.identityKey || '';
        const plyAfter = query.plyAfter === undefined ? 0 : Number(query.plyAfter);
        const plyLimit = query.plyLimit === undefined ? undefined : Number(query.plyLimit);
        if ((typeof identityKey !== 'string' || identityKey.length > 300) || !Number.isInteger(plyAfter) || plyAfter < 0 ||
            (plyLimit !== undefined && (!Number.isInteger(plyLimit) || plyLimit < 1 || plyLimit > 100))) {
          return json(400, { ok: false, error: 'bad_memory_cursor' }, NO_STORE);
        }
        const reader = action === 'training-memory' ? getTrainingMemoryPage : getMemoryHistoryPage;
        const result = await reader(db, session.user_id, { after, identityKey, limit: query.limit, plyAfter, plyLimit });
        return json(200, { ok: true, ...result }, NO_STORE);
      }
      if (action === 'ply-backfill-status') {
        const result = await getPlyBackfillStatus(db, session.user_id);
        return json(200, { ok: true, ...result }, NO_STORE);
      }
      if (['saved', 'dna'].includes(String(query.source || ''))) {
        const result = await readLocalStatus(db, session.user_id, query.source);
        return json(200, { ok: true, ...result }, NO_STORE);
      }
      if (!['chesscom', 'lichess'].includes(provider)) return json(400, { ok: false, error: 'bad_provider' }, NO_STORE);
      const username = await linkedProviderUsername(db, session.user_id, provider);
      if (!username) return json(409, { ok: false, error: 'provider_account_not_linked' }, NO_STORE);
      const usernameError = linkedUsernameRequestError(query.username, username, Object.hasOwn(query, 'username'));
      if (usernameError) return json(usernameError === 'bad_username' ? 400 : 409, { ok: false, error: usernameError }, NO_STORE);
      const result = provider === 'lichess' ? await readLichessStatus(db, session.user_id, username) : await readStatus(db, session.user_id, username);
      return json(200, { ok: true, ...result }, NO_STORE);
    }
    if (action === 'ingest-local') {
      if (!['saved', 'dna'].includes(String(body.source || ''))) return json(400, { ok: false, error: 'bad_memory_source' }, NO_STORE);
      const result = await ingestLocalPage({ db, userId: session.user_id, source: body.source });
      if (result.status === 'busy') return json(202, { ok: true, ...result }, NO_STORE);
      return json(200, { ok: true, ...result }, NO_STORE);
    }
    if (action === 'backfill-plies') {
      const result = await backfillPlyPage({ db, userId: session.user_id, pageSize: body.pageSize });
      if (result.status === 'busy') return json(202, { ok: true, ...result }, NO_STORE);
      return json(200, { ok: true, ...result }, NO_STORE);
    }
    if (!['chesscom', 'lichess'].includes(provider)) return json(400, { ok: false, error: 'bad_provider' }, NO_STORE);
    const username = await linkedProviderUsername(db, session.user_id, provider);
    if (!username) return json(409, { ok: false, error: 'provider_account_not_linked' }, NO_STORE);
    const usernameError = linkedUsernameRequestError(body.username, username, Object.hasOwn(body, 'username'));
    if (usernameError) return json(usernameError === 'bad_username' ? 400 : 409, { ok: false, error: usernameError }, NO_STORE);
    if (action === 'refresh') {
      const row = await startMemoryRefresh({ db, userId: session.user_id, provider, username, refreshKey: body.refreshKey });
      const state = provider === 'lichess' ? lichessStatusDto(row) : chessMemoryStatusDto(row);
      return json(state.busy ? 202 : 200, { ok: true, status: state.completed ? 'complete' : state.busy ? 'busy' : 'more', state }, NO_STORE);
    }
    const importer = provider === 'lichess' ? importLichessPage : importPage;
    importUsername = username;
    const result = await importer({ db, userId: session.user_id, username });
    const { state: _internalState, ...counts } = result;
    const safeResult = { ...counts, state: provider === 'lichess' ? lichessStatusDto(result.state) : chessMemoryStatusDto(result.state) };
    if (result.status === 'busy') return json(202, { ok: true, ...safeResult }, NO_STORE);
    return json(200, { ok: true, ...safeResult }, NO_STORE);
  } catch (error) {
    const code = String(error?.code || error?.message || 'memory_unavailable');
    if (code === 'rate_limited' || code === 'provider_rate_limited') return json(429, { ok: false, error: code }, NO_STORE);
    if (code === 'bad_memory_cursor') return json(400, { ok: false, error: code }, NO_STORE);
    if (code === 'bad_refresh_key' || code === 'refresh_conflict') {
      return json(code === 'bad_refresh_key' ? 400 : 409, { ok: false, error: code }, NO_STORE);
    }
    const incomplete = provider === 'lichess' ? ['timestamp_tie_overflow', 'provider_invalid_game', 'cursor_no_progress', 'provider_identity_conflict'] :
      ['provider_invalid_archives', 'provider_invalid_month', 'provider_invalid_game', 'provider_invalid_json',
        'provider_identity_conflict', 'provider_cursor_missing', 'provider_response_too_large'];
    if (importUsername && (incomplete.includes(code) || code === 'provider_timeout')) {
      const timeout = code === 'provider_timeout';
      const read = provider === 'lichess' ? readLichessStatus : readStatus;
      let state = null;
      try {
        state = (await read(db, session.user_id, importUsername)).state;
      } catch { /* Preserve the original provider error if the status read also fails. */ }
      return json(timeout ? 503 : 409, { ok: false, status: timeout ? 'retryable' : 'incomplete', error: code, state }, NO_STORE);
    }
    return json(503, { ok: false, error: 'memory_unavailable' }, NO_STORE);
  }
}
}

export const handler = createHandler();
