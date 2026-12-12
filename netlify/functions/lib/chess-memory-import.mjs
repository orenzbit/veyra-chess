import crypto from 'node:crypto';
import { cleanUsername, parseHeaders } from './puzzle-sources.mjs';
import { fetchChessComMemoryPage } from './chess-memory-chesscom.mjs';
import { continuedCursor, providerCursor, refreshFields } from './chess-memory-refresh.mjs';
import { memoryDate, sameRecordedGame, validateMemoryPgn } from './chess-memory-pgn.mjs';
import { extractPlyFacts, projectImportedPlies } from './chess-memory-plies.mjs';

const enc = encodeURIComponent;
const RESULT_RE = /^(?:1-0|0-1|1\/2-1\/2|\*)$/;
const MAX_PAGE_GAMES = 20;

function sha(text) { return crypto.createHash('sha256').update(text).digest('hex'); }
function normalizedRawPgn(pgn) { return String(pgn || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim(); }
function validRating(value) {
  const n = Number(value);
  return value !== null && value !== '' && Number.isInteger(n) && n >= 100 && n <= 4000 ? n : null;
}
function sourceTimestamp(millis) {
  return Number.isSafeInteger(millis) && millis > 0 && millis <= 8640000000000000
    ? new Date(millis).toISOString() : null;
}
export function canonicalizeGame(game) {
  const pgn = String(game?.pgn || '');
  const validation = validateMemoryPgn(pgn);
  const headers = validation.headers || parseHeaders(pgn);
  const white = String(headers.White || '').trim();
  const black = String(headers.Black || '').trim();
  const date = memoryDate(headers.UTCDate || headers.Date);
  const rawFingerprint = sha('veyra-memory-raw-v1\n' + normalizedRawPgn(pgn));
  const legal = validation.legal;
  const initialFen = validation.initialFen || '';
  const moves = legal ? validation.moves.map(move => move.san) : [];
  let fingerprint = rawFingerprint;
  const sourceGameId = typeof game?.sourceGameId === 'string' && game.sourceGameId.trim()
    ? game.sourceGameId.trim().slice(0, 300) : null;
  const result = RESULT_RE.test(String(headers.Result || '')) ? String(headers.Result) : null;
  const userColor = game?.userColor === 'w' ? 'white' : game?.userColor === 'b' ? 'black' : null;
  const provider = ['chesscom', 'lichess', 'saved', 'dna'].includes(String(game?.provider || '').toLowerCase())
    ? String(game.provider).toLowerCase() : 'chesscom';
  const variant = String(game?.variant || headers.Variant || 'Standard');
  const standardVariant = variant.trim().toLowerCase() === 'standard' && String(headers.Variant || 'standard').trim().toLowerCase() === 'standard';
  const plyFacts = legal && standardVariant ? extractPlyFacts(pgn, { variant, validation }) : null;
  const whiteRating = validRating(headers.WhiteElo) ?? validRating(game?.whiteRating);
  const blackRating = validRating(headers.BlackElo) ?? validRating(game?.blackRating);
  const endTime = Number(game?.endTime);
  const playedAt = sourceTimestamp(endTime * 1000);
  if (legal) fingerprint = sha([
    'veyra-memory-legal-v1', initialFen, white.toLowerCase(), black.toLowerCase(), date || '', playedAt || '', moves.join(' '),
  ].join('\n'));
  const timeClass = ['bullet', 'blitz', 'rapid', 'classical', 'daily'].includes(String(game?.providerTimeClass || '').toLowerCase())
    ? String(game.providerTimeClass).toLowerCase() : null;
  const gameJson = {
    provider, sourceGameId, sourceUrl: game?.url || null, fingerprint, pgn,
    date, playedAt, sourceCreatedAt: sourceTimestamp(game?.createdAt),
    sourceSpeed: typeof game?.sourceSpeed === 'string' ? game.sourceSpeed.slice(0, 32) : null,
    sourceClocksCentiseconds: Array.isArray(game?.clocks) && game.clocks.every(value => Number.isInteger(value) && value >= 0 && value <= 8640000) ? game.clocks.slice(0, 6000) : null,
    timeClass, timeControl: headers.TimeControl || game?.timeControl || null, playerColor: userColor, result,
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
  return { identityKey, sourceGameId, fingerprint, gameJson, rawFingerprint, strongFallbackMatch, legal, validation, plyFacts };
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

// An unverified local link may be wrong. Once a provider has confirmed the
// identity, however, a different mainline must not create a second grant.
export async function matchVerifiedProviderGame(db, userId, item, aliases) {
  const keys = new Set(aliases.filter(alias => alias.provider_verified === true).map(alias => alias.identity_key));
  if (!keys.size) return null;
  if (keys.size === 1) {
    const stored = await findGameByIdentity(db, userId, keys.values().next().value);
    if (stored && sameRecordedGame(item.gameJson.pgn, stored.game_json?.pgn)) return stored;
  }
  const { provider, sourceGameId } = item.gameJson;
  // Preserve practice vetoes and immutable game bytes. An exact source
  // replay can restore a suspended grant, never a conflicting second row.
  const path = `user_chess_memory_aliases?user_id=eq.${enc(userId)}&source=eq.${enc(provider)}&source_game_id=eq.${enc(sourceGameId)}`;
  await db(path + '&provider_verified=eq.true&training_eligible=eq.true&or=(training_exclusion_reason.is.null,training_exclusion_reason.neq.bot_practice)', {
    method: 'PATCH', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ training_eligible: false, training_exclusion_reason: 'unverified_source', provider_context: null }),
  });
  throw Object.assign(new Error('provider_identity_conflict'), { code: 'provider_identity_conflict' });
}
// A local upload may precede the authenticated provider import. Keep the
// verified owner and time data on that alias without rewriting source bytes.
function providerContext(item, stored) {
  const game = item.gameJson;
  if (!game.trainingEligible || !['chesscom', 'lichess'].includes(game.provider)) return null;
  const context = { playerColor: game.playerColor };
  for (const key of ['date', 'playedAt', 'sourceCreatedAt', 'timeControl', 'timeClass', 'whiteRating', 'blackRating']) {
    if (game[key] != null) context[key] = game[key];
  }
  if (game.sourceClocksCentiseconds?.length === game.plyCount) {
    if (stored?.sourceClocksCentiseconds?.length !== game.plyCount) context.sourceClocksCentiseconds = game.sourceClocksCentiseconds;
  } else if (stored?.pgn !== game.pgn && item.validation.clockSecondsAfter?.some(value => value !== null)) {
    // A verified re-export may carry clocks absent from the original upload.
    context.pgnClocksAfterSeconds = item.validation.clockSecondsAfter;
  }
  return context;
}

export async function saveVerifiedProviderAlias(db, userId, identityKey, item, stored, { practice, quarantined = false }) {
  const game = item.gameJson;
  const { provider, sourceGameId } = game;
  if (!sourceGameId || !['chesscom', 'lichess'].includes(provider)) return;
  const eligible = game.trainingEligible && !practice && !quarantined;
  const reason = practice ? 'bot_practice' : eligible ? null : !game.legalPgn ? 'illegal_pgn' :
    !game.playerColor ? 'unknown_player' : 'unverified_source';
  const update = { provider_verified: true, training_eligible: eligible, training_exclusion_reason: reason,
    provider_context: eligible ? providerContext(item, stored) : null };
  const inserted = await db('user_chess_memory_aliases?on_conflict=user_id,source,source_game_id,identity_key', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify([{ user_id: userId, source: provider, source_game_id: sourceGameId, identity_key: identityKey,
      source_url: game.sourceUrl || null, ...update }]),
  });
  if (Array.isArray(inserted) && inserted.length) return;
  // A practice exclusion arriving after the initial read must win over a
  // provider confirmation. A known exclusion can only be reaffirmed.
  const guard = practice ? '' : '&or=(training_exclusion_reason.is.null,training_exclusion_reason.neq.bot_practice)';
  await db(`user_chess_memory_aliases?user_id=eq.${enc(userId)}&source=eq.${provider}&source_game_id=eq.${enc(sourceGameId)}&identity_key=eq.${enc(identityKey)}${guard}`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(update),
  });
}

async function findByFingerprint(db, userId, fingerprint) {
  const rows = await db(`user_chess_memory_games?select=identity_key,import_batch_key,source_game_id,game_json&user_id=eq.${enc(userId)}&fingerprint=eq.${enc(fingerprint)}&limit=3`);
  return Array.isArray(rows) ? rows : [];
}

async function persistGame(db, userId, item, batchKey) {
  async function confirm(stored) {
    const identityKey = stored.identity_key;
    await projectImportedPlies(db, userId, identityKey, item, stored.game_json);
    if (item.sourceGameId) {
      const aliases = await findByAlias(db, userId, item.sourceGameId);
      const practice = aliases.some(alias => alias.training_exclusion_reason === 'bot_practice');
      await saveVerifiedProviderAlias(db, userId, identityKey, item, stored.game_json, { practice });
    }
    return { added: stored.import_batch_key === batchKey, duplicate: stored.import_batch_key !== batchKey,
      unverified: !item.legal || !item.plyFacts || !item.gameJson.trainingEligible };
  }
  let sourceConflict = false;
  if (item.sourceGameId) {
    const aliases = await findByAlias(db, userId, item.sourceGameId);
    const verified = await matchVerifiedProviderGame(db, userId, item, aliases);
    if (verified) return confirm(verified);
    for (const alias of aliases) {
      const existing = await findGameByIdentity(db, userId, alias.identity_key);
      if (sameRecordedGame(item.gameJson.pgn, existing?.game_json?.pgn)) {
        return confirm(existing);
      }
    }
    sourceConflict = aliases.length > 0;
    const existing = await findBySourceId(db, userId, item.sourceGameId);
    if (existing) {
      if (sameRecordedGame(item.gameJson.pgn, existing.game_json?.pgn)) {
        return confirm(existing);
      }
      sourceConflict = true;
    }
  }
  if (!item.sourceGameId && item.strongFallbackMatch) {
    const matches = await findByFingerprint(db, userId, item.fingerprint);
    if (matches.length === 1 && !matches[0].source_game_id) {
      return confirm(matches[0]);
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
  if (!stored) throw new Error('memory_source_not_confirmed');
  return confirm(stored);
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
    const page = await fetchChessComMemoryPage({ username: clean, cursor: providerCursor(claimed.cursor),
      limit: Math.max(1, Math.min(MAX_PAGE_GAMES, pageSize)), fetchImpl });
    const cursor = claimed.cursor || {};
    const cursorKey = JSON.stringify(Object.fromEntries(Object.entries(cursor).sort(([a], [b]) => a.localeCompare(b))));
    const batchKey = sha('veyra-chess-memory-import-v1\n' + normalizedUsername + '\n' + cursorKey);
    const seenPageIdentities = new Set();
    for (const game of page.games) {
      const item = canonicalizeGame(game);
      const identity = item.identityKey;
      if (seenPageIdentities.has(identity)) { duplicates++; continue; }
      seenPageIdentities.add(identity);
      const result = await persistGame(db, userId, item, batchKey);
      if (result.added) added++;
      if (result.duplicate) duplicates++;
      if (result.unverified) unverified++;
    }
    if (afterCheckpoint) await afterCheckpoint({ phase: 'before-checkpoint', state: claimed, page });
    const updated = {
      cursor: continuedCursor(claimed.cursor, page.cursor), completed: Boolean(page.exhausted),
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
    const reason = /^(?:provider_[a-z_]+|rate_limited|network|not_found)$/.test(error?.code) ? error.code : 'import_failed';
    await releaseImport(db, userId, normalizedUsername, claim.leaseId, Number(claimed.revision), reason, now);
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
    username: state.username, cursor: providerCursor(state.cursor), completed: Boolean(state.completed),
    ...refreshFields(state, 'chesscom'),
    gamesSeen: Number(state.games_seen || 0), gamesAdded: Number(state.games_added || 0),
    gamesDuplicate: Number(state.games_duplicate || 0), gamesUnverified: Number(state.games_unverified || 0),
    updatedAt: state.updated_at || null, busy: Boolean(state.lease_until && Date.parse(state.lease_until) > now),
  };
}
