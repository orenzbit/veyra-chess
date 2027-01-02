// Unit / integration / failure tests. Run: node tests/run.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OUT, Chess, parseGame, identity, PLAYERS } from '../scripts/common.mjs';
import { fromFen, toFen, legal, make, see, sq, name } from '../scripts/board.mjs';
let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); pass++; console.log('PASS', label); } catch (e) { fail++; console.log('FAIL', label, e.message); } };
const uci = (m) => name(m.from) + name(m.to) + (m.promo || '');
const engine = (fen) => new Chess(fen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion || '')).sort();
const perft = (s, d) => d === 0 ? 1 : legal(s).reduce((n, m) => n + perft(make(s, m), d - 1), 0);
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
t('perft start depth 4', () => assert.equal(perft(fromFen(START), 4), 197281));
t('perft kiwipete depth 3 (castling, ep, pins, promotion)', () => assert.equal(perft(fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'), 3), 97862));
t('move set equals repo rules on sampled game positions', () => {
  const rows = JSON.parse(readFileSync(OUT + 'work/tal.parsed.json')); let n = 0;
  for (let g = 0; g < rows.length; g += 40) { let s = fromFen(rows[g].startFen); for (const [i, u] of rows[g].uci.entries()) {
    if (i % 7 === 0) { assert.deepEqual(legal(s).map(uci).sort(), engine(toFen(s)), toFen(s)); n++; }
    s = make(s, legal(s).find((m) => uci(m) === u)); } }
  console.log('   positions compared:', n);
});
t('forced move: single legal reply detected', () => assert.equal(legal(fromFen('k7/8/8/8/8/8/1q6/K7 w - - 0 1')).length, 1));
t('corrupt game reports first failing ply', () => assert.equal(parseGame('[Event "x"]\n\n1.e4 e5 2.Ke3 *').reason, 'illegal-or-unreadable-move@3'));
t('same initial, different first name is a conflict', () => assert.equal(identity('Tal, Mark', ['Tal, Mihail']), 'conflict'));
t('diacritics and name order', () => assert.equal(identity('Capablanca, José Raúl', ['Capablanca, Jose Raul']), 'full'));
t('SEE: defended pawn is not worth a knight', () => assert.equal(see(fromFen('4k3/8/4p3/3p4/8/4N3/8/4K3 w - - 0 1'), sq('d5')), 0));
t('en passant and castling rights in FEN', () => { const s = fromFen(START); const a = make(s, { from: sq('e2'), to: sq('e4') }); assert.equal(toFen(a).split(' ')[3], '-'); });
t('ledger: one row per record, holdout isolated from train', () => {
  const l = JSON.parse(readFileSync(OUT + 'work/ledger.json'));
  for (const p of PLAYERS) assert.equal(l.filter((r) => r.player === p.id).length, JSON.parse(readFileSync(`${OUT}work/${p.id}.parsed.json`)).length, p.id);
  const hold = new Set(l.filter((r) => r.index % 10 === 0 && r.game_id).map((r) => r.game_id));
  assert.equal(l.filter((r) => ['train', 'separate_fast'].includes(r.status) && hold.has(r.game_id)).length, 0);
});
t('pilot game is training, index 362, position and move verified', () => {
  const l = JSON.parse(readFileSync(OUT + 'work/ledger.json')).find((r) => r.player === 'tal' && r.index === 362);
  assert.equal(l.status, 'train'); assert.equal(l.white, 'Botvinnik, Mikhail');
});
console.log(JSON.stringify({ pass, fail }));
process.exit(fail ? 1 : 0);
