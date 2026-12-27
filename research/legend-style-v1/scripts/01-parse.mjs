// Strict legality replay of every record. Usage: node 01-parse.mjs <shard> <shards>
import { writeFileSync } from 'node:fs';
import { OUT, PLAYERS, chunksOf, parseGame, identity, prod } from './common.mjs';
const [shard, shards] = process.argv.slice(2).map(Number);
const order = ['nakamura', 'tal', 'carlsen', 'karpov', 'anand', 'kasparov', 'polgarj', 'marshall', 'fischer', 'anderssen', 'capablanca', 'morphy'];
for (const [i, id] of order.entries()) {
  if (i % shards !== shard) continue;
  const p = PLAYERS.find((x) => x.id === id), s = prod.sources.find((x) => x.id === id);
  const rows = chunksOf(p.file).map((chunk, index) => {
    const g = parseGame(chunk.replace(/\r/g, '')), h = g.headers;
    return { index, ok: g.ok, reason: g.reason || '', uci: g.uci || null, gid: g.id || '', startFen: g.startFen || '', result: g.result || '',
      h: Object.fromEntries(['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'ECO', 'TimeControl', 'Result'].map((k) => [k, h[k] ?? ''])),
      w: identity(h.White, p.aliases), b: identity(h.Black, p.aliases),
      pw: prod.matchesPlayerName(h.White, s), pb: prod.matchesPlayerName(h.Black, s), venue: prod.classifyGame(h) };
  });
  writeFileSync(`${OUT}work/${id}.parsed.json`, JSON.stringify(rows));
  console.log(id, rows.length, rows.filter((r) => !r.ok).length);
}
