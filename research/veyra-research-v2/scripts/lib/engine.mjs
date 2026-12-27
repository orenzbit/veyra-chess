// Thin wrapper over Veyra's own Chessy (MIT). Scores are returned from WHITE's point of view by the engine; pov() flips.
const ROOT = new URL('../../../../', import.meta.url).pathname;
const { loadEngine } = await import(ROOT + 'netlify/functions/lib/engine-node.mjs');
export const { Chess } = await import(ROOT + 'public/vendor/veyra-rules/chess-compat.js');
const engine = await loadEngine({ candidates: [ROOT + 'public/vendor/chessy-ai-fast.wasm'] });
export const apply = (fen, u) => { const c = new Chess(fen); if (!c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })) throw new Error('illegal ' + u + ' ' + fen); return c; };
export const search = (fen, nodeLimit) => engine.search(fen, { maxDepth: 30, nodeLimit });
// White-POV score of the position reached after u; terminal boards are scored without the engine.
export function child(fen, u, nodeLimit) {
  const c = apply(fen, u);
  if (c.isCheckmate()) return { score: c.turn() === 'b' ? 999999 : -999999, depth: 0 };
  if (c.isStalemate() || c.isInsufficientMaterial()) return { score: 0, depth: 0 };
  return search(c.fen(), nodeLimit);
}
export const clamp = (s) => Math.max(-2000, Math.min(2000, s));
