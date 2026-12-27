// Intake of the CC0 Tal collection: legality replay, dedupe, and exclusion of every game/position held out by v1.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const ROOT = new URL('../../../', import.meta.url).pathname, OUT = new URL('../', import.meta.url).pathname;
const V1 = ROOT + 'research/legend-style-v1/';
const { parseGame } = await import(ROOT + 'scripts/legends-style/pgn.mjs');
const { Chess } = await import(ROOT + 'public/vendor/veyra-rules/chess-compat.js');
const sha = (d) => createHash('sha256').update(d).digest('hex');
const raw = readFileSync(OUT + 'sources/chesspgn/tal-life-and-games.pgn', 'utf8').replace(/\r/g, '');
// The file lost many line breaks: split on result->header, then restore the separators. Legality replay checks the repair.
const records = raw.split(/(?<=1-0|0-1|1\/2-1\/2|\*)\s*(?=\[(?:Event|Site|Date) ")/).filter((r) => r.trim());
const repair = (r) => {
  const cut = r.lastIndexOf('"]') + 2;
  const head = r.slice(0, cut).replace(/\]\s*\[/g, ']\n[');
  const body = r.slice(cut).replace(/([a-h][1-8])(\d+\.)/g, '$1 $2')
    .replace(/((?:[a-h][1-8]|O-O(?:-O)?|=[QRBN])[+#]?)(?=[KQRBNO]|[a-h][x1-8])/g, '$1 ');
  return head + '\n\n' + body;
};
const v1 = JSON.parse(readFileSync(V1 + 'work/tal.parsed.json', 'utf8'));
const status = new Map();
for (const line of readFileSync(V1 + 'game-ledger.csv', 'utf8').split('\n')) if (line.startsWith('tal,Tal.pgn,')) { const i = Number(line.split(',')[2]); status.set(i, /,holdout,/.test(line) ? 'holdout' : /,train,/.test(line) ? 'train' : 'excluded'); }
const blind = new Set(readFileSync(V1 + 'blind-review/positions.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((p) => p.player === 'tal').map((p) => p.fen.split(' ').slice(0, 3).join(' ')));
const games = [], rejected = [], seen = new Set();
for (const [index, rec] of records.entries()) {
  const g = parseGame(repair(rec));
  if (!g.ok) { rejected.push({ index, reason: g.reason, white: g.headers.White, black: g.headers.Black }); continue; }
  const tw = /\btal\b/i.test(g.headers.White || ''), tb = /\btal\b/i.test(g.headers.Black || '');
  if (tw === tb) { rejected.push({ index, reason: 'tal-side-unclear', white: g.headers.White, black: g.headers.Black }); continue; }
  if (seen.has(g.id)) { rejected.push({ index, reason: 'duplicate', white: g.headers.White, black: g.headers.Black }); continue; }
  seen.add(g.id);
  // Same game in v1 = identical first 30 plies (or the whole shorter game).
  const same = v1.map((r, i) => [r, i]).filter(([r]) => r.ok && r.uci && (() => { const n = Math.min(30, r.uci.length, g.uci.length); return n >= 16 && r.uci.slice(0, n).join() === g.uci.slice(0, n).join(); })());
  const splits = same.map(([, i]) => status.get(i) || 'unknown');
  const c = new Chess(g.startFen); let blindHit = 0;
  for (const u of g.uci) { if (blind.has(c.fen().split(' ').slice(0, 3).join(' ')) && Number(c.fen().split(' ')[5]) > 8) blindHit++; c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); }
  let split = 'train', why = '';
  if (splits.includes('holdout')) [split, why] = ['test', 'matches v1 holdout record'];
  else if (blindHit) [split, why] = ['test', 'position appears in v1 blind-review set'];
  else if (!same.length && parseInt(g.id.slice(0, 8), 16) % 10 === 0) [split, why] = ['test', 'new game reserved by hash mod 10'];
  games.push({ game_id: 'cc0tal-' + g.id.slice(0, 16), source_index: index, tal_color: tw ? 'w' : 'b', white: g.headers.White, black: g.headers.Black,
    event: g.headers.Event || '', site: g.headers.Site || '', date: g.headers.Date || '', eco: g.headers.ECO || '', result: g.result, plies: g.uci.length,
    start_fen: g.startFen, uci: g.uci, v1_records: same.map(([, i]) => i), dataset_split: split, split_reason: why });
}
const count = (k) => games.filter(k).length;
const summary = { source_sha256: sha(readFileSync(OUT + 'sources/chesspgn/tal-life-and-games.pgn')), records: records.length, accepted: games.length, rejected: rejected.length,
  train: count((g) => g.dataset_split === 'train'), test: count((g) => g.dataset_split === 'test'), matched_in_v1_file: count((g) => g.v1_records.length), tal_wins: count((g) => g.result === (g.tal_color === 'w' ? '1-0' : '0-1')),
  tal_draws: count((g) => g.result === '1/2-1/2'), tal_losses: count((g) => g.result === (g.tal_color === 'w' ? '0-1' : '1-0')), years: [...new Set(games.map((g) => g.date.slice(0, 4)))].sort(), rejected_detail: rejected };
writeFileSync(OUT + 'work/cc0-games.json', JSON.stringify(games));
writeFileSync(OUT + 'validation/legality-report.json', JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));
