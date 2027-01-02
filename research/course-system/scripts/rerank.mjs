// node scripts/rerank.mjs train <scored.jsonl> <model.json>
// node scripts/rerank.mjs eval <model.json> <scored.jsonl>
import { readFileSync, writeFileSync } from 'node:fs';
import { features, score } from '../web/rerank.js';
const [cmd, a, b] = process.argv.slice(2);
const read = (f) => readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse);

function prepare(rows) {
  return rows.map((r) => ({ x: features(r), t: r.list.findIndex((c) => c.uci === r.played), game: r.game })).filter((r) => r.t >= 0);
}
function train(data, h, epochs, decay) {
  const n = data[0].x[0].length, size = n + h * (n + 2);
  let seed = 7;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const w = Float64Array.from({ length: size }, (_, i) => (i < n ? 0 : (rnd() - 0.5) * 0.3));
  w[0] = 1; // start as "trust the network"
  const m = new Float64Array(size), v = new Float64Array(size), g = new Float64Array(size);
  const order = data.map((_, i) => i);
  let step = 0;
  for (let e = 0; e < epochs; e++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (let s = 0; s < order.length; s += 64) {
      const ids = order.slice(s, s + 64);
      g.fill(0);
      for (const id of ids) {
        const { x, t } = data[id];
        const hidden = x.map((c) => Array.from({ length: h }, (_, j) => {
          const at = n + j * (n + 2);
          let z = w[at + n];
          for (let i = 0; i < n; i++) z += w[at + i] * c[i];
          return Math.tanh(z);
        }));
        const out = x.map((c, k) => { let o = 0; for (let i = 0; i < n; i++) o += w[i] * c[i]; for (let j = 0; j < h; j++) o += w[n + j * (n + 2) + n + 1] * hidden[k][j]; return o; });
        const top = Math.max(...out), ex = out.map((o) => Math.exp(o - top)), sum = ex.reduce((p, q) => p + q, 0);
        for (let k = 0; k < x.length; k++) {
          const err = ex[k] / sum - (k === t ? 1 : 0), c = x[k];
          for (let i = 0; i < n; i++) g[i] += err * c[i];
          for (let j = 0; j < h; j++) {
            const at = n + j * (n + 2), back = err * w[at + n + 1] * (1 - hidden[k][j] ** 2);
            for (let i = 0; i < n; i++) g[at + i] += back * c[i];
            g[at + n] += back;
            g[at + n + 1] += err * hidden[k][j];
          }
        }
      }
      step++;
      for (let i = 0; i < size; i++) {
        const gi = g[i] / ids.length + decay * w[i];
        m[i] = 0.9 * m[i] + 0.1 * gi; v[i] = 0.999 * v[i] + 0.001 * gi * gi;
        w[i] -= (0.01 * (m[i] / (1 - 0.9 ** step))) / (Math.sqrt(v[i] / (1 - 0.999 ** step)) + 1e-8);
      }
    }
  }
  return { h, w: Array.from(w) };
}
function accuracy(model, data) {
  let top1 = 0, top3 = 0;
  for (const { x, t } of data) {
    const vals = x.map((c) => score(model, c)), r = vals.filter((v) => v > vals[t]).length;
    top1 += r === 0; top3 += r < 3;
  }
  return [top1, top3];
}

if (cmd === 'train') {
  const data = prepare(read(a));
  // choose the shape on games the choice was not fitted on
  const fit = data.filter((r) => Math.floor(r.game / 10) % 5 !== 0), hold = data.filter((r) => Math.floor(r.game / 10) % 5 === 0);
  let best = null;
  for (const [h, epochs, decay] of [[0, 30, 0.001], [0, 60, 0.0001], [8, 30, 0.001], [8, 60, 0.003]]) {
    const acc = accuracy(train(fit, h, epochs, decay), hold)[0] / hold.length;
    console.log(`shape h=${h} epochs=${epochs} decay=${decay}: ${(100 * acc).toFixed(2)}%`);
    if (!best || acc > best.acc) best = { acc, h, epochs, decay };
  }
  writeFileSync(b, JSON.stringify(train(data, best.h, best.epochs, best.decay)));
} else {
  const model = JSON.parse(readFileSync(a, 'utf8'));
  const rows = read(b);
  const data = prepare(rows), [t1, t3] = accuracy(model, data);
  const pct = (x) => ((100 * x) / rows.length).toFixed(2) + '%';
  const netTop = rows.filter((r) => r.list.reduce((p, c) => (c.p > p.p ? c : p)).uci === r.played).length;
  const net3 = rows.filter((r) => [...r.list].sort((p, q) => q.p - p.p).slice(0, 3).some((c) => c.uci === r.played)).length;
  console.log(`n=${rows.length} | net ${pct(netTop)} (top3 ${pct(net3)}) | engine ${pct(rows.filter((r) => r.root === r.played).length)} | net+judge ${pct(t1)} (top3 ${pct(t3)})`);
}
