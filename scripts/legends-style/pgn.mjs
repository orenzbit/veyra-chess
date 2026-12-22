// PGN mainline parser with strict legality replay. A missing value stays 'unknown'.
import { Chess, DEFAULT_POSITION, sha256, uciOf } from './core.mjs';

export const splitRecords = (text) => text.replace(/\r/g, '').split(/^(?=\[Event ")/m).filter((r) => r.trim());

export function mainlineTokens(body) {
  let out = '', depth = 0, brace = false, line = false;
  for (const ch of body) {
    if (line) { if (ch === '\n') { line = false; out += ' '; } continue; }
    if (brace) { if (ch === '}') brace = false; continue; }
    if (ch === '{') brace = true;
    else if (ch === ';') line = true;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (!depth) out += ch;
  }
  if (brace || depth) throw new Error('unbalanced comment or variation');
  return out.replace(/\$\d+/g, ' ').replace(/\d+\.+/g, ' ').split(/\s+/).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
}

// SAN resolution without generating SAN for every legal move (the rules layer replays each one).
export function sanToMove(c, token) {
  const san = token.replace(/[+#!?]+$/g, '').replace(/0/g, 'O');
  const legal = c.moves({ verbose: true });
  if (san === 'O-O' || san === 'O-O-O') return legal.find((m) => m.flags.includes(san === 'O-O' ? 'k' : 'q')) || null;
  const mt = /^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([NBRQ]))?$/.exec(san);
  if (!mt) return null;
  const [, piece, file, rank, to, promo] = mt;
  const found = legal.filter((m) => m.piece === (piece || 'P').toLowerCase() && m.to === to
    && (!file || m.from[0] === file) && (!rank || m.from[1] === rank) && (m.promotion || '') === (promo || '').toLowerCase());
  return found.length === 1 ? found[0] : null;
}

export function parseGame(record) {
  const headers = {};
  const body = [];
  for (const raw of record.split('\n')) {
    const h = /^\s*\[(\w+)\s+"(.*)"\]\s*$/.exec(raw);
    if (h && !body.join('').trim()) headers[h[1]] = h[2];
    else body.push(raw);
  }
  const fail = (reason) => ({ ok: false, reason, headers });
  if (headers.Variant && !/^(standard|from position)$/i.test(headers.Variant)) return fail('variant');
  let tokens;
  try { tokens = mainlineTokens(body.join('\n')); } catch { return fail('unbalanced'); }
  if (!tokens.length) return fail('empty');
  let c;
  try { c = new Chess(headers.SetUp === '1' && headers.FEN ? headers.FEN : DEFAULT_POSITION); } catch { return fail('bad-fen'); }
  const startFen = c.fen();
  const uci = [];
  for (const [i, token] of tokens.entries()) {
    if (c.isCheckmate() || c.isStalemate()) return fail('moves-after-end');
    const m = sanToMove(c, token);
    if (!m) return fail('illegal-or-unreadable-move@' + (i + 1));
    uci.push(uciOf(m));
    c.move({ from: m.from, to: m.to, promotion: m.promotion });
  }
  const terminator = /(1-0|0-1|1\/2-1\/2)\s*$/.exec(body.join('\n').trim())?.[1];
  const declared = ['1-0', '0-1', '1/2-1/2'].includes(headers.Result) ? headers.Result : terminator || 'unknown';
  // Only a terminal board decides a result. Resignation and time forfeits are kept as declared.
  const board = c.isCheckmate() ? (c.turn() === 'w' ? '0-1' : '1-0') : c.isStalemate() || c.isInsufficientMaterial() ? '1/2-1/2' : null;
  if (board && declared !== 'unknown' && board !== declared) return fail('result-contradicts-board');
  return { ok: true, headers, startFen, uci, result: board || declared, id: sha256(startFen + '|' + uci.join(' ')) };
}

const norm = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
// 'full' = every token of a known alias; 'initial' = surname + initial/truncation (ambiguous);
// 'team' = consultation or engine pairing; 'conflict' = same initial, different first name; else 'none'.
export function identity(name, aliases) {
  const got = norm(name).split(' ').sort().join(' ');
  if (aliases.some((a) => norm(a).split(' ').sort().join(' ') === got)) return 'full';
  const [last, first] = norm(aliases[0]).split(' ');
  if (/[:/&;]/.test(String(name || ''))) return identity(String(name).split(/[:/&;]/)[0], aliases) === 'none' ? 'none' : 'team';
  const parts = String(name || '').split(',').map(norm);
  if (parts[0] !== last || !parts[1] || parts[1][0] !== first[0]) return 'none';
  // An initial or a truncation is ambiguous; a different written-out first name is another person.
  const given = parts[1].split(' ')[0];
  return aliases.some((a) => (norm(a).split(' ')[1] || '').startsWith(given)) ? 'initial' : 'conflict';
}

export function speedClass(h) {
  const venue = `${h.Event || ''} ${h.Site || ''}`;
  if (/simul/i.test(venue)) return 'simul';
  if (/blind/i.test(venue)) return 'blindfold';
  if (/blitz|rapid|bullet|speed|armageddon|online|chess\.?com|lichess|internet|playchess/i.test(venue)) return 'fast';
  const base = /^(?:\d+\/)?(\d+)/.exec(h.TimeControl || '');
  return base ? (Number(base[1]) < 3600 ? 'fast' : 'classical') : 'unknown';
}
