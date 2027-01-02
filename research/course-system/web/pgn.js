// Minimal PGN reader: headers, moves, comments, variations, NAGs. The rules library validates every move.
export function parsePgn(text) {
  const games = []; let headers = {}, body = [];
  const flush = () => { const moves = tokens(body.join('\n')); if (moves.length) games.push({ headers, moves }); headers = {}; body = []; };
  for (const line of String(text).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const h = /^\s*\[(\w+)\s+"(.*)"\]\s*$/.exec(line);
    if (h) { if (body.some((l) => l.trim())) flush(); headers[h[1]] = h[2]; } else body.push(line);
  }
  flush();
  return games;
}
function tokens(movetext) {
  let s = movetext.replace(/\{[^}]*\}|;[^\n]*/g, ' '), before;
  do { before = s; s = s.replace(/\([^()]*\)/g, ' '); } while (s !== before);
  return s.replace(/\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/)
    .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O')).filter((t) => /^(O-O|[KQRBNa-h])/.test(t));
}
export function replay(game, Chess) {
  const start = game.headers.FEN; const c = start ? new Chess(start) : new Chess(); const plies = [];
  for (const san of game.moves) {
    const fen = c.fen(); let m = null; try { m = c.move(san); } catch { /* reported below */ }
    if (!m) return { plies, error: `מסע לא חוקי: ${san}` };
    plies.push({ fen, uci: m.from + m.to + (m.promotion || ''), san: m.san, side: fen.split(' ')[1], moveNo: Number(fen.split(' ')[5]) || 1 });
  }
  return { plies, error: null };
}
