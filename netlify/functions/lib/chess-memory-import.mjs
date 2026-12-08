import crypto from 'node:crypto';
import { Chess } from '../../../rules-src/chess-compat.mjs';
import { fetchChessComPage, cleanUsername, parseHeaders } from './puzzle-sources.mjs';
import { sameRecordedGame } from './chess-memory-pgn.mjs';
import { persistGamePlyFacts } from './chess-memory-plies.mjs';

const enc = encodeURIComponent;
const RESULT_RE = /^(?:1-0|0-1|1\/2-1\/2|\*)$/;
const MAX_PAGE_GAMES = 20;

function sha(text) { return crypto.createHash('sha256').update(text).digest('hex'); }
function normalizedRawPgn(pgn) { return String(pgn || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim(); }
function validRating(value) {
  const n = Number(value);
  return value !== null && value !== '' && Number.isInteger(n) && n >= 100 && n <= 4000 ? n : null;
}
function validDate(value) {
  const text = String(value || '').replace(/^(\d{4})\.(\d{2})\.(\d{2})$/, '$1-$2-$3');
  return /^\d{4}-\d\d-\d\d$/.test(text) && Number.isFinite(Date.parse(text + 'T00:00:00Z')) ? text : null;
}
export function canonicalizeGame(game) {
  const pgn = String(game?.pgn || '');
  const headers = game?.headers && typeof game.headers === 'object' ? game.headers : parseHeaders(pgn);
  const white = String(headers.White || '').trim();
  const black = String(headers.Black || '').trim();
  const date = validDate(headers.UTCDate || headers.Date);
  const rawFingerprint = sha('veyra-memory-raw-v1\n' + normalizedRawPgn(pgn));
  let legal = false;
  let initialFen = '';
  let moves = [];
  let fingerprint = rawFingerprint;
  try {
    const setupFen = String(headers.SetUp || '') === '1' ? String(headers.FEN || '') : '';
    const initial = setupFen ? new Chess(setupFen) : new Chess();
    initialFen = initial.fen();
    const replay = new Chess();
    replay.loadPgn(pgn);
    moves = replay.history();
    if (!moves.length) throw new Error('empty game');
    legal = true;
  } catch {}
  const sourceGameId = typeof game?.sourceGameId === 'string' && game.sourceGameId.trim()
    ? game.sourceGameId.trim().slice(0, 300) : null;
  const result = RESULT_RE.test(String(headers.Result || '')) ? String(headers.Result) : null;
  const userColor = game?.userColor === 'w' ? 'white' : game?.userColor === 'b' ? 'black' : null;
  const provider = ['chesscom', 'lichess', 'saved', 'dna'].includes(String(game?.provider || '').toLowerCase())
    ? String(game.provider).toLowerCase() : 'chesscom';
  const variant = String(game?.variant || headers.Variant || 'Standard');
  const standardVariant = variant.trim().toLowerCase() === 'standard' && String(headers.Variant || 'standard').trim().toLowerCase() === 'standard';
  const whiteRating = validRating(headers.WhiteElo);
  const blackRating = validRating(headers.BlackElo);
  const endTime = Number(game?.endTime);
  const playedAt = Number.isFinite(endTime) && endTime > 0 ? new Date(endTime * 1000).toISOString() : null;
  if (legal) fingerprint = sha([
    'veyra-memory-legal-v1', initialFen, white.toLowerCase(), black.toLowerCase(), date || '', playedAt || '', moves.join(' '),
  ].join('\n'));
  const timeClass = ['bullet', 'blitz', 'rapid', 'classical', 'daily'].includes(String(game?.providerTimeClass || '').toLowerCase())
    ? String(game.providerTimeClass).toLowerCase() : null;
  const gameJson = {
    provider, sourceGameId, sourceUrl: game?.url || null, fingerprint, pgn,
    playedAt, sourceCreatedAt: Number.isSafeInteger(game?.createdAt) && game.createdAt > 0 ? new Date(game.createdAt).toISOString() : null,
    sourceSpeed: typeof game?.sourceSpeed === 'string' ? game.sourceSpeed.slice(0, 32) : null,
    sourceClocksCentiseconds: Array.isArray(game?.clocks) && game.clocks.every(value => Number.isInteger(value) && value >= 0 && value <= 8640000) ? game.clocks.slice(0, 6000) : null,
    timeClass, timeControl: headers.TimeControl || null, playerColor: userColor, result,
    white, black, whiteRating, blackRating,
    plyCount: legal && standardVariant ? moves.length : null,
    plyFactsStatus: !legal ? 'invalid' : standardVariant ? 'pending' : 'unsupported_variant',
    trainingEligible: ['chesscom', 'lichess'].includes(provider) && legal && standardVariant && game?.trainingExcluded !== true && userColor !== null,
    userRating: userColor === 'white' ? whiteRating : userColor === 'black' ? blackRating : null,
    opponentRating: userColor === 'white' ? blackRating : userColor === 'black' ? whiteRating : null,
    variant,
    legalPgn: legal,
  };
  // A re-export without its provider ID is a duplicate only when a finish timestamp
  // supports the player/date/move match. Same-day rematches otherwise stay distinct.
  const strongFallbackMatch = Boolean(legal && white && black && date && playedAt && moves.length);
  const identityKey = sourceGameId
    ? provider + ':' + sha(sourceGameId)
    : (strongFallbackMatch ? 'pgn:' + fingerprint : 'raw:' + rawFingerprint);
  return { identityKey, sourceGameId, fingerprint, gameJson, rawFingerprint, strongFallbackMatch, legal };
}

function rowIdentity(url, userId, username) {
  return `${url}?select=*&user_id=eq.${enc(userId)}&username=eq.${enc(username)}&limit=1`;
}
export async function getChessMemoryImportState(db, userId, username) {
  const clean = cleanUsername(username);
  if (!clean) return null;
  const rows = await db(rowIdentity('user_chess_memory_imports', userId, clean.toLowerCase()));
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function ensureImportState(db, userId, username) {
  const clean = cleanUsername(username);
  if (!clean) throw new Error('bad_username');
  const normalized = clean.toLowerCase();
  let state = await getChessMemoryImportState(db, userId, normalized);
  if (state) return state;
  await db('user_chess_memory_imports?on_conflict=user_id,username', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, username: normalized, cursor: {}, completed: false, revision: 0 }),
  });
  state = await getChessMemoryImportState(db, userId, normalized);
  if (!state) throw new Error('import_state_unavailable');
  return state;
}

async function claimImport(db, userId, username, now) {
  const state = await ensureImportState(db, userId, username);
  if (state.completed) return { completed: true, state };
  const leaseUntil = Date.parse(String(state.lease_until || ''));
  if (Number.isFinite(leaseUntil) && leaseUntil > now.getTime()) return { busy: true, state };
  const leaseId = crypto.randomUUID();
  const nowIso = now.toISOString();
  const next = { lease_id: leaseId, lease_until: new Date(now.getTime() + 90000).toISOString(), revision: Number(state.revision || 0) + 1, updated_at: nowIso };
  const base = `user_chess_memory_imports?user_id=eq.${enc(userId)}&username=eq.${enc(String(state.username))}&revision=eq.${enc(state.revision || 0)}`;
  for (const leaseFilter of ['lease_until=is.null', `lease_until=lt.${enc(nowIso)}`]) {
    const rows = await db(`${base}&${leaseFilter}`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(next),
    });
    if (Array.isArray(rows) && rows[0]) return { state: rows[0], leaseId };
  }
  return { busy: true, state: await getChessMemoryImportState(db, userId, username) };
}

async function releaseImport(db, userId, username, leaseId, revision, error, now) {
  if (!leaseId) return;
  try {
    await db(`user_chess_memory_imports?user_id=eq.${enc(userId)}&username=eq.${enc(username)}&lease_id=eq.${enc(leaseId)}&revision=eq.${enc(revision)}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ lease_id: null, lease_until: null, revision: Number(revision) + 1, updated_at: now.toISOString(), last_error: String(error || '').slice(0, 200) || null }),
    });
  } catch {}
}

async function findBySourceId(db, userId, sourceGameId) {
  const rows = await db(`user_chess_memory_games?select=identity_key,import_batch_key,source_game_id,game_json&user_id=eq.${enc(userId)}&provider=eq.chesscom&source_game_id=eq.${enc(sourceGameId)}&limit=1`);
  return Array.isArray(rows) ? rows[0] || null : null;
}
async function findByAlias(db, userId, sourceGameId) {
  const rows = await db(`user_chess_memory_aliases?select=identity_key,training_eligible,provider_verified,training_exclusion_reason&user_id=eq.${enc(userId)}&source=eq.chesscom&source_game_id=eq.${enc(sourceGameId)}&order=provider_verified.desc&limit=10`);
  return Array.isArray(rows) ? rows : [];
}
async function findGameByIdentity(db, userId, identityKey) {
  const rows = await db(`user_chess_memory_games?select=identity_key,source_game_id,import_batch_key,game_json&user_id=eq.${enc(userId)}&identity_key=eq.${enc(identityKey)}&limit=1`);
  return Array.isArray(rows) ? rows[0] || null : null;
}
async function saveChesscomAlias(db, userId, item) {
  if (!item.sourceGameId) return;
  const existingAliases = await findByAlias(db, userId, item.sourceGameId);
  const hasBotExclusion = existingAliases.some(alias => alias.training_exclusion_reason === 'bot_practice');
  const eligible = item.gameJson.trainingEligible && !hasBotExclusion;
  const exclusion = hasBotExclusion ? 'bot_practice' : (eligible ? null : (!item.legal ? 'illegal_pgn' : !item.gameJson.playerColor ? 'unknown_player' : 'unverified_source'));
  await db('user_chess_memory_aliases?on_conflict=user_id,source,source_game_id,identity_key', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify([{ user_id: userId, source: 'chesscom', source_game_id: item.sourceGameId, identity_key: item.identityKey, source_url: item.gameJson.sourceUrl || null, provider_verified: true, training_eligible: eligible, training_exclusion_reason: exclusion }]),
  });
  const update = { provider_verified: true, training_eligible: eligible, training_exclusion_reason: exclusion };
  for (const filter of ['training_exclusion_reason=is.null', 'training_exclusion_reason=neq.bot_practice']) {
    await db(`user_chess_memory_aliases?user_id=eq.${enc(userId)}&source=eq.chesscom&source_game_id=eq.${enc(item.sourceGameId)}&identity_key=eq.${enc(item.identityKey)}&${filter}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(update),
    });
  }
}
async function findByFingerprint(db, userId, fingerprint) {
  const rows = await db(`user_chess_memory_games?select=identity_key,import_batch_key,source_game_id&user_id=eq.${enc(userId)}&fingerprint=eq.${enc(fingerprint)}&limit=3`);
  return Array.isArray(rows) ? rows : [];
}

async function persistGame(db, userId, game, batchKey) {
  const item = canonicalizeGame(game);
  let sourceConflict = false;
  if (item.sourceGameId) {
    const aliases = await findByAlias(db, userId, item.sourceGameId);
    for (const alias of aliases) {
      const existing = await findGameByIdentity(db, userId, alias.identity_key);
      if (sameRecordedGame(item.gameJson.pgn, existing?.game_json?.pgn)) {
        await saveChesscomAlias(db, userId, { ...item, identityKey: alias.identity_key });
        if (item.gameJson.plyCount !== null) await persistGamePlyFacts(db, userId, alias.identity_key, item.gameJson.pgn, { variant: item.gameJson.variant });
        return { added: existing.import_batch_key === batchKey, duplicate: existing.import_batch_key !== batchKey, unverified: !item.legal };
      }
    }
    sourceConflict = aliases.length > 0;
    const existing = await findBySourceId(db, userId, item.sourceGameId);
    if (existing) {
      if (sameRecordedGame(item.gameJson.pgn, existing.game_json?.pgn)) {
        await saveChesscomAlias(db, userId, { ...item, identityKey: existing.identity_key });
        if (item.gameJson.plyCount !== null) await persistGamePlyFacts(db, userId, existing.identity_key, item.gameJson.pgn, { variant: item.gameJson.variant });
        return { added: existing.import_batch_key === batchKey, duplicate: existing.import_batch_key !== batchKey, unverified: !item.legal };
      }
      sourceConflict = true;
    }
  }
  if (!item.sourceGameId && item.strongFallbackMatch) {
    const matches = await findByFingerprint(db, userId, item.fingerprint);
    if (matches.length === 1 && !matches[0].source_game_id) {
      if (item.gameJson.plyCount !== null) await persistGamePlyFacts(db, userId, matches[0].identity_key, item.gameJson.pgn, { variant: item.gameJson.variant });
      return { added: matches[0].import_batch_key === batchKey, duplicate: matches[0].import_batch_key !== batchKey, unverified: false };
    }
    if (matches.length > 1) item.identityKey = 'ambiguous:' + item.rawFingerprint;
  }
  if (sourceConflict) {
    item.identityKey = 'conflict:' + sha('veyra-chesscom-source-conflict-v1\n' + item.sourceGameId + '\n' + item.rawFingerprint);
    item.gameJson.provenanceWarning = 'provider_source_content_mismatch';
  }
  const rows = await db('user_chess_memory_games?on_conflict=user_id,identity_key', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify([{
      user_id: userId, identity_key: item.identityKey, provider: 'chesscom', source_game_id: sourceConflict ? null : item.sourceGameId, import_batch_key: batchKey,
      fingerprint: item.fingerprint, game_json: item.gameJson,
    }]),
  });
  const stored = Array.isArray(rows) && rows[0] || await findGameByIdentity(db, userId, item.identityKey);
  const added = Array.isArray(rows) && rows.length > 0 || stored?.import_batch_key === batchKey;
  await saveChesscomAlias(db, userId, item);
  if (item.gameJson.plyCount !== null) await persistGamePlyFacts(db, userId, item.identityKey, item.gameJson.pgn, { variant: item.gameJson.variant });
  return { added, duplicate: !added, unverified: !item.legal };
}

export async function importNextChessComPage({ db, userId, username, fetchImpl = fetch, now = new Date(), pageSize = MAX_PAGE_GAMES, afterCheckpoint = null }) {
  if (!userId) throw new Error('user_required');
  const clean = cleanUsername(username);
  if (!clean) throw new Error('bad_username');
  const normalizedUsername = clean.toLowerCase();
  const claim = await claimImport(db, userId, normalizedUsername, now);
  if (claim.completed) return { status: 'complete', state: claim.state, added: 0, duplicates: 0, unverified: 0 };
  if (claim.busy) return { status: 'busy', state: claim.state, added: 0, duplicates: 0, unverified: 0 };
  const claimed = claim.state;
  let added = 0, duplicates = 0, unverified = 0;
  try {
    const page = await fetchChessComPage(clean, claimed.cursor || {}, Math.max(1, Math.min(MAX_PAGE_GAMES, pageSize)), fetchImpl);
    const cursor = claimed.cursor || {};
    const cursorKey = JSON.stringify(Object.fromEntries(Object.entries(cursor).sort(([a], [b]) => a.localeCompare(b))));
    const batchKey = sha('veyra-chess-memory-import-v1\n' + normalizedUsername + '\n' + cursorKey);
    const seenPageIdentities = new Set();
    for (const game of page.games) {
      const identity = canonicalizeGame(game).identityKey;
      if (seenPageIdentities.has(identity)) { duplicates++; continue; }
      seenPageIdentities.add(identity);
      const result = await persistGame(db, userId, game, batchKey);
      if (result.added) added++;
      if (result.duplicate) duplicates++;
      if (result.unverified) unverified++;
    }
    if (afterCheckpoint) await afterCheckpoint({ phase: 'before-checkpoint', state: claimed, page });
    const updated = {
      cursor: page.cursor, completed: Boolean(page.exhausted),
      games_seen: Number(claimed.games_seen || 0) + page.games.length,
      games_added: Number(claimed.games_added || 0) + added,
      games_duplicate: Number(claimed.games_duplicate || 0) + duplicates,
      games_unverified: Number(claimed.games_unverified || 0) + unverified,
      lease_id: null, lease_until: null, revision: Number(claimed.revision) + 1, updated_at: now.toISOString(), last_error: null,
    };
    const saved = await db(`user_chess_memory_imports?user_id=eq.${enc(userId)}&username=eq.${enc(normalizedUsername)}&lease_id=eq.${enc(claim.leaseId)}&revision=eq.${enc(claimed.revision)}`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(updated),
    });
    if (!Array.isArray(saved) || !saved[0]) throw new Error('checkpoint_not_confirmed');
    if (afterCheckpoint) await afterCheckpoint({ phase: 'after-checkpoint', state: saved[0], page });
    return { status: page.exhausted ? 'complete' : 'more', state: saved[0], added, duplicates, unverified, pageGames: page.games.length };
  } catch (error) {
    await releaseImport(db, userId, normalizedUsername, claim.leaseId, Number(claimed.revision), error?.message, now);
    throw error;
  }
}

export async function getChessMemoryStatus(db, userId, username) {
  const state = await getChessMemoryImportState(db, userId, username);
  if (!state) return { state: null };
  return { state: chessMemoryStatusDto(state) };
}

export function chessMemoryStatusDto(state, now = Date.now()) {
  if (!state) return null;
  return {
    username: state.username, cursor: state.cursor || {}, completed: Boolean(state.completed),
    gamesSeen: Number(state.games_seen || 0), gamesAdded: Number(state.games_added || 0),
    gamesDuplicate: Number(state.games_duplicate || 0), gamesUnverified: Number(state.games_unverified || 0),
    updatedAt: state.updated_at || null, busy: Boolean(state.lease_until && Date.parse(state.lease_until) > now),
  };
}
