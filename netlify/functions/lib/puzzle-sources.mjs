// Game sources for the puzzle engine (server side): Chess.com, Lichess and the user's saved games.
// Pure with respect to the network: callers inject `fetchImpl` / `db`, so tests run offline.
import crypto from 'node:crypto';

const USER_AGENT = () => String(process.env.PUZZLES_USER_AGENT || 'VeyraChess/1.0 (puzzle engine)').slice(0, 200);

export class SourceError extends Error {
  constructor(code, message, status) {
    super(message || code);
    this.code = code;
    this.status = status || 0;
  }
}

export function cleanUsername(value) {
  const name = String(value || '').trim();
  // Letters, digits, _ - and inner dots only (both providers). Anything else could change the URL path or query.
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/.test(name) || name.includes('..')) return '';
  return name;
}

export function parseHeaders(pgn) {
  const headers = {};
  const re = /^\[([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm;
  let match;
  while ((match = re.exec(String(pgn || '')))) headers[match[1]] = match[2].replace(/\\(["\\])/g, '$1');
  return headers;
}

/**
 * Strict colour resolution: returns 'w' or 'b' only when exactly one side matches the username.
 * Never defaults. (The browser archive defaults to black; that is wrong for training data.)
 */
export function resolveUserColor(headers, usernames) {
  const names = (Array.isArray(usernames) ? usernames : [usernames])
    .map((n) => String(n || '').trim().toLowerCase()).filter(Boolean);
  if (!names.length) return null;
  const white = String(headers?.White || '').trim().toLowerCase();
  const black = String(headers?.Black || '').trim().toLowerCase();
  const isWhite = names.includes(white);
  const isBlack = names.includes(black);
  if (isWhite === isBlack) return null;
  return isWhite ? 'w' : 'b';
}

/** Clock seconds left after each ply, from [%clk h:mm:ss(.s)] comments; [] if not every ply has one. */
export function extractClocks(pgn) {
  const body = String(pgn || '').replace(/^\[[^\n]*\]\s*$/gm, '');
  const clocks = [...body.matchAll(/\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\]/g)]
    .map((m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
  return clocks;
}

export function timeClassOf(headers) {
  const tc = String(headers?.TimeControl || '');
  const m = tc.match(/^(\d+)(?:\+(\d+))?$/);
  if (!m) return tc.includes('/') ? 'daily' : 'unknown';
  const estimate = Number(m[1]) + 40 * Number(m[2] || 0);
  if (estimate < 180) return 'bullet';
  if (estimate < 480) return 'blitz';
  if (estimate < 1500) return 'rapid';
  return 'classical';
}

function dateOf(headers) {
  const d = String(headers?.UTCDate || headers?.Date || '').replace(/\./g, '-');
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
}

function pgnHash(pgn) {
  return crypto.createHash('sha256').update(String(pgn)).digest('hex').slice(0, 16);
}

function buildGame({ provider, key, url, pgn, endTime, usernames, providerTimeClass = null, sourceGameId = null }) {
  const headers = parseHeaders(pgn);
  const white = String(headers.White || '');
  const black = String(headers.Black || '');
  const userColor = resolveUserColor(headers, usernames);
  return {
    provider, key, sourceGameId: sourceGameId || null, url: url || '', pgn, endTime: Number.isFinite(Number(endTime)) && Number(endTime) > 0 ? Number(endTime) : null, headers, userColor,
    date: dateOf(headers), timeClass: timeClassOf(headers), providerTimeClass: ['bullet','blitz','rapid','classical','daily'].includes(String(providerTimeClass || '').toLowerCase()) ? String(providerTimeClass).toLowerCase() : null,
    opponent: userColor === 'w' ? black : userColor === 'b' ? white : '',
    variant: String(headers.Variant || 'Standard'),
  };
}

async function getResponse(fetchImpl, url, accept) {
  let response;
  try {
    response = await fetchImpl(url, { headers: { Accept: accept, 'User-Agent': USER_AGENT() } });
  } catch {
    throw new SourceError('network', 'provider unreachable');
  }
  if (response.status === 429) throw new SourceError('rate_limited', 'provider rate limit', 429);
  if (response.status === 404) throw new SourceError('not_found', 'user or games not found', 404);
  if (!response.ok) throw new SourceError('provider_error', 'provider error ' + response.status, response.status);
  return response;
}

/**
 * Chess.com page of games, newest first.
 * Cursor is a stable archive-month/game tuple. Legacy time-only cursors re-read ties so
 * games sharing a finish second are not lost; callers dedupe those rows.
 * returns { games, cursor, exhausted }
 */
export async function fetchChessComPage(username, cursor = {}, limit = 20, fetchImpl = fetch) {
  const name = cleanUsername(username);
  if (!name) throw new SourceError('bad_username', 'invalid username');
  const root = 'https://api.chess.com/pub/player/' + encodeURIComponent(name);
  const archives = await (await getResponse(fetchImpl, root + '/games/archives', 'application/json')).json();
  // A provider answer must not steer the server elsewhere: only this user's own archive pages are fetched.
  const allowedPrefix = root + '/games/';
  const urls = (Array.isArray(archives?.archives) ? archives.archives : [])
    .filter((u) => typeof u === 'string' && u.toLowerCase().startsWith(allowedPrefix.toLowerCase()) && /\/\d{4}\/\d{2}$/.test(u))
    .slice().sort((a, b) => b.localeCompare(a));
  const pageLimit = Math.max(1, Math.min(100, Math.floor(Number(limit) || 20)));
  const beforeMonth = String(cursor?.beforeMonth || '');
  const before = cursor?.beforeEndTime === null || cursor?.beforeEndTime === undefined || cursor?.beforeEndTime === ''
    ? null : Number(cursor.beforeEndTime);
  const hasLegacyBefore = !beforeMonth && Number.isFinite(before) && before > 0;
  const beforeIdentity = String(cursor?.beforeIdentity || '');
  const games = [];
  let lastMonth = beforeMonth;
  let lastEnd = before;
  let lastIdentity = beforeIdentity;
  let exhausted = true;

  for (const url of urls) {
    if (games.length >= pageLimit) { exhausted = false; break; }
    const ym = url.match(/\/(\d{4})\/(\d{2})$/);
    const monthKey = ym ? ym[1] + '/' + ym[2] : '';
    if (beforeMonth && monthKey > beforeMonth) continue;
    const month = await (await getResponse(fetchImpl, url, 'application/json')).json();
    const list = (Array.isArray(month?.games) ? month.games : [])
      .filter((g) => g && typeof g.pgn === 'string')
      .map((g) => {
        const rawEnd = g.end_time;
        const end = rawEnd === null || rawEnd === undefined || rawEnd === '' ? null : Number(rawEnd);
        const endTime = Number.isFinite(end) && end > 0 ? end : null;
        const providerIdentity = /^https:\/\/www\.chess\.com\//i.test(String(g.url || '')) ? String(g.url) :
          String(g.uuid || '');
        const fallback = pgnHash(String(g.pgn).replace(/\r\n?/g, '\n').trim());
        const identity = providerIdentity || ('pgn:' + fallback);
        return { raw: g, endTime, identity, sourceGameId: providerIdentity || null };
      })
      .filter(({ endTime, identity }) => {
        if (beforeMonth) {
          if (monthKey < beforeMonth) return true;
          if (monthKey > beforeMonth) return false;
          if (before === null || !Number.isFinite(before)) return endTime === null && identity.localeCompare(beforeIdentity) > 0;
          if (endTime === null) return true; // unknown times sort after dated games within a month
          return endTime < before || (endTime === before && identity.localeCompare(beforeIdentity) > 0);
        }
        if (!hasLegacyBefore) return true;
        if (endTime === null) return true;
        return endTime < before || (endTime === before && (!beforeIdentity || identity.localeCompare(beforeIdentity) > 0));
      })
      .sort((a, b) => {
        if (a.endTime === null && b.endTime !== null) return 1;
        if (a.endTime !== null && b.endTime === null) return -1;
        return (b.endTime ?? 0) - (a.endTime ?? 0) || a.identity.localeCompare(b.identity);
      });
    for (const { raw: g, endTime, identity, sourceGameId } of list) {
      if (games.length >= pageLimit) { exhausted = false; break; }
      games.push(buildGame({
        provider: 'chesscom', key: 'chesscom:' + identity,
        url: /^https:\/\/www\.chess\.com\//i.test(String(g.url || '')) ? String(g.url) : '',
        pgn: g.pgn, endTime, usernames: [name], providerTimeClass: g.time_class, sourceGameId,
      }));
      lastMonth = monthKey;
      lastEnd = endTime;
      lastIdentity = identity;
    }
    if (!exhausted) break;
  }
  return { games, cursor: { beforeMonth: lastMonth, beforeEndTime: lastEnd, beforeIdentity: lastIdentity }, exhausted };
}

/**
 * Lichess page, newest first. cursor: { untilMs }. Uses the seconds-precision UTC headers to advance.
 */
export async function fetchLichessPage(username, cursor = {}, limit = 20, fetchImpl = fetch) {
  const name = cleanUsername(username);
  if (!name) throw new SourceError('bad_username', 'invalid username');
  const params = new URLSearchParams({ max: String(Math.max(1, Math.min(50, limit))), clocks: 'true', evals: 'false', opening: 'false' });
  if (Number(cursor?.untilMs) > 0) params.set('until', String(Math.floor(Number(cursor.untilMs))));
  const url = 'https://lichess.org/api/games/user/' + encodeURIComponent(name) + '?' + params.toString();
  const text = await (await getResponse(fetchImpl, url, 'application/x-chess-pgn')).text();
  const chunks = text.trim() ? text.trim().split(/(?=^\[Event\s)/m).map((s) => s.trim()).filter((s) => /^\[Event\s/m.test(s)) : [];
  const games = [];
  let untilMs = Number(cursor?.untilMs) || 0;
  for (const pgn of chunks) {
    const headers = parseHeaders(pgn);
    const id = (String(headers.Site || '').match(/lichess\.org\/([A-Za-z0-9]{8})/) || [])[1];
    const stamp = Date.parse(String(headers.UTCDate || '').replace(/\./g, '-') + 'T' + String(headers.UTCTime || '00:00:00') + 'Z');
    const game = buildGame({ provider: 'lichess', key: id ? 'lichess:' + id : 'lichess:' + pgnHash(pgn), url: id ? 'https://lichess.org/' + id : '', pgn, endTime: Number.isFinite(stamp) ? Math.floor(stamp / 1000) : 0, usernames: [name], sourceGameId: id || null });
    games.push(game);
    if (Number.isFinite(stamp)) untilMs = untilMs ? Math.min(untilMs, stamp - 1) : stamp - 1;
  }
  return { games, cursor: { untilMs }, exhausted: chunks.length < Math.max(1, Math.min(50, limit)) };
}

/**
 * The user's own saved games (table user_games). `db(path)` is a supabaseRequest-like function.
 * cursor: { offset }. usernames come from the user's app state; without them colour is unresolved.
 */
export async function fetchSavedPage(db, userId, usernames, cursor = {}, limit = 20) {
  const offset = Math.max(0, Number(cursor?.offset) || 0);
  const rows = await db(`user_games?select=id,pgn,meta,created_at&user_id=eq.${encodeURIComponent(userId)}&order=created_at.desc&offset=${offset}&limit=${limit}`);
  const list = Array.isArray(rows) ? rows : [];
  const games = list.filter((r) => typeof r?.pgn === 'string').map((r) => buildGame({
    provider: 'saved', key: 'saved:' + pgnHash(r.pgn), url: '', pgn: r.pgn, sourceGameId: r.id,
    endTime: Date.parse(r.created_at) / 1000, usernames,
  }));
  return { games, cursor: { offset: offset + list.length }, exhausted: list.length < limit };
}

// The DNA cache stores the analyzed move sequence, not the original PGN. Use only
// rows referenced by this account's confirmed report, and replay their legal moves.
export async function loadDnaReportManifest(db, userId, reportId) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(reportId || ''))) throw new SourceError('invalid_report', 'invalid report id');
  const rows = await db('user_chess_dna_reports?select=report_json,report_schema_version&user_id=eq.' + encodeURIComponent(userId) + '&report_id=eq.' + encodeURIComponent(reportId) + '&limit=1');
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) throw new SourceError('report_not_found', 'saved DNA report not found');
  const report = row.report_json;
  const engineVersion = String(report?.engineVersion || '');
  if (Number(row.report_schema_version) !== 2 || !/^[a-zA-Z0-9_.-]{1,128}$/.test(engineVersion)) throw new SourceError('invalid_report', 'invalid DNA report version');
  const entries = [], seen = new Set();
  for (const timeClass of ['rapid', 'blitz', 'bullet']) {
    const section = report.timeControls?.[timeClass];
    if (!section || !Array.isArray(section.games) || Number(section.count) !== section.games.length) throw new SourceError('invalid_report', 'invalid report games');
    for (const game of section.games) {
      if (!game || typeof game !== 'object' || Array.isArray(game)) throw new SourceError('invalid_report','invalid game reference');
      const fingerprint = String(game.fingerprint || '').toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(fingerprint) || seen.has(fingerprint) || !['white','black'].includes(game.playerColor) || !/^\d{4}-\d{2}-\d{2}$/.test(String(game.date))) throw new SourceError('invalid_report', 'invalid game reference');
      entries.push({fingerprint, playerColor:game.playerColor, date:game.date,timeClass});
      seen.add(fingerprint);
    }
  }
  if (entries.length > 150) throw new SourceError('invalid_report', 'too many DNA games');
  return { entries, engineVersion };
}

export async function fetchDnaReportPage(db, userId, reportId, cursor = {}, limit = 10) {
  const manifest = await loadDnaReportManifest(db, userId, reportId);
  const offset = Math.max(0, Math.floor(Number(cursor.offset) || 0));
  const selected = manifest.entries.slice(offset, offset + limit);
  if (!selected.length) return {games:[],cursor:{offset},exhausted:true};
  const rows = await db('user_chess_dna_games?select=fingerprint,game_json&user_id=eq.' + encodeURIComponent(userId) +
    '&engine_version=eq.' + encodeURIComponent(manifest.engineVersion) +
    '&analysis_schema_version=eq.2&fingerprint=in.' + encodeURIComponent('(' + selected.map(e=>e.fingerprint).join(',') + ')') + '&limit=' + selected.length);
  const byId = new Map((Array.isArray(rows)?rows:[]).map(row=>[String(row.fingerprint).toLowerCase(),row.game_json]));
  const games = selected.map(entry => {
    const stored = byId.get(entry.fingerprint), moves = stored?.analysis?.moves;
    if (!stored || stored.playerColor !== entry.playerColor || stored.date !== entry.date || stored.timeClass !== entry.timeClass ||
        !Array.isArray(moves) || moves.length !== Number(stored.plies) || !moves.length ||
        moves.some((m,i)=>!m || m.index !== i || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(String(m.playedUci || '')))) {
      throw new SourceError('dna_replay_unavailable','saved DNA game has incomplete or incompatible moves');
    }
    const white = entry.playerColor === 'white', userColor = white?'w':'b';
    const candidates = moves.filter((m,i)=>{
      if ((i%2===0) !== white) return false;
      const drop = (Number(m.whiteChanceBefore)-Number(m.whiteChanceAfter))*(white?1:-1);
      return ['mistake','blunder','miss','inaccuracy'].includes(m.classification) || (Number.isFinite(drop) && drop>=10);
    }).map(m=>m.index);
    return {key:'dna:'+entry.fingerprint,provider:'dna-report',reportId,fingerprint:entry.fingerprint,
      replayMoves:moves.map(m=>m.playedUci),candidateIndices:candidates,
      clocks:moves.map(m=>typeof m.clockSeconds==='number'?m.clockSeconds:NaN),
      userColor,date:entry.date,timeClass:entry.timeClass,variant:'Standard',headers:{},url:'',opponent:''};
  });
  const next = offset + selected.length;
  return {games,cursor:{offset:next},exhausted:next>=manifest.entries.length};
}
