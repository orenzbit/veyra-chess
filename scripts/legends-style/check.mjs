// Fast checks of the research pipeline. All positions and games here are synthetic.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { Chess, rng, uciOf, DEFAULT_POSITION } from './core.mjs';
import { parseGame, identity } from './pgn.mjs';
import { PLAYERS, assertTrainable } from './players.mjs';
import { rankMoves, gate, mateIn, allowsMateInOne } from './search.mjs';
import { FEATURES, chooseStyledMove, train, example, probabilities } from './style.mjs';
import { splitGames } from './split.mjs';

let passed = 0, failed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log('ok  ', name); } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message); }
};
const game = (moves, extra = '') => parseGame(`[Event "synthetic"]\n[White "A"]\n[Black "B"]\n${extra}\n\n${moves}\n`);
const legalUci = (fen) => new Chess(fen).moves({ verbose: true }).map(uciOf);

await test('parser: comments, variations, NAGs, castling, en passant', () => {
  const g = game('1. e4 {x (y)} c6 2. e5 (2. d4 d5 (2... e5)) d5 $1 3. exd6 Nf6 4. Nf3 e6 5. Be2 Bxd6 6. O-O 1-0');
  assert.equal(g.ok, true);
  assert.equal(g.uci[4], 'e5d6');
  assert.equal(g.uci.at(-1), 'e1g1');
  assert.equal(g.result, '1-0', 'resignation without mate is kept');
});
await test('parser: start FEN with black to move and underpromotion', () => {
  const g = game('1... f1=N *', '[SetUp "1"]\n[FEN "8/8/8/8/8/6k1/5p2/1K6 b - - 0 1"]');
  assert.equal(g.ok, true);
  assert.deepEqual(g.uci, ['f2f1n']);
  assert.equal(g.result, '1/2-1/2', 'insufficient material decides');
});
await test('parser: rejects illegal moves and a result that contradicts mate', () => {
  assert.match(game('1. e4 e5 2. Ke3 *').reason, /^illegal/);
  assert.equal(game('1. f3 e5 2. g4 Qh4# 1-0').reason, 'result-contradicts-board');
  assert.equal(game('1. f3 e5 2. g4 Qh4#').result, '0-1');
});
await test('identity: full, initial, team, another person', () => {
  const a = ['Anand, Viswanathan'];
  assert.equal(identity('Anand,Viswanathan', a), 'full');
  assert.equal(identity('Anand,V', a), 'initial');
  assert.equal(identity('Anand,Vignesh', a), 'conflict');
  assert.equal(identity('Anand,V / Engine', a), 'team');
  assert.equal(identity('Other,V', a), 'none');
});
await test('canonical id ignores headers, so the same game counts once from either side', () => {
  assert.equal(game('1. e4 e5 1-0').id, game('1. e4 e5 *', '[Date "1990.01.01"]').id);
});
await test('rights: every one of the 12 players is blocked', () => {
  assert.equal(PLAYERS.length, 12);
  for (const p of PLAYERS) assert.throws(() => assertTrainable(p), /BLOCKED/);
  assert.doesNotThrow(() => assertTrainable({ rights: { training: 'granted', licenseRef: 'synthetic' } }));
});

const row = (id, moves) => ({ id, uci: moves.split(' '), examples: [] });
await test('split: start position links nothing; prefixes and transpositions link; order independent', () => {
  const shuffle = 'g1f3 g8f6 f3g1 f6g8 '.repeat(5).trim();
  const a = row('a', 'e2e4 e7e5'), b = row('b', 'd2d4 d7d5');
  const c = row('c', shuffle + ' e2e4'), d = row('d', shuffle + ' d2d4');
  const t1 = row('t1', 'g1f3 g8f6 b1c3 b8c6'), t2 = row('t2', 'b1c3 b8c6 g1f3 g8f6');
  const out = splitGames([a, b, c, d], { seed: 7 });
  assert.notEqual(out[0].group, out[1].group);
  assert.equal(out[2].group, out[3].group, 'shared 20-ply prefix');
  const tr = splitGames([t1, t2], { seed: 7, linkPly: 4 });
  assert.equal(tr[0].group, tr[1].group, 'transposition');
  const again = splitGames([d, c, b, a], { seed: 7 });
  for (const g of out) assert.equal(again.find((x) => x.id === g.id).partition, g.partition);
});

const extreme = (seed) => { const r = rng(seed); return FEATURES.map(() => (r() - 0.5) * 200); };
const styled = (fen, profile, options = { depth: 2 }) => chooseStyledMove(new Chess(fen), profile, options);
await test('gate: a proven mate is never given up (5 seeds of extreme profiles)', () => {
  const fen = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
  for (let s = 1; s <= 5; s++) assert.equal(styled(fen, extreme(s)).uci, 'd1d8');
});
await test('gate: a losing check or sacrifice never beats a safe move (5 seeds)', () => {
  const fen = '6k1/5ppp/4p3/3p4/8/8/5PPP/3Q2K1 w - - 0 1';
  const eager = FEATURES.map((f) => (f === 'capture' || f === 'check' ? 500 : 0));
  for (const profile of [eager, ...[1, 2, 3, 4, 5].map(extreme)]) {
    const m = styled(fen, profile).uci;
    assert.notEqual(m, 'd1d5', 'queen for a defended pawn');
    assert.ok(legalUci(fen).includes(m));
  }
});
await test('gate: never walks into mate in one when a defence exists (5 seeds)', () => {
  const fen = '3r2k1/5ppp/8/8/8/8/5PPP/2R3K1 w - - 0 1';
  for (let s = 1; s <= 5; s++) {
    const c = new Chess(fen);
    const uci = styled(fen, extreme(s)).uci;
    const m = c.moves({ verbose: true }).find((x) => uciOf(x) === uci);
    assert.equal(allowsMateInOne(c, m), false, uci);
  }
});
await test('underpromotion: the stalemating queen is never chosen', () => {
  const fen = '8/5P1k/8/5K2/8/8/8/8 w - - 0 1';
  const q = new Chess(fen); q.move({ from: 'f7', to: 'f8', promotion: 'q' });
  assert.equal(q.isStalemate(), true);
  for (let s = 1; s <= 5; s++) assert.notEqual(styled(fen, extreme(s), { depth: 3 }).uci, 'f7f8q');
});
await test('draws with legal moves stay draws at any depth: 50 moves and repetition', () => {
  const fifty = new Chess('4k3/8/8/8/8/8/8/R3K3 w - - 100 80');
  assert.ok(fifty.moves().length);
  assert.equal(rankMoves(fifty, { depth: 4 }).terminal, true);
  const c = new Chess(DEFAULT_POSITION);
  for (let i = 0; i < 2; i++) for (const m of ['Nf3', 'Nf6', 'Ng1', 'Ng8']) c.move(m);
  assert.ok(c.moves().length);
  assert.equal(rankMoves(c, { depth: 3 }).terminal, true);
});
await test('a repetition that the history makes available scores as a draw', () => {
  const c = new Chess(DEFAULT_POSITION);
  for (const m of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1']) c.move(m);
  assert.equal(rankMoves(c, { depth: 1 }).moves.find((m) => m.uci === 'f6g8').score, 0);
});
await test('interrupted search turns style off; a broken profile turns style off', () => {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
  const cut = styled(fen, extreme(1), { depth: 3, maxNodes: 40 });
  assert.equal(cut.style, false);
  assert.equal(cut.reason, 'incomplete-search');
  for (const bad of [null, [1, 2], FEATURES.map(() => NaN), {}]) assert.equal(styled(fen, bad, { depth: 1 }).style, false);
});
await test('search leaves the game and its history untouched', () => {
  const c = new Chess(DEFAULT_POSITION);
  c.move('e4'); c.move('e5');
  const before = [c.fen(), c.history().join()];
  chooseStyledMove(c, extreme(2), { depth: 2 });
  assert.deepEqual([c.fen(), c.history().join()], before);
  assert.equal(mateIn(12), null);
});
await test('candidates do not depend on the chosen move; training learns a planted preference', () => {
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
  const a = example(new Chess(fen), 'g8f6', {}, { depth: 1 }), b = example(new Chess(fen), 'a7a6', {}, { depth: 1 });
  assert.deepEqual(a.candidates, b.candidates);
  const pawn = a.candidates.find((x) => x.x[FEATURES.indexOf('pawnMove')]);
  const w = train([{ ...a, chosen: pawn.uci }], { lambda: 0.1 });
  const p = probabilities(w, a.candidates);
  assert.ok(p[a.candidates.indexOf(pawn)] > 1 / a.candidates.length);
});
await test('isolation: nothing under src/ imports the research code', async () => {
  for (const f of await readdir('src', { recursive: true })) {
    if (/\.(ts|js|mjs)$/.test(f)) assert.doesNotMatch(await readFile('src/' + f, 'utf8'), /legends-style/, f);
  }
});
console.log(`${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
