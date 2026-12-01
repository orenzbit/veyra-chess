import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { timeClassOf } from '../../netlify/functions/lib/puzzle-sources.mjs';
import { Chess } from '../../public/vendor/veyra-rules/chess-compat.js';
import { stableCourseGameId, courseGameSplit } from '../../dist/src/course-game-identity.js';

const israel = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit' });
export function israelMonth(instant) {
  const fields = Object.fromEntries(israel.formatToParts(new Date(instant)).map(p => [p.type, p.value]));
  return fields.year + '-' + fields.month;
}
export function nextMonth(month) {
  const date = new Date(month + '-01T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 7);
}
function playedAt(headers) {
  const date = (headers.EndDate || headers.UTCDate || '').replaceAll('.', '-');
  const time = headers.EndDate ? headers.EndTime : headers.UTCTime;
  const iso = date + 'T' + time + 'Z';
  const stamp = Date.parse(iso);
  return Number.isFinite(stamp) && new Date(stamp).toISOString().startsWith(iso.slice(0,-1)) ? stamp : null;
}
export function importBatch(db, source, metadata = new Map()) {
  const seen = db.prepare('SELECT 1 FROM games WHERE id=?');
  const knownFile = db.prepare('SELECT 1 FROM imports WHERE hash=?');
  const insert = db.prepare('INSERT INTO games VALUES (?,?,?,?,?)');
  const result = { files: 0, duplicates: 0, sealed: 0, excluded: 0, train: 0, validation: 0 };
  {
    const hash = createHash('sha256').update('standard-chess-import-v2:').update(source).update(JSON.stringify([...metadata])).digest('hex');
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!knownFile.get(hash)) {
        for (const pgn of source.split(/(?=^\[Event\s)/m).filter(text => text.trim())) {
          const game = { pgn };
          const split = courseGameSplit(game);
          if (split === 'final') { result.sealed++; continue; }
          const id = stableCourseGameId(game);
          const rating = metadata.get(id);
          if (rating) db.prepare('INSERT OR REPLACE INTO ratings VALUES (?,?,?,?)').run(id,rating.month,rating.speed,rating.value);
          const tags = Object.fromEntries([...pgn.matchAll(/^\[(\w+) "([^"]*)"\]/gm)].map(m => [m[1],m[2]]));
          const speed=rating?.speed || timeClassOf(tags);
          if (['bullet','blitz','rapid','classical'].includes(speed)) db.prepare('INSERT OR REPLACE INTO speeds VALUES (?,?)').run(id,speed);
          if (seen.get(id)) { result.duplicates++; continue; }
          const white = tags.White?.toLowerCase() === 'orenzbit';
          const black = tags.Black?.toLowerCase() === 'orenzbit';
          const time = playedAt(tags);
          if (white === black || time == null || (tags.Variant && tags.Variant !== 'Standard')) { result.excluded++; continue; }
          const board = new Chess();
          try { board.loadPgn(pgn); } catch { result.excluded++; continue; }
          const moves = board.history({verbose:true});
          const decisions = [];
          for (const [ply, m] of moves.entries()) {
            if (m.color !== (white ? 'w' : 'b')) continue;
            const fen = m.before;
            const phase = (fen.split(' ')[0].match(/[nbrqNBRQ]/g) || []).length <= 6 ? 'end' : ply < 20 ? 'opening' : 'middle';
            decisions.push({fen, uci:m.lan, san:m.san, phase, capture:m.isCapture()});
          }
          if (!decisions.length) { result.excluded++; continue; }
          insert.run(id, split, israelMonth(time), time, JSON.stringify({decisions, plies:moves.length}));
          result[split]++;
        }
        db.prepare('INSERT INTO imports VALUES (?)').run(hash);
        result.files++;
      }
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  return result;
}
export function importSource(db,directory) {
  const totals={files:0,duplicates:0,sealed:0,excluded:0,train:0,validation:0};
  for (const name of readdirSync(directory).sort()) {
    if (!/^orenzbit-\d{4}-\d{2}(?: \(\d+\))?\.pgn$/.test(name)) continue;
    const report=importBatch(db,readFileSync(join(directory,name),'utf8'));
    for (const key of Object.keys(totals)) totals[key]+=report[key];
  }
  return totals;
}
