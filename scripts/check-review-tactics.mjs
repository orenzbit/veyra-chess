import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hebrewWithMoves } from '../src/coach-words-panel.ts';
import { Chess } from '../rules-src/chess-compat.mjs';
import { createEngine } from './review-benchmark.mjs';
import { reviewMoveExplanation } from '../src/coach-explain.ts';
import { forkOfferMaterial, reviewScoreText, analyzeGameMoves, classifyReviewMove } from '../src/review-metrics.ts';

test('White POV uses centipawns, even beyond five pawns', () => {
  for (const [cp, text] of [[0,'0.00'], [1,'+0.01'], [-368,'-3.68'], [-1078,'-10.78'], [1234,'+12.34']]) {
    assert.equal(reviewScoreText(cp), text);
  }
});
test('missing score and forced mate never look like a pawn evaluation', () => {
  for (const cp of [undefined, null, NaN, Infinity]) assert.equal(reviewScoreText(cp), '—');
  assert.equal(reviewScoreText(90000), 'מט ללבן');
  assert.equal(reviewScoreText(-99999, 'en'), 'Black mates');
});

const grades = overrides => classifyReviewMove({
  bestUci: 'a2a3', playedUci: 'a2a4', legalMoveCount: 20, isBookMove: false,
  drop: 0.04, moverChanceBefore: 6, moverChanceAfter: 2, ordinaryCpLoss: 335, verifiedForkLoss: true, ...overrides
});
test('a major loss near zero cannot hide behind a small probability change', () => {
  assert.equal(grades({}), 'mistake');
  assert.equal(grades({ verifiedForkLoss: false }), 'good');
  assert.equal(grades({ ordinaryCpLoss: 299 }), 'good');
  assert.equal(grades({ ordinaryCpLoss: null }), 'good');
  assert.equal(grades({ moverChanceBefore: 52, moverChanceAfter: 48 }), 'good');
});
test('preserving a clear edge softens only a borderline mistake', () => {
  const winning = { moverChanceBefore: 85, moverChanceAfter: 73, ordinaryCpLoss: 200, drop: 0.12 };
  assert.equal(grades(winning), 'inaccuracy');
  assert.equal(grades({ ...winning, ordinaryCpLoss: 300 }), 'mistake');
  assert.equal(grades({ ...winning, ordinaryCpLoss: null }), 'mistake');
  assert.equal(grades({ ...winning, moverChanceBefore: 72, moverChanceAfter: 60 }), 'mistake');
  assert.equal(grades({ ...winning, moverChanceAfter: 70, drop: 0.15 }), 'miss');
  assert.equal(grades({ moverChanceBefore: 52, moverChanceAfter: 22, drop: 0.3 }), 'blunder');
});
test('book, forced, mate, best and only good move keep priority', () => {
  assert.equal(grades({ isBookMove: true }), 'book');
  assert.equal(grades({ legalMoveCount: 1 }), 'forced');
  assert.equal(grades({ isMateMove: true }), 'best');
  assert.equal(grades({ playedUci: 'a2a3' }), 'best');
  assert.equal(grades({ playedUci: 'a2a3', moverChanceBefore: 70, moverSecondBestChance: 52 }), 'great');
});

// Match the boards in the comparison from the first known position. No
// assumptions about the missing opening moves, book or player metadata.
const start = 'r1bqkb1r/pppp1ppp/5n2/4p3/3nP3/2Q4N/PPPP1PPP/RNB1KB1R b KQkq - 3 5';
const game = new Chess(start);
const moves = 'Nxe4 Qc4 Bb4 Na3 Bxa3 bxa3 d5 Qd3 Bxh3 gxh3 c5 f3 c4 Qe3 Nxc2+'.split(' ').map(san => game.move(san));
const explain = (i, result) => reviewMoveExplanation(Chess, moves[i].before, moves[i].lan, result);

test('real review worker, both colours, all reported positions', async () => {
  const engine = await createEngine(process.cwd());
  let id = 0;
  const rows = await analyzeGameMoves(moves, {
    Chess, openingLines: new Set(),
    analyzePosition: (fen, afterFen, mover, cachedBefore, alternatives) =>
      engine({ id: ++id, fen, afterFen, mover: { from: mover.from, to: mover.to }, cachedBefore, alternatives })
  });
  for (const [i, grade, score] of [
    [0, 'best', '-3.68'], [2, 'brilliant', '-1.99'], [8, 'best', '-4.79'],
    [10, 'inaccuracy', '-3.79'], [13, 'mistake', '-10.78']
  ]) {
    assert.equal(rows[i].classification, grade, moves[i].san);
    assert.equal(reviewScoreText(rows[i].afterScore), score);
  }
  assert.deepEqual(rows[2].sacrifice, { material: 3 });
  assert.equal(rows[2].cpLoss, 203);
  assert.equal(rows[2].bestUci, 'd7d5');
  assert.equal(rows[13].cpLoss, 335);
  assert.match(explain(0, rows[0]), /הפרש תוקף את המלכה ב-c3/);
  assert.match(explain(2, rows[2]), /Qxb4.*Nxc2\+.*Nxb4.*Bd3.*d5.*c4/);
  assert.match(explain(8, rows[8]), /gxh3.*h2.*h3.*Bb2.*d4/);
  assert.match(explain(10, rows[10]), /מגן.*d4.*c3.*Qf6.*f2/);
  assert.match(explain(13, rows[13]), /Nxc2\+.*המלכה.*Nxe3.*Qh4\+.*Qxd4/);
  assert.match(explain(14, rows[14]), /שח.*המלכה ב-e3/);
});

test('the sample continuation uses the right SAN for each king square', () => {
  for (const [i, line] of [[2, 'Qxb4 Nxc2+'], [13, 'Nxc2+']]) {
    const board = new Chess(moves[i].after);
    for (const san of line.split(' ')) assert.equal(board.move(san).san, san);
    const [evade, capture] = explain(i).split('למשל ')[1].split('.')[0].split(' ');
    assert.equal(board.move(evade).san, evade);
    assert.equal(board.move(capture).san, capture);
  }
});

test('a legal rook capture of the checking knight refutes the trap', () => {
  const defended = moves[2].before.replace('RNB1KB1R', 'RNR1KB1R');
  const defense = new Chess(defended);
  for (const san of ['Bb4','Qxb4','Nxc2+','Rxc2']) assert.equal(defense.move(san).san, san);
  assert.doesNotMatch(reviewMoveExplanation(Chess, defended, 'f8b4'), /מלכודת|מזלג/);
});

test('fork recognition works with reversed colours and ranks', () => {
  const reflected = 'rnb1kb1r/pppp1ppp/7n/2qNN3/4P3/8/PPPP1PPP/R1BQKB1R w KQkq - 1 6';
  assert.match(reviewMoveExplanation(Chess, reflected, 'f1b5'), /Qxb5.*Nxc7\+.*Nxb5/);
});

test('illegal engine lines are ignored and mate ends the explanation', () => {
  assert.doesNotMatch(explain(10, { bestUci: 'a1a8', afterBestUci: 'e1e8', classification: 'mistake' }), /המנוע/);
  const board = new Chess();
  for (const move of ['f3', 'e5', 'g4']) board.move(move);
  assert.match(reviewMoveExplanation(Chess, board.fen(), 'd8h4', { afterBestUci: 'g2g3' }), /מט\.$/);
});

test('Hebrew coach keeps move numbers and their SAN in one LTR run', () => {
  const original = globalThis.React;
  try {
    globalThis.React = { createElement: (tag, props, text) => ({ tag, dir: props.dir, text }) };
    const parts = hebrewWithMoves('אחרי 7. Bd3 אפשר 7… Nxc2+ Kd1.');
    assert.deepEqual(parts.filter(p => p.tag === 'bdi' && p.dir === 'ltr').map(p => p.text),
      ['7. Bd3', '7… Nxc2+ Kd1']);
  } finally {
    if (original === undefined) delete globalThis.React;
    else globalThis.React = original;
  }
});

test('large score swings without a verified fork keep their normal grades', async () => {
  // Previously over-penalised in the 24-game regression run.
  const engine = await createEngine(process.cwd());
  const positions = [
    ['r7/p1p3kp/1p1pQ1pN/4p3/1b5q/4P1N1/PP3PPP/R1R3K1 b - - 0 25', 'Kxh6', 'good'],
    ['r7/pp2n3/4k3/1b1pn1p1/6P1/6K1/P5B1/3R4 w - - 0 27', 'Rxd5', 'good'],
    ['5rk1/5pp1/p6R/8/P7/1P4R1/KP2q3/5q2 w - - 0 39', 'Rh1', 'excellent']
  ];
  for (const [fen, san, expected] of positions) {
    const game = new Chess(fen);
    const [row] = await analyzeGameMoves([game.move(san)], {
      Chess, openingLines: new Set(),
      analyzePosition: (fen, afterFen, mover, cachedBefore, alternatives) =>
        engine({ id: san, fen, afterFen, mover: { from: mover.from, to: mover.to }, cachedBefore, alternatives })
    });
    assert.ok(row.cpLoss >= 300, san);
    assert.equal(row.classification, expected, san);
  }
});

test('fork offers require every capture to work, for either colour', () => {
  const board = moves[2].after;
  assert.equal(forkOfferMaterial(Chess, new Chess(board), 'b4'), 3);
  assert.equal(forkOfferMaterial(Chess, new Chess(board.replace('RNB1KB1R', 'RNR1KB1R')), 'b4'), 0);
  const extra = new Chess(board.replace('7N/PPPP1PPP', 'P6N/1PPP1PPP'));
  assert.ok(extra.moves().includes('axb4'));
  assert.equal(forkOfferMaterial(Chess, extra, 'b4'), 0);
  const reflected = new Chess('rnb1kb1r/pppp1ppp/7n/2qNN3/4P3/8/PPPP1PPP/R1BQKB1R w KQkq - 1 6');
  reflected.move('Bb5');
  assert.equal(forkOfferMaterial(Chess, reflected, 'b5'), 3);
});

test('extra credit stops at a slipping edge, excessive loss or missed mate', () => {
  const offer = { verifiedForkOffer:true, sacrificedMaterial:3, moverChanceBefore:82, moverChanceAfter:68, drop:0.14, ordinaryCpLoss:203 };
  assert.equal(grades(offer), 'brilliant');
  for (const change of [{verifiedForkOffer:false},{moverChanceAfter:55},{drop:0.15},{ordinaryCpLoss:null},{ordinaryCpLoss:300},{moverChanceBefore:91},{legalMoveCount:1},{isBookMove:true}]) {
    assert.notEqual(grades({...offer,...change}), 'brilliant');
  }
});

test('Qxc2 offers the queen for mate and e6 blocks the bishop', async () => {
  const fen = 'r2qkbnr/ppp1pppp/8/4Nb2/2BP4/2N5/PPn2PPP/R1BQK2R w KQkq - 0 8';
  const engine = await createEngine(process.cwd());
  const [row] = await analyzeGameMoves([new Chess(fen).move('Qxc2')], {
    Chess, openingLines: new Set(),
    analyzePosition: (fen, afterFen, mover, cachedBefore, alternatives) =>
      engine({ id: 8, fen, afterFen, mover: { from: mover.from, to: mover.to }, cachedBefore, alternatives })
  });
  assert.equal(row.classification, 'brilliant');
  assert.equal(row.afterBestUci, 'e7e6');
  const text = reviewMoveExplanation(Chess, fen, 'd1c2', row);
  assert.match(text, /Qxc2.*הפרש.*המלכה.*Bxc2.*Bxf7#.*e6.*לחסום.*הרץ.*c4.*f7/);
  assert.doesNotMatch(text, /ללא לכידה/);
  const noKnight = fen.replace('4Nb2','5b2');
  assert.doesNotMatch(reviewMoveExplanation(Chess, noKnight, 'd1c2', row), /Bxf7#|לחסום/);
});
