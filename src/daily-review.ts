export const DAILY_REVIEW_MAX_GAMES = 8;
export const DAILY_REVIEW_MIN_GAME_MOVES = 9;

/** Local calendar date, deliberately not UTC: "yesterday" follows the player's device timezone. */
export function localDateKey(date: Date): string {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function yesterdayLocalDate(now: Date = new Date()): string {
  return localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
}

/**
 * Only games with a verified timestamp can be assigned to a local calendar day.
 * Date-only PGNs are intentionally excluded because UTC date can differ from the player's local day.
 */
export function selectYesterdayGames(games: any[], yesterday: string): any[] {
  if (!Array.isArray(games) || !/^\d{4}-\d{2}-\d{2}$/.test(String(yesterday || ''))) return [];
  return games.filter(game => {
    if (!game || game.source === 'demo' || typeof game.pgn !== 'string' || !game.pgn.trim()) return false;
    const timestamp = Date.parse(String(game.playedAt || ''));
    return Number.isFinite(timestamp) && localDateKey(new Date(timestamp)) === yesterday;
  }).sort((a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt));
}

/**
 * Very short games do not provide enough decisions for a stable comparison.
 * Games with an unknown player side are separated rather than guessed.
 */
export function classifyDailyCandidates(games: any[]) {
  const list = Array.isArray(games) ? games : [];
  const unknownSide = list.filter(game => game.playerColorKnown === false || !['white', 'black'].includes(game.playerColor));
  const knownSide = list.filter(game => game.playerColorKnown !== false && ['white', 'black'].includes(game.playerColor));
  const tooShort = knownSide.filter(game => !Number.isFinite(Number(game.moveCount)) || Number(game.moveCount) < DAILY_REVIEW_MIN_GAME_MOVES);
  const eligible = knownSide.filter(game => Number.isFinite(Number(game.moveCount)) && Number(game.moveCount) >= DAILY_REVIEW_MIN_GAME_MOVES);
  return { eligible, unknownSide, tooShort };
}

/**
 * Rank by the player's own engine Accuracy, not by win/loss.
 * Ties use fewer serious errors per own move, then longer games.
 */
export function rankDailyGames<T extends {
  accuracy?: number;
  seriousErrors?: number;
  ownMoves?: number;
  moveCount?: number;
  playedAt?: string;
  id?: string;
}>(games: T[]): T[] {
  return (Array.isArray(games) ? games : []).slice().sort((a, b) => {
    const aa = Number.isFinite(Number(a.accuracy)) ? Number(a.accuracy) : -1;
    const ba = Number.isFinite(Number(b.accuracy)) ? Number(b.accuracy) : -1;
    if (Math.abs(ba - aa) > 0.05) return ba - aa;
    const issueRate = (g: T) => Math.max(0, Number(g.seriousErrors) || 0) / Math.max(1, Number(g.ownMoves) || 1);
    const issueDiff = issueRate(a) - issueRate(b);
    if (Math.abs(issueDiff) > 0.000001) return issueDiff;
    const moveDiff = (Number(b.moveCount) || 0) - (Number(a.moveCount) || 0);
    if (moveDiff) return moveDiff;
    return String(b.playedAt || '').localeCompare(String(a.playedAt || '')) || String(a.id || '').localeCompare(String(b.id || ''));
  });
}

export function uniqueDailyGames(games: any[]) {
  const seen = new Set<string>();
  return games.filter(game => {
    const key = game.id || game.pgn;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function dailyHighlight(Chess: any, game: any) {
  const board = new Chess();
  board.loadPgn(game.pgn, {sloppy:true});
  const history = board.history({verbose:true});
  if (!history.length || history.length !== game.moves.length) throw Error('Invalid daily game');
  const mine = game.moves.filter(m => m.index % 2 === (game.playerColor === 'white' ? 0 : 1));
  const ply = ['brilliant','great','best','excellent','good']
    .map(k => mine.find(m => m.classification === k)).find(Boolean)?.index ?? mine[0].index;
  return {game, accuracy:game.accuracy, summary:game.summary, ply, fen:history[ply].after};
}

export function dailyBatch(candidates:any[]) {
  const truncated=candidates.length>DAILY_REVIEW_MAX_GAMES;
      return (truncated
        ? candidates.slice().sort((a,b)=>(Number(b.moveCount)||0)-(Number(a.moveCount)||0)||String(b.playedAt||'').localeCompare(String(a.playedAt||''))).slice(0,DAILY_REVIEW_MAX_GAMES)
        : candidates.slice()
      ).sort((a,b)=>String(a.playedAt||'').localeCompare(String(b.playedAt||'')));
}
