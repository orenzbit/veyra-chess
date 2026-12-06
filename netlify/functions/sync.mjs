import crypto from 'node:crypto';
import { clientIp, json, rateLimit, sameOrigin, strictSameOrigin, supabaseRequest } from './_lib.mjs';
import { liveSession } from './auth.mjs';
import { processSavedMemoryOutboxItem } from './lib/chess-memory-saved-outbox.mjs';

// Cross-device sync for a signed-in account: app preferences, archive reviews, opening progress, and saved games.
// The user id always comes from the encrypted session cookie, never from the request.
const requests = new Map();
const MAX_PROGRESS_BYTES = 200 * 1024;
const MAX_APP_STATE_BYTES = 200 * 1024;
const MAX_PGN_BYTES = 200 * 1024;
const MAX_GAMES = 500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function saveGameAndQueueMemory({ db = supabaseRequest, userId, pgn, pgnHash, meta, project = processSavedMemoryOutboxItem }) {
  const savedRows = await db('rpc/save_user_game_with_limit', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ p_user_id: userId, p_pgn_hash: pgnHash, p_pgn: pgn, p_meta: meta }),
  });
  const saved = Array.isArray(savedRows) ? savedRows[0] : null;
  if (saved?.outcome === 'game_limit') return { status: 'game_limit' };
  if (!saved || !['saved', 'existing'].includes(saved.outcome) || !saved.game_id) throw new Error('source_save_not_confirmed');
  const sourceGameId = saved.game_id;

  // The SQL RPC inserts or repairs the outbox receipt in the same transaction
  // as the source save, including exact retries of rows from before rollout.
  try {
    const result = await project({ db, userId, sourceGameId });
    return { status: 'saved', memoryStatus: result?.status || 'pending' };
  } catch {
    // The source write is already durable and its trigger-created queue row
    // remains available to the scheduled worker.
    return { status: 'saved', memoryStatus: 'pending' };
  }
}

const validRating = (value) => value !== null && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 100 && Number(value) <= 4000;

export function sanitizeAppState(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const reviews = {};
  const source = input.archiveReviews && typeof input.archiveReviews === 'object' && !Array.isArray(input.archiveReviews)
    ? input.archiveReviews : {};
  for (const [id, value] of Object.entries(source).sort((a, b) => Date.parse(String(b[1]?.reviewedAt || '')) - Date.parse(String(a[1]?.reviewedAt || ''))).slice(0, 500)) {
    if (!id || id.length > 300 || !value || typeof value !== 'object') continue;
    const accuracy = Number(value.accuracy);
    const time = Date.parse(String(value.reviewedAt || ''));
    if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100 || !Number.isFinite(time)) continue;
    reviews[id] = { accuracy, reviewedAt: new Date(time).toISOString() };
    for (const key of ['rating', 'opponentRating']) if (validRating(value[key])) reviews[id][key] = Math.round(Number(value[key]));
  }
  const usernames = input.usernames && typeof input.usernames === 'object' && !Array.isArray(input.usernames)
    ? input.usernames : {};
  const result = { version: 1, archiveReviews: reviews };
  result.usernames = {
    chesscom: typeof usernames.chesscom === 'string' ? usernames.chesscom.trim().slice(0, 100) : '',
    lichess: typeof usernames.lichess === 'string' ? usernames.lichess.trim().slice(0, 100) : '',
  };
  if (input.language === 'he' || input.language === 'en') result.language = input.language;
  if (typeof input.adaptiveOptIn === 'boolean') result.adaptiveOptIn = input.adaptiveOptIn;
  const learning = sanitizeLearningPath(input.learningPath);
  if (learning) result.learningPath = learning;
  // The game list the account last loaded (its games are re-read from that provider on sign-in) and the puzzle best streak.
  const archive = input.archive && typeof input.archive === 'object' ? input.archive : null;
  if (archive && (archive.provider === 'chesscom' || archive.provider === 'lichess') && typeof archive.username === 'string' && archive.username.trim()) result.archive = { provider: archive.provider, username: archive.username.trim().slice(0, 100) };
  if (Number.isInteger(input.puzzleBestStreak) && input.puzzleBestStreak > 0 && input.puzzleBestStreak <= 100000) result.puzzleBestStreak = input.puzzleBestStreak;
  const mistakes = sanitizeMistakeReview(input.mistakeReview);
  if (mistakes) result.mistakeReview = mistakes;
  return result;
}

// Learn path progress (src/learn-progress.ts keeps the same shape): finished node ids and local dates with the daily goal met.
function sanitizeLearningPath(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const isDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d + 'T00:00:00Z')) && new Date(Date.parse(d + 'T00:00:00Z')).toISOString().startsWith(d);
  const done = Array.isArray(input.done) ? [...new Set(input.done.filter((id) => typeof id === 'string' && /^[a-z0-9:_-]{1,120}$/i.test(id)))].slice(-1000) : [];
  const days = Array.isArray(input.days) ? [...new Set(input.days.filter(isDay))].sort().slice(-3660) : [];
  return { done, days };
}

// Mistake review queue (src/mistake-review.ts keeps the same rules): valid items only, one per id, at most 200
// (open items before learned ones, newest added first).
const MISTAKE_RE = { id: /^[a-z0-9:_-]{1,120}$/i, uci: /^[a-h][1-8][a-h][1-8][qrbn]?$/, day: /^\d{4}-\d{2}-\d{2}$/,
  fen: /^[1-8pnbrqkPNBRQK/]{15,71} [wb] [KQkq-]{1,4} (?:-|[a-h][36]) \d{1,3} \d{1,4}$/ };
function sanitizeMistakeReview(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.items)) return null;
  const byId = new Map();
  for (const raw of input.items.slice(0, 1000)) {
    if (!raw || typeof raw !== 'object' || byId.has(raw.id)) continue;
    const step = Number(raw.step); const updated = Date.parse(String(raw.updated));
    if (!MISTAKE_RE.id.test(String(raw.id)) || !MISTAKE_RE.fen.test(String(raw.fen)) || !MISTAKE_RE.uci.test(String(raw.best)) || !MISTAKE_RE.uci.test(String(raw.played))) continue;
    if (!['blunder', 'miss', 'mistake'].includes(raw.kind) || !MISTAKE_RE.day.test(String(raw.added)) || !MISTAKE_RE.day.test(String(raw.due)) || !Number.isInteger(step) || step < 0 || step > 3) continue;
    byId.set(raw.id, { id: raw.id, fen: raw.fen, best: raw.best, played: raw.played, kind: raw.kind, added: raw.added, due: raw.due, step, updated: new Date(Number.isFinite(updated) ? updated : 0).toISOString() });
  }
  const items = [...byId.values()].sort((a, b) => Number(a.step >= 3) - Number(b.step >= 3) || (a.added < b.added ? 1 : a.added > b.added ? -1 : 0) || (a.id < b.id ? -1 : 1)).slice(0, 200);
  return { items: items.sort((a, b) => (a.id < b.id ? -1 : 1)) };
}

function mergeMistakeReview(existing, incoming) {
  if (!existing && !incoming) return undefined;
  const byId = new Map();
  for (const item of [...(existing?.items || []), ...(incoming?.items || [])]) {
    const old = byId.get(item.id);
    if (!old || item.updated > old.updated || (item.updated === old.updated && item.step > old.step)) byId.set(item.id, item);
  }
  return { items: [...byId.values()] };
}

export function mergeProgressData(existingInput, incomingInput) {
  const existing = existingInput && typeof existingInput === 'object' && !Array.isArray(existingInput) ? existingInput : {};
  const incoming = incomingInput && typeof incomingInput === 'object' && !Array.isArray(incomingInput) ? incomingInput : {};
  const mergeCounts = (a, b) => {
    const result = { ...(a && typeof a === 'object' && !Array.isArray(a) ? a : {}) };
    for (const [key, value] of Object.entries(b && typeof b === 'object' && !Array.isArray(b) ? b : {})) {
      const oldValue = Number(result[key]) || 0;
      const newValue = Number(value) || 0;
      result[key] = Math.max(oldValue, newValue);
    }
    return result;
  };
  return {
    ...existing,
    ...incoming,
    done: mergeCounts(existing.done, incoming.done),
    completed: mergeCounts(existing.completed, incoming.completed),
    bot: Math.max(0, Math.min(19, Math.floor(Math.max(Number(existing.bot) || 0, Number(incoming.bot) || 0)))),
  };
}

export function mergeAppStateData(existingInput, incomingInput) {
  const existing = sanitizeAppState(existingInput) || { version: 1, archiveReviews: {}, usernames: { chesscom: '', lichess: '' } };
  const incoming = sanitizeAppState(incomingInput);
  if (!incoming) return existing;
  const archiveReviews = { ...existing.archiveReviews };
  for (const [id, review] of Object.entries(incoming.archiveReviews)) {
    const oldReview = archiveReviews[id];
    if (!oldReview || Date.parse(review.reviewedAt) >= Date.parse(oldReview.reviewedAt)) archiveReviews[id] = review;
  }
  return sanitizeAppState({
    version: 1,
    archiveReviews,
    usernames: {
      chesscom: incoming.usernames?.chesscom ?? existing.usernames?.chesscom ?? '',
      lichess: incoming.usernames?.lichess ?? existing.usernames?.lichess ?? '',
    },
    language: incoming.language ?? existing.language,
    adaptiveOptIn: typeof incoming.adaptiveOptIn === 'boolean' ? incoming.adaptiveOptIn : existing.adaptiveOptIn,
    learningPath: existing.learningPath || incoming.learningPath ? {
      done: [...(existing.learningPath?.done || []), ...(incoming.learningPath?.done || [])],
      days: [...(existing.learningPath?.days || []), ...(incoming.learningPath?.days || [])],
    } : undefined,
    archive: incoming.archive || existing.archive,
    puzzleBestStreak: Math.max(incoming.puzzleBestStreak || 0, existing.puzzleBestStreak || 0) || undefined,
    mistakeReview: mergeMistakeReview(existing.mistakeReview, incoming.mistakeReview),
  });
}

export function createSyncHandler({ db = supabaseRequest, sessionFor = liveSession, saveGame = saveGameAndQueueMemory } = {}) {
return async function handler(event) {
  if (!sameOrigin(event)) return json(403, { ok: false, error: 'forbidden' }, { 'cache-control': 'no-store' });
  if (event.httpMethod !== 'GET' && !strictSameOrigin(event)) return json(403, { ok: false, error: 'forbidden' }, { 'cache-control': 'no-store' });
  if (String(event.body || '').length > MAX_PROGRESS_BYTES + MAX_PGN_BYTES) return json(413, { ok: false, error: 'too_large' }, { 'cache-control': 'no-store' });
  const session = await sessionFor(event);
  if (!session?.user_id) return json(401, { ok: false, error: 'UNAUTHENTICATED' });
  const ip = clientIp(event);
  if (!rateLimit(requests, `${ip}|${session.user_id}`, 60, 60 * 1000)) return json(429, { ok: false, error: 'rate_limited' });
  const uid = encodeURIComponent(session.user_id);
  const q = event.queryStringParameters || {};

  try {
    if (event.httpMethod === 'GET') {
      if (q.game) {
        if (!UUID_RE.test(q.game)) return json(400, { ok: false, error: 'bad_id' });
        const rows = await db(`user_games?select=id,pgn,meta,created_at&user_id=eq.${uid}&id=eq.${q.game}&limit=1`);
        return json(200, { ok: true, game: rows?.[0] || null });
      }
      const [prog, games, appState] = await Promise.all([
        db(`user_progress?select=data,updated_at&user_id=eq.${uid}&limit=1`),
        db(`user_games?select=id,meta,created_at&user_id=eq.${uid}&order=created_at.desc&limit=${MAX_GAMES}`),
        db(`user_app_state?select=data,updated_at&user_id=eq.${uid}&limit=1`),
      ]);
      return json(200, {
        ok: true,
        progress: prog?.[0]?.data || {},
        updatedAt: prog?.[0]?.updated_at || null,
        appState: appState?.[0]?.data || null,
        appStateUpdatedAt: appState?.[0]?.updated_at || null,
        games: games || [],
      });
    }

    let body = {};
    if (event.httpMethod === 'PUT' || event.httpMethod === 'POST') {
      if ((event.body || '').length > MAX_PROGRESS_BYTES + MAX_PGN_BYTES) return json(413, { ok: false, error: 'too_large' });
      try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { ok: false, error: 'invalid_json' }); }
    }

    if (event.httpMethod === 'PUT') {
      let updated = false;
      if (Object.prototype.hasOwnProperty.call(body, 'progress')) {
        const data = body.progress;
        if (!data || typeof data !== 'object' || Array.isArray(data)) return json(400, { ok: false, error: 'bad_progress' });
        if (JSON.stringify(data).length > MAX_PROGRESS_BYTES) return json(413, { ok: false, error: 'too_large' });
        const currentRows = await db(`user_progress?select=data&user_id=eq.${uid}&limit=1`);
        const mergedData = mergeProgressData(currentRows?.[0]?.data || {}, data);
        await db('user_progress?on_conflict=user_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify([{ user_id: session.user_id, data: mergedData, updated_at: new Date().toISOString() }]),
        });
        updated = true;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'appState')) {
        const data = sanitizeAppState(body.appState);
        if (!data) return json(400, { ok: false, error: 'bad_app_state' });
        if (JSON.stringify(data).length > MAX_APP_STATE_BYTES) return json(413, { ok: false, error: 'too_large' });
        const currentRows = await db(`user_app_state?select=data&user_id=eq.${uid}&limit=1`);
        const mergedData = mergeAppStateData(currentRows?.[0]?.data || {}, data);
        if (JSON.stringify(mergedData).length > MAX_APP_STATE_BYTES) return json(413, { ok: false, error: 'too_large' });
        await db('user_app_state?on_conflict=user_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify([{ user_id: session.user_id, data: mergedData, updated_at: new Date().toISOString() }]),
        });
        updated = true;
      }
      if (!updated) return json(400, { ok: false, error: 'missing_sync_data' });
      return json(200, { ok: true });
    }

    if (event.httpMethod === 'POST') {
      const pgn = String(body.pgn || '').trim();
      if (!pgn || pgn.length > MAX_PGN_BYTES) return json(400, { ok: false, error: 'bad_pgn' });
      const meta = body.meta && typeof body.meta === 'object' && !Array.isArray(body.meta) ? body.meta : {};
      const safeMeta = {
        white: String(meta.white || '').slice(0, 60),
        black: String(meta.black || '').slice(0, 60),
        result: String(meta.result || '').slice(0, 12),
        source: String(meta.source || 'upload').slice(0, 20),
        moves: Math.max(0, Math.min(1000, Number(meta.moves) || 0)),
      };
      const pgn_hash = crypto.createHash('sha256').update(pgn.replace(/\s+/g, ' ')).digest('hex');
      const saved = await saveGame({ db, userId: session.user_id, pgn, pgnHash: pgn_hash, meta: safeMeta });
      if (saved.status === 'game_limit') return json(409, { ok: false, error: 'game_limit' });
      return json(200, { ok: true, memoryStatus: saved.memoryStatus });
    }

    if (event.httpMethod === 'DELETE') {
      if (!UUID_RE.test(String(q.game || ''))) return json(400, { ok: false, error: 'bad_id' });
      await db(`user_games?user_id=eq.${uid}&id=eq.${q.game}`, { method: 'DELETE' });
      return json(200, { ok: true });
    }

    return json(405, { ok: false, error: 'method_not_allowed' });
  } catch {
    return json(503, { ok: false, error: 'sync_unavailable' });
  }
}
}

export const handler = createSyncHandler();
