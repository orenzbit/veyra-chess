// Game-grouped split. Games sharing a 20-ply prefix or any position from ply 24 on (transpositions)
// land in one group; a group has exactly one partition. The start position links nothing.
import { Chess, DEFAULT_POSITION, posKey, sha256 } from './core.mjs';

export function positionKeys(uci, startFen = DEFAULT_POSITION) {
  const c = new Chess(startFen);
  return [posKey(c.fen()), ...uci.map((m) => { c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); return posKey(c.fen()); })];
}

export function splitGames(games, { seed = 1, linkPly = 24, prefixPlies = 20 } = {}) {
  const parent = games.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const owner = new Map();
  const link = (key, i) => { if (owner.has(key)) parent[find(i)] = find(owner.get(key)); else owner.set(key, i); };
  const keys = games.map((g) => positionKeys(g.uci, g.startFen));
  games.forEach((g, i) => {
    link('id:' + g.id, i);
    if (g.uci.length >= prefixPlies) link('pre:' + g.uci.slice(0, prefixPlies).join(' '), i);
    for (const k of keys[i].slice(linkPly)) link('pos:' + k, i);
  });
  const name = new Map(); // group name = smallest member id, independent of input order
  games.forEach((g, i) => { const r = find(i); if (!name.has(r) || g.id < name.get(r)) name.set(r, g.id); });
  const rows = games.map((g, i) => {
    const group = name.get(find(i));
    const bucket = parseInt(sha256(`${seed}:${group}`).slice(0, 8), 16) % 10;
    return { ...g, group, partition: bucket < 6 ? 'train' : bucket < 8 ? 'validation' : 'holdout', keys: keys[i] };
  });
  // Positions already seen in training are removed from evaluation.
  const seen = new Set(rows.filter((r) => r.partition === 'train').flatMap((r) => r.keys));
  return rows.map(({ keys: k, ...r }) => (r.partition === 'train' ? r
    : { ...r, examples: (r.examples || []).filter((e) => !seen.has(k[e.ply])) }));
}
