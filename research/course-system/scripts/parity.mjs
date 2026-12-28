// The browser network must give the same top move as the native one on every checked position.
import { readFileSync } from 'node:fs';
import { loadNet } from '../web/net.js';
const W = new URL('../work/', import.meta.url).pathname;
const net = await loadNet(readFileSync(W + 'talnet.wasm'), readFileSync(W + 'tal.bin'));
const rows = readFileSync(W + 'test.jsonl', 'utf8').trim().split('\n').map(JSON.parse).filter((_, i) => i % 29 === 0);
let same = 0;
for (const r of rows) {
  const top = net.predict(r.fen, r.history.at(-1)?.slice(2, 4), r.history.at(-2)?.slice(2, 4))[0].uci;
  if (top === r.net) same++; else console.log('differs', r.game, r.ply, top, r.net);
}
console.log(`parity ${same}/${rows.length}`);
process.exit(same === rows.length ? 0 : 1);
