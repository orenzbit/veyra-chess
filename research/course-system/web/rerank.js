// Second judge: re-orders the network's candidates, using what the engine says about each one.
// It learns only from the real player's moves. Same code in training (Node) and in the browser.
const PIECES = ['p', 'n', 'b', 'r', 'q'];
export function features(row) {
  const best = Math.max(...row.list.map((c) => c.s)), top = Math.max(...row.list.map((c) => c.p));
  const early = row.ply < 24 ? 1 : 0, late = row.ply >= 60 ? 1 : 0;
  return row.list.map((c) => {
    const lp = Math.log(Math.max(c.p, 1e-6)), d = Math.max(-10, (c.s - best) / 100);
    return [lp, d, (d * d) / 10, c.s === best ? 1 : 0, c.root ? 1 : 0, c.p === top ? 1 : 0, c.cap ? 1 : 0, c.check ? 1 : 0,
      ...PIECES.map((p) => (c.piece === p ? 1 : 0)), early * lp, early * d, late * lp, late * d, c.cap ? d : 0, c.check ? d : 0];
  });
}
/** model: { h, w } — h hidden tanh units on top of a straight linear part. */
export function score(model, x) {
  const n = x.length, { h, w } = model;
  let out = 0;
  for (let i = 0; i < n; i++) out += w[i] * x[i];
  for (let j = 0; j < h; j++) {
    const at = n + j * (n + 2);
    let z = w[at + n];
    for (let i = 0; i < n; i++) z += w[at + i] * x[i];
    out += w[at + n + 1] * Math.tanh(z);
  }
  return out;
}
export const rank = (model, row) => features(row).map((x, i) => ({ uci: row.list[i].uci, v: score(model, x) })).sort((a, b) => b.v - a.v).map((m) => m.uci);
