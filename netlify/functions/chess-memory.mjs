import { clientIp, json, rateLimit, sameOrigin, strictSameOrigin, supabaseRequest } from './_lib.mjs';
import { liveSession } from './auth.mjs';
import { cleanUsername } from './lib/puzzle-sources.mjs';
import { chessMemoryStatusDto, getChessMemoryStatus, importNextChessComPage } from './lib/chess-memory-import.mjs';

const RATE = new Map();
const NO_STORE = { 'cache-control': 'no-store' };
const MAX_BODY_BYTES = 2000;
function parseBody(raw) {
  if (!raw || typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return null;
  try { const value = JSON.parse(raw); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; }
  catch { return null; }
}

export function createHandler({ sessionFor = liveSession, db = supabaseRequest, importPage = importNextChessComPage, readStatus = getChessMemoryStatus } = {}) {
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
    if (body.action !== 'import') return json(400, { ok: false, error: 'bad_action' }, NO_STORE);
  }
  const username = cleanUsername(method === 'POST' ? body.username : query.username);
  if (!username) return json(400, { ok: false, error: 'bad_username' }, NO_STORE);
  try {
    if (method === 'GET') {
      const result = await readStatus(db, session.user_id, username);
      return json(200, { ok: true, ...result }, NO_STORE);
    }
    const result = await importPage({ db, userId: session.user_id, username });
    const { state: _internalState, ...counts } = result;
    const safeResult = { ...counts, state: chessMemoryStatusDto(result.state) };
    if (result.status === 'busy') return json(202, { ok: true, ...safeResult }, NO_STORE);
    return json(200, { ok: true, ...safeResult }, NO_STORE);
  } catch (error) {
    const code = String(error?.code || error?.message || 'memory_unavailable');
    if (code === 'rate_limited') return json(429, { ok: false, error: code }, NO_STORE);
    return json(503, { ok: false, error: 'memory_unavailable' }, NO_STORE);
  }
}
}

export const handler = createHandler();
