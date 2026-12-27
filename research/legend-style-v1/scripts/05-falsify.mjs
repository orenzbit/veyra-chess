// Tries to break the three headline claims with comparisons that were not part of the status rule.
import { readFileSync, writeFileSync } from 'node:fs';
import { OUT } from './common.mjs';
const J = (f) => JSON.parse(readFileSync(OUT + f));
const games = J('work/features.json'), ledger = J('work/ledger.json');
// features.json rows are in ledger order (train + separate_fast, grouped by player).
const rows = ledger.filter((r) => r.status === 'train' || r.status === 'separate_fast');
const order = []; for (const p of [...new Set(games.map((g) => g.player))]) order.push(...rows.filter((r) => r.player === p));
if (order.length !== games.length || order.some((r, i) => r.player !== games[i].player || r.color !== games[i].color)) throw new Error('row alignment failed');
games.forEach((g, i) => Object.assign(g, { opponent: order[i].color === 'w' ? order[i].black : order[i].white, shared: order[i].shared_with }));
const LEGEND = /^(Anand|Anderssen|Capablanca|Carlsen|Fischer|Karpov|Kasparov|Marshall|Morphy|Nakamura|Polgar, ?J|Tal, ?M|Botvinnik|Petrosian|Spassky|Smyslov|Korchnoi|Alekhine|Lasker|Kramnik|Topalov)/i;
function diff(list, key) {
  let a = [0, 0], b = [0, 0]; for (const g of list) { if (g.me[key]) { a[0] += g.me[key][0]; a[1] += g.me[key][1]; } if (g.opp[key]) { b[0] += g.opp[key][0]; b[1] += g.opp[key][1]; } }
  if (!a[0] || !b[0]) return null;
  const ra = a[1] / a[0], rb = b[1] / b[0]; let v = 0, G = 0;
  for (const g of list) { const x = g.me[key], y = g.opp[key]; if (!x && !y) continue; G++; v += ((x ? (x[1] - ra * x[0]) / a[0] : 0) - (y ? (y[1] - rb * y[0]) / b[0] : 0)) ** 2; }
  const se = Math.sqrt(v * G / (G - 1));
  return { games: G, n: a[0], rate: ra, opp: rb, diff: ra - rb, z: se ? (ra - rb) / se : 0 };
}
const HEADLINE = [['tal', 'offer'], ['karpov', 'offer'], ['morphy', 'develop']];
const EXTRA = [['tal', 'sacrifice_kept'], ['tal', 'into_half'], ['carlsen', 'into_half'], ['capablanca', 'retreat'], ['morphy', 'into_half'], ['nakamura', 'king_center']];
const out = [];
for (const [p, f] of [...HEADLINE, ...EXTRA]) {
  const list = games.filter((g) => g.player === p && g.tempo === 'main');
  const cuts = { all: list, losses: list.filter((g) => g.res === 'loss'), wins: list.filter((g) => g.res === 'win'), draws: list.filter((g) => g.res === 'draw'),
    vs_elite: list.filter((g) => LEGEND.test(g.opponent)) };
  for (const y of [...new Set(list.map((g) => Math.floor(g.year / 10) * 10))].sort()) cuts['decade_' + y] = list.filter((g) => Math.floor(g.year / 10) * 10 === y);
  const key = f + (f === 'develop' ? '|all' : '|all');
  const res = Object.fromEntries(Object.entries(cuts).map(([n, l]) => [n, diff(l, key)]).filter(([, x]) => x && x.n >= 100));
  if (f !== 'develop') res.level_material = diff(list, f + '|level');
  out.push({ player: p, feature: f, headline: HEADLINE.some(([a, b]) => a === p && b === f), cuts: res });
}
writeFileSync(OUT + 'evidence/falsification.json', JSON.stringify(out, null, 1));
for (const o of out) console.log(o.player, o.feature, Object.entries(o.cuts).map(([n, x]) => `${n}:${(100 * x.rate).toFixed(1)}/${(100 * x.opp).toFixed(1)} z${x.z.toFixed(1)} n${x.n}`).join(' | '));
