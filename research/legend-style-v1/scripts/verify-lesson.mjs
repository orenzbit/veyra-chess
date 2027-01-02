// Checks every machine-readable chess claim in a lesson against both board.mjs and the repo rules.
import { Chess } from './common.mjs';
import { fromFen, toFen, attackers, sq, name, inCheck } from './board.mjs';
import { play, parseUci, after, balance } from './tactics.mjs';
export function replay(fen, line = []) {
  const repo = new Chess(fen); let s = fromFen(fen); const san = [];
  for (const u of line) {
    if (!parseUci(s, u)) throw new Error(`illegal ${u}`);
    const m = repo.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    if (!m) throw new Error(`repo rules reject ${u}`);
    san.push(m.san); s = play(s, u);
  }
  return { s, san };
}
export function check(a) {
  const { s } = replay(a.fen, a.line);
  if (a.type === 'legal') return !!parseUci(s, a.move);
  if (a.type === 'attacks') return attackers(s.b, sq(a.target), s.b[sq(a.from)]?.c).map(name).includes(a.from);
  if (a.type === 'not_attacks') return !attackers(s.b, sq(a.target), s.b[sq(a.from)]?.c).map(name).includes(a.from);
  if (a.type === 'empty') return !s.b[sq(a.target)];
  if (a.type === 'in_check') return inCheck(s);
  if (a.type === 'material') return balance(s, a.side) === a.value;
  if (a.type === 'search') return after(s, a.move, a.plies) === a.value; // material from mover after `plies` more plies
  throw new Error('unknown assertion ' + a.type);
}
export const verifyAll = (list) => list.map((a) => { try { return { ...a, ok: check(a) }; } catch (e) { return { ...a, ok: false, error: e.message }; } });
