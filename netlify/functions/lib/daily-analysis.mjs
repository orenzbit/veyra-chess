// Server-only daily review core. No public endpoint or client-supplied account identifiers.
import { createHash } from 'node:crypto';
import { Chess } from '../../../public/vendor/veyra-rules/chess-compat.js';
import { loadEngine } from './engine-node.mjs';

const version = 'daily-chessy-v1-depth16-n250000';
const digest = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function calendar(zone) {
  if (!zone || typeof zone !== 'string') throw Error('Missing time zone');
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  return instant => {
    const p = Object.fromEntries(format.formatToParts(instant).map(x => [x.type,x.value]));
    return { day: [p.year,p.month,p.day].join('-'), clock: p.hour + ':' + p.minute };
  };
}

function shift(day, delta) {
  const d = new Date(day + 'T00:00:00Z');
  if (!datePattern.test(day) || !Number.isFinite(+d) || d.toISOString().slice(0,10) !== day) {
    throw Error('Invalid calendar day');
  }
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0,10);
}

// Cursor is the first incomplete local date. Revisit the last due day for late arrivals.
// Calendar arithmetic is on day labels, not on 24-hour windows in the user's zone.
export function dueDays({ now = new Date(), zone, at, cursor }) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) throw Error('Invalid daily hour');
  const {day,clock} = calendar(zone)(now);
  const last = shift(day, clock >= at ? -1 : -2);
  if (!cursor) return clock >= at ? [last] : [];
  const days = [];
  for (let d = shift(cursor,0); d <= last && days.length < 7; d = shift(d,1)) days.push(d);
  if (!days.length && cursor === shift(last,1)) days.push(last);
  return days;
}

async function evaluate(game) {
  const board = new Chess();
  try { board.loadPgn(game.pgn); } catch { throw Error('Invalid game'); }
  const moves = board.history({verbose:true});
  if (!moves.length) throw Error('Empty game');
  const engine = await loadEngine();
  const decisions = [];
  for (const [index, move] of moves.entries()) {
    if (move.color !== game.playerColor[0]) continue;
    const best = engine.search(move.before, {maxDepth:16,nodeLimit:250000});
    if (!best.uci || !Number.isFinite(best.score)) throw Error('Missing engine evaluation');
    decisions.push({ply:index+1, fen:move.before, played:move.lan, playedUci:move.from+move.to+(move.promotion||''), suggested:best.uci, whiteCp:best.score});
  }
  return decisions;
}

// Adapter contract: readArchive returns a complete snapshot scoped to the authenticated
// owner. withLease atomically claims a time-limited, fenced lease (null if busy).
// Its transaction object exposes read, save and publish; each write must reject stale
// leases and persist independently. publish is an idempotent upsert by report digest.
export async function reviewDay({ owner, day, zone, readArchive, withLease, analyze = evaluate }) {
  if (typeof owner !== 'string' || !owner.trim()) throw Error('Missing owner');
  shift(day,0);
  const local = calendar(zone);
  const job = digest(version,owner,zone,day);
  const result = await withLease(job, async tx => {
    const snapshot = await readArchive({owner,day,zone});
    if (snapshot?.owner !== owner || snapshot.complete !== true || !Array.isArray(snapshot.games)) {
      throw Error('Incomplete or mismatched archive');
    }
    const ids = new Set(), records = new Map();
    let excluded = 0;
    for (const game of snapshot.games) {
      if (game?.owner !== undefined && game.owner !== owner) throw Error('Mismatched game owner');
      if (!['chesscom','lichess','pgn'].includes(game?.source) ||
          (game.source === 'pgn' && game.approved !== true) ||
          !game.id || !game.pgn?.trim() || game.playerColorKnown === false ||
          !['white','black'].includes(game.playerColor) ||
          !/(Z|[+-]\d\d:\d\d)$/.test(game.playedAt) || !Number.isFinite(Date.parse(game.playedAt))) {
        excluded++;
        continue;
      }
      if (local(Date.parse(game.playedAt)).day !== day) continue;
      const id = digest(job,game.source,game.id);
      const key = digest(job, game.playerColor, game.pgn.replace(/\r\n?/g,'\n').trim());
      if (ids.has(id) || records.has(key)) continue;
      ids.add(id);
      let decisions = await tx.read(key);
      if (decisions === undefined) {
        decisions = await analyze(game);
        await tx.save(key,decisions);
      }
    records.set(key,{fingerprint:key,decisions,source:game.source,sourceUrl:typeof game.sourceUrl==='string'&&/^https:\/\/(?:www\.chess\.com\/game\/(?:live|daily)|lichess\.org)\/[A-Za-z0-9_-]+$/.test(game.sourceUrl)?game.sourceUrl:null,playerColor:game.playerColor});
    }
    const entries = [...records].sort(([a],[b]) => a.localeCompare(b));
    const games = entries.map(([fingerprint,value])=>[fingerprint,value.decisions]);
    const sources = Object.fromEntries(entries.map(([fingerprint,value])=>[fingerprint,{source:value.source,sourceUrl:value.sourceUrl,playerColor:value.playerColor}]));
    const report = {day,zone,version,excluded,games,sources};
    await tx.publish(digest(job,report), report);
    return {status:games.length ? 'reviewed' : excluded ? 'ineligible' : 'empty', count:games.length,excluded};
  });
  return result ?? {status:'busy'};
}
