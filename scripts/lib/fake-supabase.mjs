// In-memory fake of the PostgREST subset used by the puzzle engine. Test helper only.
// Supports: GET (eq, in, is.null, lt, lte, gt, gte, or=(...), order, limit, offset), POST (+on_conflict,
// Prefer resolution/return), PATCH, DELETE, the unique keys of the puzzle tables and the one-active-job index.
import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';

const KEYS = {
  user_puzzles: ['user_id', 'puzzle_id'],
  user_puzzle_state: ['user_id'],
  puzzle_attempts: ['id'],
  puzzle_rush_runs: ['id'],
  puzzle_game_log: ['user_id', 'game_key'],
  puzzle_jobs: ['id'],
  user_app_state: ['user_id'],
  user_games: ['id'],
  user_chess_memory_saved_outbox: ['user_id','source_game_id'],
  user_chess_dna_games: ['user_id','fingerprint','engine_version','analysis_schema_version'],
  user_chess_dna_reports: ['user_id','report_id'],
  user_chess_memory_games: ['user_id','identity_key'],
  user_chess_memory_imports: ['user_id','username'],
  user_chess_memory_aliases: ['user_id','source','source_game_id','identity_key'],
  user_chess_memory_ingest_state: ['user_id','source'],
  user_chess_memory_decisions: ['user_id','identity_key','engine_version','analysis_schema_version','ply_index'],
  user_chess_memory_plies: ['user_id','identity_key','ply_index'],
  user_chess_memory_ply_backfill: ['user_id'],
  user_chess_memory_provider_imports: ['user_id','provider','username'],
};

const DEFAULTS = {
  user_puzzles: () => ({ id: crypto.randomUUID(), accepted: [], played: '', motif: 'general', phase: 'middlegame', origin: 'harvest', source: {}, stats: {}, next_due: new Date().toISOString(), status: 'active', engine_version: 1, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }),
  user_puzzle_state: () => ({ profile: {}, kits: {}, rush_best: 0, counters: {}, cursors: {}, updated_at: new Date().toISOString() }),
  user_games: () => ({ id: crypto.randomUUID(), created_at: new Date().toISOString() }),
  user_chess_memory_saved_outbox: () => ({ status: 'pending', attempts: 0, available_at: new Date().toISOString(), lease_id: null, lease_until: null, last_error: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), completed_at: null }),
  puzzle_attempts: () => ({ via_alt: false, created_at: new Date().toISOString() }),
  puzzle_rush_runs: () => ({ puzzle_ids: [], created_at: new Date().toISOString() }),
  puzzle_jobs: () => ({ id: crypto.randomUUID(), status: 'queued', params: {}, progress: {}, result: {}, error: null, lease_until: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }),
  puzzle_game_log: () => ({ analyzed_at: new Date().toISOString(), plies_scanned: 0, candidates: 0, puzzles_added: 0, skip_reason: null, engine_version: 1 }),
  user_chess_memory_games: () => ({ import_batch_key: null, created_at: new Date().toISOString() }),
  user_chess_memory_imports: () => ({ cursor: {}, completed: false, revision: 0, lease_id: null, lease_until: null, games_seen: 0, games_added: 0, games_duplicate: 0, games_unverified: 0, last_error: null, updated_at: new Date().toISOString() }),
  user_chess_memory_aliases: () => ({ source_url: null, created_at: new Date().toISOString() }),
  user_chess_memory_ingest_state: () => ({ cursor: {}, completed: false, revision: 0, lease_id: null, lease_until: null, games_seen: 0, games_added: 0, games_duplicate: 0, games_unverified: 0, games_training_excluded: 0, last_error: null, updated_at: new Date().toISOString() }),
  user_chess_memory_decisions: () => ({ white_chance_before: null, white_chance_after: null, clock_seconds: null, cp_loss: null, created_at: new Date().toISOString() }),
  user_chess_memory_plies: () => ({ created_at: new Date().toISOString() }),
  user_chess_memory_ply_backfill: () => ({ cursor: {}, completed: false, revision: 0, lease_id: null, lease_until: null, games_seen: 0, games_unverified: 0, last_error: null, updated_at: new Date().toISOString() }),
  user_chess_memory_provider_imports: () => ({ cursor: {}, completed: false, revision: 0, lease_id: null, lease_until: null, games_seen: 0, games_added: 0, games_duplicate: 0, games_unverified: 0, last_error: null, updated_at: new Date().toISOString() }),
};

export class FakeHttpError extends Error {
  constructor(status, body) { super('Supabase ' + status); this.status = status; this.body = body; }
}

function parseList(text) {
  const inner = text.replace(/^\(/, '').replace(/\)$/, '');
  const out = [];
  let cur = ''; let q = false;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (q) {
      if (ch === '\\') { cur += inner[++i]; continue; }
      if (ch === '"') { q = false; continue; }
      cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur !== '' || inner.endsWith(',')) out.push(cur);
  return out;
}

function matchOne(row, col, expr) {
  const dot = expr.indexOf('.');
  const op = expr.slice(0, dot);
  const val = expr.slice(dot + 1);
  const cell = row[col];
  const s = cell === null || cell === undefined ? null : String(cell);
  const numericCompare = typeof cell === 'number' && Number.isFinite(Number(val));
  const left = numericCompare ? Number(cell) : s;
  const right = numericCompare ? Number(val) : val;
  switch (op) {
    case 'eq': return s === val;
    case 'neq': return s !== null && s !== val;
    case 'in': return parseList(val).includes(s);
    case 'like':
      if (!/^[^*%_]+\*$/.test(val)) throw new Error('fake supabase: only a literal prefix is supported');
      return s !== null && s.startsWith(val.slice(0, -1));
    case 'is': return val === 'null' ? s === null : String(s) === val;
    case 'lt': return s !== null && left < right;
    case 'lte': return s !== null && left <= right;
    case 'gt': return s !== null && left > right;
    case 'gte': return s !== null && left >= right;
    default: throw new Error('fake supabase: unsupported operator ' + op);
  }
}

function matches(row, params) {
  for (const [key, value] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(key)) continue;
    if (key === 'or') {
      const parts = parseList(value);
      const ok = parts.some((part) => {
        const d = part.indexOf('.');
        return matchOne(row, part.slice(0, d), part.slice(d + 1));
      });
      if (!ok) return false;
    } else if (!matchOne(row, key, value)) return false;
  }
  return true;
}

export function createFakeSupabase() {
  const tables = {};
  const log = [];
  const rows = (name) => (tables[name] ||= []);

  async function db(path, options = {}) {
    const method = String(options.method || 'GET').toUpperCase();
    const [rawName, query = ''] = path.replace(/^\//, '').split('?');
    const table = rawName;
    if (table === 'rpc/repair_user_chess_memory_validation') {
      const { p_user_id: owner, p_identity_key: key, p_expected: expected, p_status: status, p_ply_count: count } = JSON.parse(options.body);
      const scoped = row => row.user_id === owner && row.identity_key === key;
      const game = rows('user_chess_memory_games').find(scoped);
      if (!game || !isDeepStrictEqual(game.game_json, expected) || !['ready', 'invalid', 'unsupported_variant'].includes(status)) return false;
      if (status === 'ready') {
        const indices = rows('user_chess_memory_plies').filter(scoped).map(row => row.ply_index).sort((a, b) => a - b);
        if (!Number.isInteger(count) || count < 1 || count > 10000 || indices.length !== count ||
            indices.some((value, index) => value !== index) || String(expected.variant ?? 'standard').trim().toLowerCase() !== 'standard') return false;
      } else if (count !== null) return false;
      game.game_json = { ...game.game_json, legalPgn: status !== 'invalid', plyCount: count, plyFactsStatus: status,
        memoryPgnValidation: { version: 1, legal: status !== 'invalid' } };
      return true;
    }
    if (table === 'rpc/get_user_chess_memory_alias_flags') {
      const { p_user_id: userId, p_identity_keys: identities, p_with_context: context } = JSON.parse(options.body);
      const ownerAliases = rows('user_chess_memory_aliases').filter(alias => alias.user_id === userId);
      const aliases = ownerAliases.filter(alias => identities.includes(alias.identity_key));
      return [...new Set(aliases.map(alias => alias.identity_key))].map(identityKey => {
        const matching = aliases.filter(alias => alias.identity_key === identityKey);
        const eligible = matching.filter(alias => ['chesscom', 'lichess'].includes(alias.source) && alias.provider_verified === true && alias.training_eligible === true);
        const contexts = eligible.filter(alias => alias.provider_context).sort((a,b) => a.source.localeCompare(b.source) || a.source_game_id.localeCompare(b.source_game_id));
        const ambiguous = eligible.some(alias => alias.source_game_id && ownerAliases.some(other => other.provider_verified === true &&
          other.training_eligible === true && other.source === alias.source && other.source_game_id === alias.source_game_id &&
          other.identity_key !== alias.identity_key));
        const consistent = !ambiguous && new Set(contexts.map(row => row.provider_context.playerColor)).size <= 1;
        return { identity_key: identityKey,
          provider_eligible: eligible.length > 0 && consistent,
          ...(context && consistent ? { provider_context: contexts[0]?.provider_context, provider_source: contexts[0]?.source } : {}),
          bot_practice: matching.some(alias => alias.training_exclusion_reason === 'bot_practice'),
        };
      });
    }
    if (table === 'rpc/save_user_game_with_limit') {
      const { p_user_id: userId, p_pgn_hash: pgnHash, p_pgn: pgn, p_meta: meta } = JSON.parse(options.body);
      const existing = rows('user_games').find(row => row.user_id === userId && row.pgn_hash === pgnHash);
      if (existing) {
        if (!rows('user_chess_memory_saved_outbox').some(row => row.user_id === userId && row.source_game_id === existing.id)) {
          rows('user_chess_memory_saved_outbox').push({ ...(DEFAULTS.user_chess_memory_saved_outbox()), user_id: userId, source_game_id: existing.id, pgn_hash: pgnHash });
        }
        return [{ outcome: 'existing', game_id: existing.id }];
      }
      if (rows('user_games').filter(row => row.user_id === userId).length >= 500) return [{ outcome: 'game_limit', game_id: null }];
      const source = { ...(DEFAULTS.user_games()), user_id: userId, pgn_hash: pgnHash, pgn, meta };
      rows('user_games').push(source);
      rows('user_chess_memory_saved_outbox').push({ ...(DEFAULTS.user_chess_memory_saved_outbox()), user_id: userId, source_game_id: source.id, pgn_hash: pgnHash });
      return [{ outcome: 'saved', game_id: source.id }];
    }
    if (table === 'rpc/puzzle_pending_report') {
      const {p_owner}=JSON.parse(options.body);
      return rows('user_chess_dna_reports').filter(r=>r.user_id===p_owner && !rows('puzzle_jobs').some(j=>j.user_id===p_owner && j.report_id===r.report_id)).slice(0,1).map(r=>({report_id:r.report_id}));
    }
    if (!(table in KEYS)) throw new Error('fake supabase: unknown table ' + table);
    const params = [...new URLSearchParams(query).entries()];
    const get = (k) => params.find(([key]) => key === k)?.[1];
    const prefer = String(new Headers(options.headers || {}).get('Prefer') || '');
    const wantRows = prefer.includes('return=representation');
    log.push({ method, table, query });

    if (method === 'GET') {
      let list = rows(table).filter((r) => matches(r, params));
      const order = get('order');
      if (order) {
        const columns = order.split(',').map(term => { const [col, dir] = term.split('.'); return { col, dir }; });
        list = list.slice().sort((a, b) => {
          for (const { col, dir } of columns) {
            const numeric = typeof a[col] === 'number' && typeof b[col] === 'number';
            const compare = numeric ? Math.sign(a[col] - b[col]) : String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0;
            if (compare) return compare * (dir === 'desc' ? -1 : 1);
          }
          return 0;
        });
      }
      const off = Number(get('offset')) || 0;
      const lim = get('limit') === undefined ? list.length : Number(get('limit'));
      // Mirror the linked profile projection used by /api/chess-memory.
      const profile = /^(chesscom|lichess):data->usernames->>\1$/.exec(get('select') || '')?.[1];
      if (table === 'user_app_state' && profile) {
        return list.slice(off, off + lim).map(row => ({ [profile]: row.data?.usernames?.[profile] ?? null }));
      }
      return structuredClone(list.slice(off, off + lim));
    }
    if (method === 'POST') {
      const body = JSON.parse(options.body);
      const items = Array.isArray(body) ? body : [body];
      const conflictCols = get('on_conflict') ? get('on_conflict').split(',') : null;
      const added = [];
      for (const item of items) {
        const row = { ...(DEFAULTS[table]?.() || {}), ...structuredClone(item) };
        if (table === 'user_chess_memory_games' && row.source_game_id && rows(table).some((r) => r.user_id === row.user_id && r.provider === row.provider && r.source_game_id === row.source_game_id)) {
          throw new FakeHttpError(409, { code: '23505', message: 'user_chess_memory_games_source_id_idx' });
        }
        if (table === 'puzzle_jobs' && ['queued', 'running'].includes(row.status) && rows(table).some((r) => r.user_id === row.user_id && ['queued', 'running'].includes(r.status))) {
          throw new FakeHttpError(409, { code: '23505', message: 'puzzle_jobs_one_active_idx' });
        }
        const keyCols = conflictCols || KEYS[table];
        const existing = rows(table).find((r) => keyCols.every((c) => String(r[c]) === String(row[c])));
        if (existing) {
          if (!conflictCols) throw new FakeHttpError(409, { code: '23505' });
          if (prefer.includes('merge-duplicates')) Object.assign(existing, item);
          continue;
        }
        rows(table).push(row);
        added.push(row);
        if (table === 'user_games') {
          rows('user_chess_memory_saved_outbox').push({ ...(DEFAULTS.user_chess_memory_saved_outbox()), user_id: row.user_id, source_game_id: row.id, pgn_hash: row.pgn_hash });
        }
      }
      return wantRows ? structuredClone(added) : null;
    }
    if (method === 'PATCH') {
      const patch = JSON.parse(options.body);
      const hit = rows(table).filter((r) => matches(r, params));
      if(table==='puzzle_jobs' && ['queued','running'].includes(patch.status) && hit.some(r=>rows(table).some(other=>other!==r && other.user_id===r.user_id && ['queued','running'].includes(other.status))))throw new FakeHttpError(409,{code:'23505'});
      for (const r of hit) Object.assign(r, structuredClone(patch));
      return wantRows ? structuredClone(hit) : null;
    }
    if (method === 'DELETE') {
      const keep = rows(table).filter((r) => !matches(r, params));
      tables[table] = keep;
      return null;
    }
    throw new Error('fake supabase: unsupported method ' + method);
  }
  db.tables = tables;
  db.rows = rows;
  db.log = log;
  db.seed = (table, list) => { for (const r of list) rows(table).push({ ...(DEFAULTS[table]?.() || {}), ...r }); };
  return db;
}
