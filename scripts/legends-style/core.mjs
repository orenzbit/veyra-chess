// Shared helpers. Research-only code: nothing under src/ imports it.
import { createHash } from 'node:crypto';
import { Chess, DEFAULT_POSITION } from '../../public/vendor/veyra-rules/chess-compat.js';
export { Chess, DEFAULT_POSITION };
export const PARSER_VERSION = 'veyra-legends-pgn/1';
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
export const uciOf = (m) => m.from + m.to + (m.promotion || '');
export const posKey = (fen) => fen.split(' ').slice(0, 4).join(' ');
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
