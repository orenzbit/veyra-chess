import type { PersonalMistakeRecord, CourseGameEvidence, WeaknessCategoryId } from './evolution-store.js';
import type { PersonalPgnGame } from './past-you-bot.js';

const ERROR_CLASSES = new Set(['blunder', 'mistake', 'miss']);
const GOOD_CLASSES = new Set(['best', 'brilliant', 'great', 'excellent', 'good', 'book', 'forced']);
const UCI_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/i;

function fingerprint(game: PersonalPgnGame): string {
  if (game.fingerprint) return String(game.fingerprint);
  if (game.id) return `id:${game.id}`;
  let hash = 2166136261;
  for (const ch of String(game.pgn || '').replace(/\s+/g, ' ').trim()) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `pgn:${(hash >>> 0).toString(16)}`;
}

function gameMoves(game: any): any[] {
  try { return game.history({ verbose: true }) || []; } catch { return []; }
}

function validMove(fen: string, uci: string, ChessCtor: any): boolean {
  if (!UCI_RE.test(uci) || !ChessCtor) return false;
  try {
    const board = new ChessCtor(fen);
    return Boolean(board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || undefined }));
  } catch { return false; }
}

function pieceCounts(fen: string): { material: number; nonKing: number; queens: number } {
  const board = String(fen).split(' ')[0] || '';
  let material = 0, nonKing = 0, queens = 0;
  for (const ch of board) {
    const lower = ch.toLowerCase();
    if ('qrbnp'.includes(lower)) nonKing++;
    if (lower === 'q') { material += 900; queens++; }
    else if (lower === 'r') material += 500;
    else if (lower === 'b') material += 330;
    else if (lower === 'n') material += 320;
    else if (lower === 'p') material += 100;
  }
  return { material, nonKing, queens };
}

function hasLoosePiece(fen: string, player: 'white' | 'black', ChessCtor: any): boolean {
  const parts = fen.split(' ');
  parts[1] = player === 'white' ? 'b' : 'w';
  parts[3] = '-';
  const enemy = new ChessCtor(parts.join(' '));
  return enemy.moves({ verbose: true }).some((move: any) => move.captured && 'nbrq'.includes(move.captured));
}

function opportunityTags(fen: string, ply: number, player: 'white' | 'black', clockSeconds: unknown, ChessCtor: any): WeaknessCategoryId[] {
  const tags = new Set<WeaknessCategoryId>();
  // Missing/null clock data is unknown, not zero.  Clock tags must come from
  // the clock attached to this pre-move row (never a post-move value).
  const hasClock = typeof clockSeconds === 'number' || (typeof clockSeconds === 'string' && clockSeconds.trim() !== '');
  const clock = hasClock ? Number(clockSeconds) : NaN;
  if (Number.isFinite(clock) && clock >= 0 && clock <= 60) tags.add('clock-tilt-discipline');

  if (ply <= 20) {
    try {
      const board = new ChessCtor(fen);
      const row = board.board();
      const own = player === 'white' ? 'w' : 'b';
      let undevelopedMinor = false;
      for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
        const p = row[r]?.[f];
        if (p?.color === own && (p.type === 'n' || p.type === 'b') &&
          ((own === 'w' && r === 7 && (f === 1 || f === 2 || f === 5 || f === 6)) ||
           (own === 'b' && r === 0 && (f === 1 || f === 2 || f === 5 || f === 6)))) undevelopedMinor = true;
      }
      if (undevelopedMinor) tags.add('opening-traps-personal');
    } catch { /* malformed FEN */ }
  }

  const counts = pieceCounts(fen);
  if (counts.nonKing <= 8 && counts.material >= 400) tags.add('endgame-conversion');
  if (hasLoosePiece(fen, player, ChessCtor)) tags.add('hanging-pieces-tactics');
  return [...tags];
}

function recordFromRow(
  game: PersonalPgnGame, fp: string, fen: string, move: any, row: any,
  tag: WeaknessCategoryId, kind: PersonalMistakeRecord['kind'], ChessCtor: any
): PersonalMistakeRecord | null {
  const bestUci = String(row.bestUci || row.best || '').trim().toLowerCase();
  const playedUci = `${move.from}${move.to}${move.promotion || ''}`.toLowerCase();
  if (!validMove(fen, bestUci, ChessCtor) || !validMove(fen, playedUci, ChessCtor)) return null;
  const bestBoard = new ChessCtor(fen);
  let bestSan = bestUci;
  try { bestSan = bestBoard.move({ from: bestUci.slice(0,2), to: bestUci.slice(2,4), promotion: bestUci.slice(4) || undefined })?.san || bestUci; } catch { /* keep UCI */ }
  const date = game.date || String(game.playedAt || '').slice(0, 10) || 'משחק אחרון';
  const accepted = kind === 'strength' ? [...new Set([bestUci, playedUci])] : [bestUci];
  return {
    id: `${fp}:${Number(row.index)}`,
    fen, bestUci, playedUci, playedSan: move.san, bestSan,
    playerSide: move.color === 'b' ? 'black' : 'white', kind,
    weaknessTag: tag, ply: Number(row.index), dropCp: Number(row.cpLoss ?? Math.abs((row.bestScore ?? 0) - (row.afterScore ?? 0))),
    gameFingerprint: fp, gameDate: date,
    sourceLabelHe: `${kind === 'strength' ? 'מהלך חזק' : 'טעות'} מהמשחק שלך (${date}, ${move.san || playedUci})`,
    acceptedUci: accepted,
  } as PersonalMistakeRecord;
}

/** Summarize one reviewed game for course selection. Opportunities are classified from the position before each player move. */
export function analyzeCourseGame(game: PersonalPgnGame, ChessCtor: any): Pick<CourseGameEvidence, 'opportunities' | 'errors' | 'examples' | 'strengths'> {
  const empty = { opportunities: [] as WeaknessCategoryId[], errors: [] as WeaknessCategoryId[], examples: [] as PersonalMistakeRecord[], strengths: [] as PersonalMistakeRecord[] };
  if (!game?.pgn || !ChessCtor || !['white','black'].includes(game.playerColor)) return empty;
  let replay: any;
  try {
    replay = new ChessCtor();
    if (typeof replay.loadPgn === 'function') replay.loadPgn(game.pgn);
    else if (typeof replay.load_pgn === 'function') replay.load_pgn(game.pgn);
  } catch { return empty; }
  const moves = gameMoves(replay);
  if (!moves.length) return empty;
  const rows = Array.isArray(game.analysis?.moves) ? game.analysis!.moves! : [];
  const side = game.playerColor === 'black' ? 'b' : 'w';
  const fp = fingerprint(game);
  const opportunities = new Set<WeaknessCategoryId>();
  const errors = new Set<WeaknessCategoryId>();
  const examples: PersonalMistakeRecord[] = [];
  const strengths: PersonalMistakeRecord[] = [];
  const analysisByPly = new Map<number, any>();
  for (const row of rows) {
    const index = Number(row?.index);
    if (Number.isInteger(index)) analysisByPly.set(index, row);
  }

  const setupFen = game.pgn.match(/^\[FEN "([^"]+)"/mi)?.[1];
  const board = setupFen ? new ChessCtor(setupFen) : new ChessCtor();
  if (rows.length !== moves.length || analysisByPly.size!==moves.length) return empty;
  for(const [i,m] of moves.entries()){
    const row=analysisByPly.get(i),played=row?.playedUci||row?.uci;
    if(!row||(played&&played!==m.from+m.to+(m.promotion||'')))return empty;
  }
  for (let index = 0; index < moves.length; index++) {
    const move = moves[index];
    const fen = board.fen();
    if (move.color === side) {
      // A position without an engine row was not analyzed; never infer a
      // course opportunity from board context alone.
      if (!analysisByPly.has(index)) {
        try { board.move({ from: move.from, to: move.to, promotion: move.promotion || undefined }); } catch { break; }
        continue;
      }
      const row = analysisByPly.get(index) || {};
      const tags = opportunityTags(fen, index, side === 'b' ? 'black' : 'white', analysisByPly.get(index - 2)?.clockSeconds, ChessCtor);
      const classification = String(row.classification || '').toLowerCase();
      for (const tag of tags) opportunities.add(tag);
      if (ERROR_CLASSES.has(classification)) {
        // An error without a classified opportunity is not evidence for any
        // course.  In particular, never invent a hanging-piece tag here.
        for (const tag of tags) {
          errors.add(tag);
          const record = recordFromRow(game, fp, fen, move, { ...row, index }, tag, classification as PersonalMistakeRecord['kind'], ChessCtor);
          if (record) {
            const existing = examples.findIndex(m => m.weaknessTag === tag);
            if (existing < 0) examples.push(record);
            else if (record.dropCp > examples[existing].dropCp) examples[existing] = record;
          }
        }
      } else if (GOOD_CLASSES.has(classification)) {
        for (const tag of tags) {
          const record = recordFromRow(game, fp, fen, move, { ...row, index }, tag, 'strength', ChessCtor);
          if (record && !strengths.some(m => m.weaknessTag === tag)) strengths.push(record);
        }
      }
    }
    try { board.move({ from: move.from, to: move.to, promotion: move.promotion || undefined }); } catch { break; }
  }
  return { opportunities: [...opportunities], errors: [...errors], examples, strengths };
}

export function courseSource(game:PersonalPgnGame,username:string){
  if(!['white','black'].includes(game.playerColor)||!username.trim())return null;
  const tags=new Map<string,string>();
  for(const [,key,value] of game.pgn.matchAll(/^\[(White|Black|Opening|Variation|ECO|ECOUrl) "([^"]*)"\]/gm)){
    if(tags.has(key))return null;
    tags.set(key,value.trim());
  }
  const white=game.playerColor==='white';
  const mine=tags.get(white?'White':'Black'),other=tags.get(white?'Black':'White');
  if(mine?.toLowerCase()!==username.trim().toLowerCase()||other?.toLowerCase()===mine.toLowerCase())return null;
  const name=tags.get('Opening')||tags.get('ECOUrl')?.split('/').pop()?.replace(/-/g,' ');
  const opening=[tags.get('ECO'),name,tags.get('Variation')].filter(Boolean).join(' · ').slice(0,160);
  return {color:game.playerColor,opponent:other&&other!=='?'?other.slice(0,80):'',opening,provider:game.source};
}
