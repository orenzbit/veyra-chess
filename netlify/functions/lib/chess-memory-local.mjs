import crypto from 'node:crypto';
import { ANALYSIS_SCHEMA_VERSION, ENGINE_VERSION } from '../chess-dna.mjs';
import { parseHeaders, resolveUserColor, cleanUsername } from './puzzle-sources.mjs';
import { canonicalizeGame } from './chess-memory-import.mjs';
import { normalizedRaw, sameRecordedGame } from './chess-memory-pgn.mjs';
import { projectImportedPlies } from './chess-memory-plies.mjs';

const enc = encodeURIComponent;
const MAX_SAVED_PAGE = 5;
const MAX_DNA_PAGE = 1;
const MAX_DNA_PLIES = 3000;
const MAX_LEGACY_MATCHES = 500;
const SOURCE_SET = new Set(['saved', 'dna']);
const sha = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

function sourceReference(headers) {
  const value = String(headers.Link || headers.Site || '');
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.search || url.hash) return null;
    if (url.hostname === 'www.chess.com' && /^\/game\/(?:live|daily)\/[A-Za-z0-9_-]{1,120}\/?$/.test(url.pathname)) {
      return { source: 'chesscom', url: 'https://www.chess.com' + url.pathname.replace(/\/$/, '') };
    }
    if (url.hostname === 'lichess.org' && /^\/(?:[A-Za-z0-9]{8}|[A-Za-z0-9]{12})\/?$/.test(url.pathname)) {
      return { source: 'lichess', url: 'https://lichess.org/' + url.pathname.slice(1, 9) };
    }
    return null;
  } catch { return null; }
}

function statusDto(state, now = Date.now()) {
  if (!state) return null;
  return {
    source: state.source, cursor: state.cursor || {}, completed: Boolean(state.completed),
    gamesSeen: Number(state.games_seen || 0), gamesAdded: Number(state.games_added || 0),
    gamesDuplicate: Number(state.games_duplicate || 0), gamesUnverified: Number(state.games_unverified || 0),
    gamesTrainingExcluded: Number(state.games_training_excluded || 0), updatedAt: state.updated_at || null,
    busy: Boolean(state.lease_until && Date.parse(state.lease_until) > now),
  };
}

async function stateFor(db, userId, source) {
  const rows = await db(`user_chess_memory_ingest_state?select=*&user_id=eq.${enc(userId)}&source=eq.${source}&limit=1`);
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function ensureState(db, userId, source) {
  let state = await stateFor(db, userId, source);
  if (state) return state;
  await db('user_chess_memory_ingest_state?on_conflict=user_id,source', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, source, cursor: {}, completed: false, revision: 0 }),
  });
  state = await stateFor(db, userId, source);
  if (!state) throw new Error('local_ingest_state_unavailable');
  return state;
}

async function claim(db, userId, source, now) {
  const state = await ensureState(db, userId, source);
  if (state.completed) return { complete: true, state };
  if (Date.parse(String(state.lease_until || '')) > now.getTime()) return { busy: true, state };
  const leaseId = crypto.randomUUID();
  const revision = Number(state.revision || 0) + 1;
  const next = { lease_id: leaseId, lease_until: new Date(now.getTime() + 90000).toISOString(), revision, updated_at: now.toISOString() };
  const path = `user_chess_memory_ingest_state?user_id=eq.${enc(userId)}&source=eq.${source}&revision=eq.${enc(state.revision || 0)}`;
  for (const filter of ['lease_until=is.null', `lease_until=lt.${enc(now.toISOString())}`]) {
    const rows = await db(`${path}&${filter}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(next) });
    if (Array.isArray(rows) && rows[0]) return { state: rows[0], leaseId };
  }
  return { busy: true, state: await stateFor(db, userId, source) };
}

async function release(db, userId, source, leaseId, revision, error, now) {
  try {
    await db(`user_chess_memory_ingest_state?user_id=eq.${enc(userId)}&source=eq.${source}&lease_id=eq.${enc(leaseId)}&revision=eq.${enc(revision)}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ lease_id: null, lease_until: null, revision: Number(revision) + 1, last_error: String(error || '').slice(0, 200), updated_at: now.toISOString() }),
    });
  } catch {}
}

async function existingByAlias(db, userId, source, sourceId) {
  const rows = await db(`user_chess_memory_aliases?select=identity_key,provider_verified,training_eligible,training_exclusion_reason&user_id=eq.${enc(userId)}&source=eq.${source}&source_game_id=eq.${enc(sourceId)}&order=provider_verified.desc&limit=10`);
  return Array.isArray(rows) ? rows : [];
}

async function existingProviderSource(db, userId, provider, url) {
  if (!url) return [];
  const aliases = await existingByAlias(db, userId, provider, url);
  const rows = await db(`user_chess_memory_games?select=identity_key&user_id=eq.${enc(userId)}&provider=eq.${provider}&source_game_id=eq.${enc(url)}&limit=1`);
  return [...aliases.map(alias => alias.identity_key), ...(Array.isArray(rows) ? rows.map(row => row.identity_key) : [])];
}

async function memoryGame(db, userId, identityKey) {
  const rows = await db(`user_chess_memory_games?select=identity_key,import_batch_key,game_json&user_id=eq.${enc(userId)}&identity_key=eq.${enc(identityKey)}&limit=1`);
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function addAlias(db, userId, source, sourceId, identityKey, sourceUrl = null, { trainingEligible = false, providerVerified = false, exclusionReason = null } = {}) {
  if (!sourceId) return;
  await db('user_chess_memory_aliases?on_conflict=user_id,source,source_game_id,identity_key', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify([{ user_id: userId, source, source_game_id: String(sourceId).slice(0, 300), identity_key: identityKey, source_url: sourceUrl, training_eligible: Boolean(trainingEligible), provider_verified: Boolean(providerVerified), training_exclusion_reason: exclusionReason }]),
  });
  if (exclusionReason === 'bot_practice') {
    for (const filter of ['training_exclusion_reason=is.null', 'training_exclusion_reason=neq.bot_practice']) {
      await db(`user_chess_memory_aliases?user_id=eq.${enc(userId)}&source=eq.${source}&source_game_id=eq.${enc(sourceId)}&${filter}`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ training_eligible: false, training_exclusion_reason: 'bot_practice' }),
      });
    }
  }
}

function legalDecisionRows(game, analysis, engineVersion, analysisSchemaVersion) {
  if (!game.legal || !Array.isArray(analysis?.moves) || !analysis.moves.length || analysis.moves.length > MAX_DNA_PLIES) return [];
  try {
    const legalMoves = game.validation?.moves || [];
    if (legalMoves.length !== analysis.moves.length) return [];
    const out = [];
    for (let index = 0; index < analysis.moves.length; index++) {
      const move = analysis.moves[index];
      const actual = legalMoves[index];
      const playedUci = `${actual.from}${actual.to}${actual.promotion || ''}`;
      if (!move || move.index !== index || move.playedUci !== playedUci || typeof move.classification !== 'string' || !move.classification.trim() || move.classification.length > 32) return [];
      const chance = (value) => value === null || value === undefined ? null :
        (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : NaN);
      const before = chance(move.whiteChanceBefore), after = chance(move.whiteChanceAfter);
      const clock = move.clockSeconds === null || move.clockSeconds === undefined ? null : move.clockSeconds;
      const cpLoss = move.cpLoss === null || move.cpLoss === undefined ? null : move.cpLoss;
      if (!Number.isFinite(before) && before !== null || !Number.isFinite(after) && after !== null ||
          clock !== null && (typeof clock !== 'number' || !Number.isFinite(clock) || clock < 0) ||
          cpLoss !== null && (typeof cpLoss !== 'number' || !Number.isFinite(cpLoss) || cpLoss < 0 || cpLoss > 1000)) return [];
      out.push({
        ply_index: index, mover_color: actual.color, played_uci: playedUci,
        classification: move.classification.trim(), white_chance_before: before,
        white_chance_after: after, clock_seconds: clock, cp_loss: cpLoss,
        engine_version: String(engineVersion).slice(0, 100), analysis_schema_version: Number(analysisSchemaVersion),
      });
    }
    return out;
  } catch { return []; }
}

// Legacy local keys used a saved row ID or a DNA fingerprint. Reuse them
// only on an exact export match, preserving each source alias and its data.
async function legacyLocalKey(db, userId, game) {
  const text = normalizedRaw(game.gameJson.pgn);
  const path = `user_chess_memory_games?select=identity_key,game_json&user_id=eq.${enc(userId)}` +
    `&fingerprint=eq.${enc(game.fingerprint)}&provider=in.(saved,dna)` +
    '&or=(identity_key.like.saved:*,identity_key.like.dna:*)&order=identity_key.asc&limit=5';
  for (let offset = 0; offset <= MAX_LEGACY_MATCHES; offset += 5) {
    const rows = await db(path + '&offset=' + offset);
    if (!Array.isArray(rows)) throw new Error('memory_local_lookup_failed');
    const match = rows.find(row => normalizedRaw(row.game_json?.pgn) === text);
    if (match) return match.identity_key;
    if (rows.length < 5) return null;
  }
  throw new Error('memory_local_lookup_incomplete');
}

async function persistItem(db, userId, source, row, batchKey, usernames) {
  const pgn = source === 'dna' ? String(row.game_json?.pgn || '') : (typeof row.pgn === 'string' ? row.pgn : '');
  if (!pgn.trim()) return { excluded: true, unverified: true };
  const headers = parseHeaders(pgn);
  const link = sourceReference(headers);
  const sourceId = source === 'saved' ? String(row.id || '') : String(row.fingerprint || '').toLowerCase();
  if (!sourceId) return { excluded: true, unverified: true };
  const storedColor = source === 'dna' ? row.game_json?.playerColor : null;
  const userColor = storedColor === 'white' ? 'w' : storedColor === 'black' ? 'b' : resolveUserColor(headers, usernames);
  const game = canonicalizeGame({
    provider: source, sourceGameId: sourceId, url: link?.url || null, pgn, headers, userColor,
    endTime: null, providerTimeClass: null, trainingExcluded: true,
  });
  let identityKey = null;
  let linkContentMismatch = false;
  const localAliases = await existingByAlias(db, userId, source, sourceId);
  for (const alias of localAliases) {
    const existing = await memoryGame(db, userId, alias.identity_key);
    if (sameRecordedGame(pgn, existing?.game_json?.pgn)) { identityKey = alias.identity_key; break; }
    linkContentMismatch = true;
  }
  if (!identityKey && !link) identityKey = await legacyLocalKey(db, userId, game);
  if (!identityKey && link) {
    const linkCandidates = await existingProviderSource(db, userId, link.source, link.url);
    for (const candidateKey of linkCandidates) {
      const existing = await memoryGame(db, userId, candidateKey);
      if (sameRecordedGame(pgn, existing?.game_json?.pgn)) { identityKey = candidateKey; break; }
      linkContentMismatch = true;
    }
  }
  const linkedIdentityKey = link ? link.source + ':' + sha(link.url) : null;
  if (!identityKey && linkedIdentityKey && !linkContentMismatch) {
    const candidate = await memoryGame(db, userId, linkedIdentityKey);
    if (candidate?.game_json?.pgn && sameRecordedGame(pgn, candidate.game_json.pgn)) identityKey = linkedIdentityKey;
    else if (candidate) linkContentMismatch = true;
  }
  let added = false;
  let stored;
  if (!identityKey) {
    if (linkContentMismatch) {
      game.gameJson.trainingEligible = false;
      game.gameJson.provenanceWarning = 'provider_link_content_mismatch';
    }
    // Independent local workers can arrive simultaneously. Without a reliable
    // provider link, use the whole export, including round and clock facts.
    const localKey = link ? game.identityKey : 'local:' + game.rawFingerprint;
    identityKey = linkedIdentityKey && !linkContentMismatch ? linkedIdentityKey : localKey;
    let inserted = await db('user_chess_memory_games?on_conflict=user_id,identity_key', {
      method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify([{ user_id: userId, identity_key: identityKey, provider: source, source_game_id: sourceId, import_batch_key: batchKey, fingerprint: game.fingerprint, game_json: game.gameJson }]),
    });
    let persisted = Array.isArray(inserted) && inserted[0] || await memoryGame(db, userId, identityKey);
    if (!Array.isArray(inserted) || !inserted.length) {
      if (persisted?.game_json?.pgn && !sameRecordedGame(pgn, persisted.game_json.pgn) && linkedIdentityKey && identityKey === linkedIdentityKey) {
        linkContentMismatch = true;
        game.gameJson.trainingEligible = false;
        game.gameJson.provenanceWarning = 'provider_link_content_mismatch';
        identityKey = game.identityKey;
        inserted = await db('user_chess_memory_games?on_conflict=user_id,identity_key', {
          method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
          body: JSON.stringify([{ user_id: userId, identity_key: identityKey, provider: source, source_game_id: sourceId, import_batch_key: batchKey, fingerprint: game.fingerprint, game_json: game.gameJson }]),
        });
        persisted = Array.isArray(inserted) && inserted[0] || await memoryGame(db, userId, identityKey);
      }
    }
    stored = persisted?.game_json;
    added = Array.isArray(inserted) && inserted.length > 0 || persisted?.import_batch_key === batchKey;
  } else {
    const rows = await db(`user_chess_memory_games?select=import_batch_key,game_json&user_id=eq.${enc(userId)}&identity_key=eq.${enc(identityKey)}&limit=1`);
    stored = rows?.[0]?.game_json;
    added = Array.isArray(rows) && rows[0]?.import_batch_key === batchKey;
  }
  if (!stored?.pgn || (stored.pgn !== pgn && !sameRecordedGame(pgn, stored.pgn))) {
    throw new Error('memory_local_source_conflict');
  }
  const isBotPractice = source === 'saved' && String(row.meta?.source || '').toLowerCase() === 'bot';
  const localReason = isBotPractice ? 'bot_practice' : (!game.legal ? 'illegal_pgn' : !userColor ? 'unknown_player' : 'unverified_source');
  await addAlias(db, userId, source, sourceId, identityKey, link?.url || null, { exclusionReason: localReason });
  if (link && !linkContentMismatch) await addAlias(db, userId, link.source, link.url, identityKey, link.url, { exclusionReason: isBotPractice ? 'bot_practice' : localReason });
  await projectImportedPlies(db, userId, identityKey, game, stored);
  let decisionCount = 0;
  let hasValidatedDecisions = false;
  if (source === 'dna' && game.gameJson.plyCount !== null) {
    const decisions = legalDecisionRows(game, row.game_json?.analysis, row.engine_version, row.analysis_schema_version);
    if (decisions.length) {
      hasValidatedDecisions = true;
      const body = decisions.map(decision => ({ user_id: userId, identity_key: identityKey, ...decision }));
      for (let offset = 0; offset < body.length; offset += 100) {
        const saved = await db('user_chess_memory_decisions?on_conflict=user_id,identity_key,engine_version,analysis_schema_version,ply_index', {
          method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
          body: JSON.stringify(body.slice(offset, offset + 100)),
        });
        decisionCount += Array.isArray(saved) ? saved.length : 0;
      }
    }
  }
  const trainingExcluded = isBotPractice;
  return { identityKey, added, duplicate: !added, unverified: !game.legal || linkContentMismatch || (source === 'dna' && !hasValidatedDecisions), trainingExcluded, decisions: decisionCount };
}

async function loadUsernames(db, userId) {
  const rows = await db(`user_app_state?select=data&user_id=eq.${enc(userId)}&limit=1`);
  const names = rows?.[0]?.data?.usernames || {};
  const chesscom = cleanUsername(names.chesscom);
  const lichess = cleanUsername(names.lichess);
  return [chesscom, lichess].filter(Boolean);
}

export async function ingestSavedGameRecord({ db, userId, row }) {
  if (!userId || !row?.id) throw new Error('saved_game_required');
  const usernames = await loadUsernames(db, userId);
  const batchKey = sha(`veyra-memory-saved-record-v1\n${userId}\n${row.id}`);
  return persistItem(db, userId, 'saved', row, batchKey, usernames);
}

async function fetchRows(db, userId, source, cursor, limit) {
  if (source === 'saved') {
    const after = String(cursor?.afterId || '');
    const filter = after ? `&id=gt.${enc(after)}` : '';
    return await db(`user_games?select=id,pgn,meta,created_at&user_id=eq.${enc(userId)}${filter}&order=id.asc&limit=${limit}`) || [];
  }
  const after = String(cursor?.afterFingerprint || '');
  const filter = after ? `&fingerprint=gt.${enc(after)}` : '';
  return await db(`user_chess_dna_games?select=fingerprint,engine_version,analysis_schema_version,game_json&user_id=eq.${enc(userId)}&engine_version=eq.${enc(ENGINE_VERSION)}&analysis_schema_version=eq.${ANALYSIS_SCHEMA_VERSION}${filter}&order=fingerprint.asc&limit=${limit}`) || [];
}

export async function getLocalIngestStatus(db, userId, source) {
  if (!SOURCE_SET.has(source)) throw new Error('bad_memory_source');
  return { state: statusDto(await stateFor(db, userId, source)) };
}

export async function ingestLocalHistoryPage({ db, userId, source, pageSize, now = new Date(), afterCheckpoint = null }) {
  if (!userId) throw new Error('user_required');
  if (!SOURCE_SET.has(source)) throw new Error('bad_memory_source');
  const limit = source === 'saved' ? Math.max(1, Math.min(MAX_SAVED_PAGE, Number(pageSize) || MAX_SAVED_PAGE)) : MAX_DNA_PAGE;
  const lease = await claim(db, userId, source, now);
  if (lease.complete) return { status: 'complete', state: statusDto(lease.state), added: 0, duplicates: 0, unverified: 0, excluded: 0, decisionsAdded: 0 };
  if (lease.busy) return { status: 'busy', state: statusDto(lease.state), added: 0, duplicates: 0, unverified: 0, excluded: 0, decisionsAdded: 0 };
  const claimed = lease.state;
  let added = 0, duplicates = 0, unverified = 0, excluded = 0, decisionsAdded = 0;
  try {
    const rows = await fetchRows(db, userId, source, claimed.cursor || {}, limit);
    const usernames = await loadUsernames(db, userId);
    const cursorKey = JSON.stringify(Object.fromEntries(Object.entries(claimed.cursor || {}).sort(([a], [b]) => a.localeCompare(b))));
    const batchKey = sha(`veyra-memory-local-v1\n${source}\n${cursorKey}`);
    const seen = new Set();
    const seenCanonical = new Set();
    for (const row of rows) {
      const sourceId = source === 'saved' ? String(row.id || '') : String(row.fingerprint || '').toLowerCase();
      if (seen.has(sourceId)) { duplicates++; continue; }
      seen.add(sourceId);
      const result = await persistItem(db, userId, source, row, batchKey, usernames);
      if (result.identityKey && seenCanonical.has(result.identityKey)) duplicates++;
      else {
        if (result.identityKey) seenCanonical.add(result.identityKey);
        if (result.added) added++;
        if (result.duplicate) duplicates++;
      }
      if (result.unverified) unverified++;
      if (result.excluded || result.trainingExcluded) excluded++;
      decisionsAdded += result.decisions || 0;
    }
    if (afterCheckpoint) await afterCheckpoint({ phase: 'before-checkpoint', source, rows, state: claimed });
    const last = rows.at(-1);
    const nextCursor = source === 'saved'
      ? { afterId: last?.id || claimed.cursor?.afterId || '' }
      : { afterFingerprint: last?.fingerprint || claimed.cursor?.afterFingerprint || '' };
    const updated = {
      cursor: nextCursor, completed: rows.length < limit,
      games_seen: Number(claimed.games_seen || 0) + rows.length,
      games_added: Number(claimed.games_added || 0) + added,
      games_duplicate: Number(claimed.games_duplicate || 0) + duplicates,
      games_unverified: Number(claimed.games_unverified || 0) + unverified,
      games_training_excluded: Number(claimed.games_training_excluded || 0) + excluded,
      lease_id: null, lease_until: null, revision: Number(claimed.revision) + 1,
      last_error: null, updated_at: now.toISOString(),
    };
    const saved = await db(`user_chess_memory_ingest_state?user_id=eq.${enc(userId)}&source=eq.${source}&lease_id=eq.${enc(lease.leaseId)}&revision=eq.${enc(claimed.revision)}`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(updated),
    });
    if (!Array.isArray(saved) || !saved[0]) throw new Error('local_checkpoint_not_confirmed');
    if (afterCheckpoint) await afterCheckpoint({ phase: 'after-checkpoint', source, state: saved[0], rows });
    return { status: updated.completed ? 'complete' : 'more', state: statusDto(saved[0]), added, duplicates, unverified, excluded, decisionsAdded, pageGames: rows.length };
  } catch (error) {
    await release(db, userId, source, lease.leaseId, Number(claimed.revision), error?.message, now);
    throw error;
  }
}
