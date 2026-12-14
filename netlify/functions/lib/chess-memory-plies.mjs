import crypto from 'node:crypto';
import { inspectMemoryPgnForRead, isMemoryPgnTrainingValid, memoryDate, sameRecordedGame, validateMemoryPgn } from './chess-memory-pgn.mjs';

const enc = encodeURIComponent;
const MAX_GAME_PLIES = 10000;
const BACKFILL_PAGE = 5;
const BACKFILL_LEASE_MS = 90000;
const READ_PAGE = 1;
const PLY_RESPONSE_PAGE = 100;
const READ_SCAN_PAGE = 100;
const POSTGREST_PAGE = 1000;
const MAX_JOIN_ROWS = 250000;
function safeText(value, maxLength) { return typeof value === 'string' ? value.slice(0, maxLength) : null; }

// memory-material-v1 is an annotation of the position before a move. A custom
// black start or a promotion can change the phase independently of plyIndex.
const PHASE_POINTS = { n: 3, b: 3, r: 5, q: 9 };
export function memoryPhase(fen) {
  if (typeof fen !== 'string' || fen.length > 200) return null;
  const fields = fen.split(' ');
  if (fields.length !== 6) return null;
  const [position, turn, rights, ep, halfmove, fullmove] = fields;
  if (!/^[wb]$/.test(turn) || !rights || !/^(?:-|K?Q?k?q?)$/.test(rights) ||
      !/^(?:-|[a-h][36])$/.test(ep) || !/^\d+$/.test(halfmove) ||
      !/^[1-9]\d*$/.test(fullmove) || !Number.isSafeInteger(Number(fullmove))) return null;
  const ranks = position.split('/');
  if (ranks.length !== 8 || /[1-8]{2}/.test(position)) return null;
  let points = 0, whiteKings = 0, blackKings = 0;
  for (const rank of ranks) {
    let squares = 0;
    for (const piece of rank) {
      if (piece >= '1' && piece <= '8') { squares += Number(piece); continue; }
      if (!/[pnbrqk]/i.test(piece)) return null;
      if (piece === 'K') whiteKings++;
      if (piece === 'k') blackKings++;
      points += PHASE_POINTS[piece.toLowerCase()] || 0;
      squares++;
    }
    if (squares !== 8) return null;
  }
  if (whiteKings !== 1 || blackKings !== 1) return null;
  if (points <= 16) return 'endgame';
  return Number(fullmove) <= 12 ? 'opening' : 'middlegame';
}

export function extractPlyFacts(pgn, { variant = 'standard', validation = null } = {}) {
  // The replay implementation below models standard chess only. A PGN that
  // happens to parse under those rules is not proof that a variant game did.
  if (String(variant || 'standard').trim().toLowerCase() !== 'standard') return null;
  if (typeof pgn !== 'string' || !pgn.trim()) return null;
  const parsed = validation || validateMemoryPgn(pgn);
  if (!parsed.legal || parsed.moves.length > MAX_GAME_PLIES ||
      String(parsed.headers?.Variant || 'standard').trim().toLowerCase() !== 'standard') return null;
  const facts = [];
  for (let index = 0; index < parsed.moves.length; index++) {
    const move = parsed.moves[index];
    const uci = String(move.lan || `${move.from}${move.to}${move.promotion || ''}`).toLowerCase();
    const fen = String(move.before || '');
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci) || !fen || fen.length > 200 || !['w', 'b'].includes(move.color)) return null;
    facts.push({ ply_index: index, fen_before: fen, played_uci: uci, mover_color: move.color });
  }
  return facts.length ? facts : null;
}

export async function persistGamePlyFacts(db, userId, identityKey, pgn, { variant = 'standard', validatedFacts = null } = {}) {
  if (!userId || !identityKey) throw new Error('memory_game_required');
  const facts = validatedFacts || extractPlyFacts(pgn, { variant });
  if (!facts) throw new Error('legal_ply_replay_failed');
  for (let offset = 0; offset < facts.length; offset += 250) {
    const chunk = facts.slice(offset, offset + 250).map(row => ({ user_id: userId, identity_key: identityKey, ...row }));
    await db('user_chess_memory_plies?on_conflict=user_id,identity_key,ply_index', {
      method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: JSON.stringify(chunk),
    });
  }
  // Read-back rejects missing rows or a retry that collided with different moves.
  for (let offset = 0; offset < facts.length; offset += 250) {
    const end = Math.min(facts.length, offset + 250);
    const rows = await db(`user_chess_memory_plies?select=ply_index,fen_before,played_uci,mover_color&user_id=eq.${enc(userId)}&identity_key=eq.${enc(identityKey)}&ply_index=gte.${offset}&ply_index=lt.${end}&order=ply_index.asc`);
    if (!Array.isArray(rows) || rows.length !== end - offset) throw new Error('memory_plies_not_confirmed');
    for (let i = 0; i < rows.length; i++) {
      const expected = facts[offset + i], actual = rows[i];
      if (Number(actual.ply_index) !== expected.ply_index || actual.fen_before !== expected.fen_before ||
          actual.played_uci !== expected.played_uci || actual.mover_color !== expected.mover_color) throw new Error('memory_plies_mismatch');
    }
  }
  return facts.length;
}

// Only the server can certify a projection. Avoid a full-row PATCH or a PGN in
// a URL, and do not advance the import cursor on a conflicting concurrent edit.
async function commitValidation(db, userId, identityKey, current, status, count = null) {
  const legal = status !== 'invalid';
  const matches = row => row?.legalPgn === legal && row.plyCount === count && row.plyFactsStatus === status &&
    row.memoryPgnValidation?.version === 1 && row.memoryPgnValidation.legal === legal;
  if (matches(current)) return;
  const updated = await db('rpc/repair_user_chess_memory_validation', {
    method: 'POST', body: JSON.stringify({ p_user_id: userId, p_identity_key: identityKey,
      p_expected: current, p_status: status, p_ply_count: count }),
  });
  if (updated === true) return;
  const rows = await db(`user_chess_memory_games?select=game_json&user_id=eq.${enc(userId)}&identity_key=eq.${enc(identityKey)}&limit=1`);
  const latest = rows?.[0]?.game_json;
  if (!matches(latest) || latest.pgn !== current.pgn || latest.variant !== current.variant) {
    throw new Error('memory_validation_conflict');
  }
}

// A provider may re-export the same game with different annotations. Always
// certify the actual archived bytes, never a claimed URL or another variant.
export async function projectImportedPlies(db, userId, identityKey, item, stored) {
  if (typeof stored?.pgn !== 'string') throw new Error('memory_source_not_confirmed');
  const exact = stored.pgn === item.gameJson.pgn;
  if (!exact && !sameRecordedGame(stored.pgn, item.gameJson.pgn)) throw new Error('memory_source_mismatch');
  if (!item.plyFacts || String(stored.variant || 'standard').trim().toLowerCase() !== 'standard') return;
  const facts = exact ? item.plyFacts : extractPlyFacts(stored.pgn, { variant: stored.variant });
  if (!facts) return;
  const count = await persistGamePlyFacts(db, userId, identityKey, stored.pgn, { validatedFacts: facts });
  await commitValidation(db, userId, identityKey, stored, 'ready', count);
}

const gamePath = (userId, after, limit, identityKey = '') => `user_chess_memory_games?select=identity_key,provider,source_game_id,fingerprint,game_json&user_id=eq.${enc(userId)}${identityKey ? `&identity_key=eq.${enc(identityKey)}` : after ? `&identity_key=gt.${enc(after)}` : ''}&order=identity_key.asc&limit=${limit}`;
function inFilter(values) {
  return `in.${encodeURIComponent(`(${values.map(value => `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')})`)}`;
}
function clockAt(game, status, index) {
  const count = game.plyCount;
  const cs = game.sourceClocksCentiseconds;
  if (Array.isArray(cs) && cs.length === count && Number.isInteger(cs[index]) && cs[index] >= 0 && cs[index] <= 8640000) {
    return { clockSecondsAfter: cs[index] / 100, clockSource: 'provider' };
  }
  for (const readings of [game.pgnClocksAfterSeconds, status.clockSecondsAfter]) {
    if (Array.isArray(readings) && readings.length === count && Number.isFinite(readings[index]) && readings[index] >= 0) {
      return { clockSecondsAfter: readings[index], clockSource: 'pgn' };
    }
  }
  return { clockSecondsAfter: null, clockSource: null };
}

function summarizeGame(row, moves, engineRows = [], aliasFlags = {}, { plyAfter = 0, plyLimit = PLY_RESPONSE_PAGE, projectionReady = false, memoryStatus = { legal: false, standard: false } } = {}) {
  const original = row.game_json || {};
  const context = aliasFlags.providerContext;
  // Trust only the whitelisted facts returned by the private alias join.
  // Preserve the archived payload and expose the effective fields in the DTO.
  const game = context ? { ...original, ...context } : original;
  const projectionAllowed = memoryStatus.legal && memoryStatus.standard;
  const visibleMoves = projectionAllowed ? moves : [];
  const observations = new Map();
  for (const decision of engineRows) {
    const key = Number(decision.ply_index);
    if (!observations.has(key)) observations.set(key, []);
    observations.get(key).push({
      engineVersion: safeText(decision.engine_version, 100), analysisSchemaVersion: Number(decision.analysis_schema_version),
      classification: safeText(decision.classification, 32), whiteChanceBefore: decision.white_chance_before,
      whiteChanceAfter: decision.white_chance_after, clockSeconds: decision.clock_seconds, cpLoss: decision.cp_loss,
    });
  }
  return {
    identityKey: row.identity_key, provider: row.provider, sourceGameId: row.source_game_id || game.sourceGameId || null,
    fingerprint: row.fingerprint, date: memoryDate(game.date) ?? memoryStatus.date ?? null, playedAt: safeText(game.playedAt, 40),
    sourceCreatedAt: safeText(game.sourceCreatedAt, 40), verifiedProvider: aliasFlags.providerSource || null,
    timeClass: safeText(game.timeClass, 24), timeControl: safeText(game.timeControl, 64), result: safeText(game.result, 8),
    white: safeText(game.white, 100), black: safeText(game.black, 100), playerColor: safeText(game.playerColor, 8),
    whiteRating: game.whiteRating ?? null, blackRating: game.blackRating ?? null, variant: safeText(game.variant, 48),
    trainingEligible: Boolean(aliasFlags.trainingEligible && projectionAllowed), botPractice: Boolean(aliasFlags.botPractice), legalPgn: Boolean(memoryStatus.legal),
    phaseRule: 'memory-material-v1',
    plies: visibleMoves.map(move => ({ plyIndex: Number(move.ply_index), fenBefore: move.fen_before,
      phase: memoryPhase(move.fen_before),
      uci: move.played_uci, moverColor: move.mover_color, ...clockAt(game, memoryStatus, Number(move.ply_index)),
      engineObservations: observations.get(Number(move.ply_index)) || [] })),
    pliesReady: projectionAllowed && projectionReady && Number.isInteger(Number(game.plyCount)) && Number(game.plyCount) > 0 &&
      visibleMoves.length === Math.max(0, Math.min(Number(game.plyCount), plyAfter + plyLimit) - plyAfter) &&
      visibleMoves.every((move, index) => Number(move.ply_index) === plyAfter + index),
    loadedPlyOffset: projectionAllowed ? plyAfter : 0, totalPlyCount: projectionAllowed ? Number(game.plyCount) || 0 : 0,
  };
}

function pagePlies(game, plyAfter = 0, requestedLimit = PLY_RESPONSE_PAGE) {
  const limit = Math.max(1, Math.min(PLY_RESPONSE_PAGE, Number(requestedLimit) || PLY_RESPONSE_PAGE));
  const start = Math.max(0, Number(plyAfter) || 0);
  const end = Math.min(game.totalPlyCount, start + limit);
  return { ...game, plies: game.plies.slice(0, limit), plyOffset: start,
    pliesComplete: game.pliesReady && end >= game.totalPlyCount,
    nextPlyOffset: game.pliesReady && end < game.totalPlyCount ? end : null };
}

async function attachPliesAndDecisions(db, userId, games, { plyAfter = 0, plyLimit = PLY_RESPONSE_PAGE } = {}) {
  const readStatus = new Map(games.map(game => [game.identity_key, inspectMemoryPgnForRead(game.game_json || {})]));
  const safeGames = games.filter(game => {
    const status = readStatus.get(game.identity_key);
    return status.legal && status.standard;
  });
  const keys = safeGames.map(game => game.identity_key);
  if (!keys.length) return new Map(games.map(game => [game.identity_key, summarizeGame(game, [], [], {}, { plyAfter, plyLimit, memoryStatus: readStatus.get(game.identity_key) })]));
  const filter = inFilter(keys);
  const startPly = Math.max(0, Number(plyAfter) || 0);
  const endPly = startPly + Math.max(1, Math.min(PLY_RESPONSE_PAGE, Number(plyLimit) || PLY_RESPONSE_PAGE));
  const readAll = async table => {
    const all = [];
    for (let offset = 0; ; offset += POSTGREST_PAGE) {
      const select = table === 'user_chess_memory_plies'
        ? 'identity_key,ply_index,fen_before,played_uci,mover_color'
        : 'identity_key,engine_version,analysis_schema_version,ply_index,classification,white_chance_before,white_chance_after,clock_seconds,cp_loss';
      const rows = await db(`${table}?select=${select}&user_id=eq.${enc(userId)}&identity_key=${filter}&ply_index=gte.${startPly}&ply_index=lt.${endPly}&order=identity_key.asc,ply_index.asc${table === 'user_chess_memory_decisions' ? ',engine_version.asc,analysis_schema_version.asc' : ''}&limit=${POSTGREST_PAGE}&offset=${offset}`);
      const page = Array.isArray(rows) ? rows : [];
      all.push(...page);
      if (all.length > MAX_JOIN_ROWS) throw new Error('memory_read_page_too_large');
      if (page.length < POSTGREST_PAGE) return all;
    }
  };
  const [plyRows, decisionRows] = await Promise.all([readAll('user_chess_memory_plies'), readAll('user_chess_memory_decisions')]);
  // Older writes may have complete rows but no ready marker. For those games,
  // verify the narrow ordered ply index once; a requested page alone cannot
  // prove that later plies exist.
  const pendingGames = safeGames.filter(game => game.game_json?.plyFactsStatus !== 'ready');
  const verifiedLegacyKeys = new Set();
  if (pendingGames.length) {
    const pendingKeys = new Set(pendingGames.map(game => game.identity_key));
    const indexes = [];
    for (let offset = 0; ; offset += POSTGREST_PAGE) {
      const rows = await db(`user_chess_memory_plies?select=identity_key,ply_index&user_id=eq.${enc(userId)}&identity_key=${inFilter([...pendingKeys])}&order=identity_key.asc,ply_index.asc&limit=${POSTGREST_PAGE}&offset=${offset}`);
      const page = Array.isArray(rows) ? rows : [];
      indexes.push(...page);
      if (indexes.length > MAX_JOIN_ROWS) throw new Error('memory_read_page_too_large');
      if (page.length < POSTGREST_PAGE) break;
    }
    for (const game of pendingGames) {
      const rows = indexes.filter(row => row.identity_key === game.identity_key).map(row => Number(row.ply_index));
      const expected = Number(game.game_json?.plyCount);
      if (Number.isInteger(expected) && expected > 0 && rows.length === expected && rows.every((index, position) => index === position)) verifiedLegacyKeys.add(game.identity_key);
    }
  }
  const pliesByKey = new Map(), decisionsByKey = new Map();
  for (const row of Array.isArray(plyRows) ? plyRows : []) {
    if (!pliesByKey.has(row.identity_key)) pliesByKey.set(row.identity_key, []);
    pliesByKey.get(row.identity_key).push(row);
  }
  for (const row of Array.isArray(decisionRows) ? decisionRows : []) {
    if (!decisionsByKey.has(row.identity_key)) decisionsByKey.set(row.identity_key, []);
    decisionsByKey.get(row.identity_key).push(row);
  }
  const flags = await getAliasFlags(db, userId, keys, true);
  return new Map(games.map(game => [game.identity_key,
    summarizeGame(game, pliesByKey.get(game.identity_key) || [], decisionsByKey.get(game.identity_key) || [], flags.get(game.identity_key) || {}, {
      plyAfter, plyLimit, memoryStatus: readStatus.get(game.identity_key),
      projectionReady: game.game_json?.plyFactsStatus === 'ready' || verifiedLegacyKeys.has(game.identity_key),
    })]));
}

export async function getMemoryHistoryPage(db, userId, { after = '', identityKey = '', limit = READ_PAGE, plyAfter = 0, plyLimit = PLY_RESPONSE_PAGE } = {}) {
  if (!userId) throw new Error('user_required');
  if (after && (typeof after !== 'string' || after.length > 300)) throw new Error('bad_memory_cursor');
  if (identityKey && (typeof identityKey !== 'string' || identityKey.length > 300)) throw new Error('bad_memory_cursor');
  const pageLimit = Math.max(1, Math.min(READ_PAGE, Number(limit) || READ_PAGE));
  const requestedPlyAfter = identityKey ? plyAfter : 0;
  const rows = await db(gamePath(userId, after, pageLimit, identityKey));
  const games = Array.isArray(rows) ? rows : [];
  const joined = await attachPliesAndDecisions(db, userId, games, { plyAfter: requestedPlyAfter, plyLimit });
  return { games: games.map(row => pagePlies(joined.get(row.identity_key), requestedPlyAfter, plyLimit)),
    nextCursor: identityKey ? null : (games.length === pageLimit ? games.at(-1).identity_key : null) };
}

async function getAliasFlags(db, userId, identityKeys, withContext = false) {
  if (!identityKeys.length) return new Map();
  const rows = await db('rpc/get_user_chess_memory_alias_flags', {
    method: 'POST', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ p_user_id: userId, p_identity_keys: identityKeys, ...(withContext ? { p_with_context: true } : {}) }),
  });
  return new Map((Array.isArray(rows) ? rows : []).map(row => [row.identity_key, {
    trainingEligible: row.provider_eligible === true && row.bot_practice !== true,
    botPractice: row.bot_practice === true,
    providerContext: row.provider_context || null,
    providerSource: row.provider_source || null,
  }]));
}
async function eligibleIdentityKeys(db, userId, identityKeys) {
  const flags = await getAliasFlags(db, userId, identityKeys);
  return new Set([...flags].filter(([, value]) => value.trainingEligible).map(([key]) => key));
}

export async function getTrainingMemoryPage(db, userId, { after = '', identityKey = '', limit = READ_PAGE, plyAfter = 0, plyLimit = PLY_RESPONSE_PAGE } = {}) {
  if (!userId) throw new Error('user_required');
  if (after && (typeof after !== 'string' || after.length > 300)) throw new Error('bad_memory_cursor');
  if (identityKey && (typeof identityKey !== 'string' || identityKey.length > 300)) throw new Error('bad_memory_cursor');
  const pageLimit = Math.max(1, Math.min(READ_PAGE, Number(limit) || READ_PAGE));
  const requestedPlyAfter = identityKey ? plyAfter : 0;
  const candidates = await db(gamePath(userId, after, READ_SCAN_PAGE, identityKey));
  const rows = Array.isArray(candidates) ? candidates : [];
  const structurallyEligible = rows.filter(row => isMemoryPgnTrainingValid(row.game_json || {}));
  const eligible = await eligibleIdentityKeys(db, userId, structurallyEligible.map(row => row.identity_key));
  const trainingGames = structurallyEligible.filter(row => eligible.has(row.identity_key)).slice(0, pageLimit + 1);
  const joined = await attachPliesAndDecisions(db, userId, trainingGames, { plyAfter: requestedPlyAfter, plyLimit });
  // Eligibility can change between the candidate scan and this joined read.
  // The latter RPC is authoritative for the response; never upgrade a false
  // result simply because this game passed the earlier candidate filter.
  const currentlyEligible = trainingGames.filter(row => joined.get(row.identity_key)?.trainingEligible);
  const selected = [];
  let blocked = false;
  for (const row of currentlyEligible) {
    const game = joined.get(row.identity_key);
    if (!game?.pliesReady) { blocked = true; break; }
    if (selected.length < pageLimit) selected.push(game);
    else break;
  }
  const blockedIdentity = blocked ? currentlyEligible[selected.length]?.identity_key : null;
  const scannedCursor = trainingGames.at(-1)?.identity_key || after || null;
  let nextCursor;
  if (blockedIdentity) nextCursor = selected.at(-1)?.identityKey || after || null;
  else if (currentlyEligible.length > pageLimit) nextCursor = selected.at(-1)?.identityKey || after || null;
  else if (trainingGames.length === pageLimit + 1) nextCursor = selected.at(-1)?.identityKey || scannedCursor;
  else nextCursor = rows.length === READ_SCAN_PAGE ? rows.at(-1).identity_key : null;
  return { games: selected.map(game => pagePlies({ ...game, trainingEligible: true }, requestedPlyAfter, plyLimit)),
    nextCursor: identityKey ? null : nextCursor, needsBackfill: Boolean(blockedIdentity) };
}

function stateDto(state, now = Date.now()) {
  if (!state) return null;
  return { cursor: state.cursor || {}, completed: Boolean(state.completed), gamesSeen: Number(state.games_seen || 0),
    gamesUnverified: Number(state.games_unverified || 0), updatedAt: state.updated_at || null,
    busy: Boolean(state.lease_until && Date.parse(state.lease_until) > now) };
}
async function readBackfillState(db, userId) {
  const rows = await db(`user_chess_memory_ply_backfill?select=*&user_id=eq.${enc(userId)}&limit=1`);
  return Array.isArray(rows) ? rows[0] || null : null;
}
async function ensureBackfillState(db, userId) {
  let state = await readBackfillState(db, userId);
  if (state) return state;
  await db('user_chess_memory_ply_backfill?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, cursor: {}, completed: false, revision: 0 }) });
  state = await readBackfillState(db, userId);
  if (!state) throw new Error('ply_backfill_state_unavailable');
  return state;
}
async function claimBackfill(db, userId, now) {
  const state = await ensureBackfillState(db, userId);
  if (state.completed) return { completed: true, state };
  if (Date.parse(state.lease_until || '') > now.getTime()) return { busy: true, state };
  const leaseId = crypto.randomUUID();
  const base = `user_chess_memory_ply_backfill?user_id=eq.${enc(userId)}&revision=eq.${enc(state.revision || 0)}`;
  for (const leaseFilter of ['lease_until=is.null', `lease_until=lt.${enc(now.toISOString())}`]) {
    const rows = await db(`${base}&${leaseFilter}`, { method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ lease_id: leaseId, lease_until: new Date(now.getTime() + BACKFILL_LEASE_MS).toISOString(), revision: Number(state.revision || 0) + 1, updated_at: now.toISOString() }) });
    if (Array.isArray(rows) && rows[0]) return { state: rows[0], leaseId };
  }
  return { busy: true, state: await readBackfillState(db, userId) };
}
async function releaseBackfill(db, userId, claim, now, error) {
  try {
    await db(`user_chess_memory_ply_backfill?user_id=eq.${enc(userId)}&lease_id=eq.${enc(claim.leaseId)}&revision=eq.${enc(claim.state.revision)}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ lease_id: null, lease_until: null, revision: Number(claim.state.revision) + 1, last_error: String(error || '').slice(0, 200), updated_at: now.toISOString() }),
    });
  } catch {}
}
export async function getPlyBackfillStatus(db, userId) {
  if (!userId) throw new Error('user_required');
  return { state: stateDto(await readBackfillState(db, userId)) };
}
export async function backfillPlyPage({ db, userId, pageSize = BACKFILL_PAGE, now = new Date(), afterCheckpoint = null } = {}) {
  if (!userId) throw new Error('user_required');
  const limit = Math.max(1, Math.min(BACKFILL_PAGE, Number(pageSize) || BACKFILL_PAGE));
  const claim = await claimBackfill(db, userId, now);
  if (claim.completed) return { status: 'complete', state: stateDto(claim.state), gamesProcessed: 0, unverified: 0 };
  if (claim.busy) return { status: 'busy', state: stateDto(claim.state), gamesProcessed: 0, unverified: 0 };
  const cursor = String(claim.state.cursor?.afterIdentityKey || '');
  try {
    const rows = await db(`user_chess_memory_games?select=identity_key,game_json&user_id=eq.${enc(userId)}${cursor ? `&identity_key=gt.${enc(cursor)}` : ''}&order=identity_key.asc&limit=${limit}`);
    const games = Array.isArray(rows) ? rows : [];
    let unverified = 0;
    for (const game of games) {
      const pgn = typeof game.game_json?.pgn === 'string' ? game.game_json.pgn : '';
      const variant = String(game.game_json?.variant || 'standard');
      const validation = validateMemoryPgn(pgn);
      const standardVariant = variant.trim().toLowerCase() === 'standard' &&
        String(validation.headers?.Variant || 'standard').trim().toLowerCase() === 'standard';
      const unsupportedVariant = validation.legal && !standardVariant;
      const facts = validation.legal && standardVariant ? extractPlyFacts(pgn, { variant, validation }) : null;
      if (!facts) {
        unverified++;
        await commitValidation(db, userId, game.identity_key, game.game_json, unsupportedVariant ? 'unsupported_variant' : 'invalid');
        continue;
      }
      await persistGamePlyFacts(db, userId, game.identity_key, pgn, { variant, validatedFacts: facts });
      await commitValidation(db, userId, game.identity_key, game.game_json, 'ready', facts.length);
    }
    if (afterCheckpoint) await afterCheckpoint({ phase: 'before-checkpoint', games, state: claim.state });
    const lastIdentityKey = games.at(-1)?.identity_key || cursor;
    const updated = { cursor: { afterIdentityKey: lastIdentityKey }, completed: games.length < limit,
      games_seen: Number(claim.state.games_seen || 0) + games.length,
      games_unverified: Number(claim.state.games_unverified || 0) + unverified,
      lease_id: null, lease_until: null, revision: Number(claim.state.revision) + 1, last_error: null, updated_at: now.toISOString() };
    const saved = await db(`user_chess_memory_ply_backfill?user_id=eq.${enc(userId)}&lease_id=eq.${enc(claim.leaseId)}&revision=eq.${enc(claim.state.revision)}`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(updated),
    });
    if (!Array.isArray(saved) || !saved[0]) throw new Error('ply_backfill_checkpoint_not_confirmed');
    return { status: updated.completed ? 'complete' : 'more', state: stateDto(saved[0]), gamesProcessed: games.length, unverified };
  } catch (error) {
    await releaseBackfill(db, userId, claim, now, error?.message);
    throw error;
  }
}
