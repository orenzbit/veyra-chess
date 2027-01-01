// Same positions, two bots: how much better is the second, and how sure are we (95%)?
// node scripts/paired.mjs <modelA.json> <scoredA.jsonl> <modelB.json> <scoredB.jsonl>
import { readFileSync } from 'node:fs';
import { rank } from '../web/rerank.js';
const [ma, fa, mb, fb] = process.argv.slice(2);
const hits = (m, f) => { const model = JSON.parse(readFileSync(m, 'utf8')); return readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse).map((r) => ({ k: r.game + ':' + r.ply, ok: rank(model, r)[0] === r.played ? 1 : 0 })); };
const a = hits(ma, fa), b = new Map(hits(mb, fb).map((r) => [r.k, r.ok]));
const d = a.filter((r) => b.has(r.k)).map((r) => b.get(r.k) - r.ok), n = d.length;
const mean = d.reduce((p, q) => p + q, 0) / n, se = Math.sqrt(d.reduce((p, q) => p + (q - mean) ** 2, 0) / (n - 1) / n);
console.log(`n=${n} B-A ${(100 * mean).toFixed(2)} points (95%: ${(100 * (mean - 1.96 * se)).toFixed(2)} to ${(100 * (mean + 1.96 * se)).toFixed(2)})`);
