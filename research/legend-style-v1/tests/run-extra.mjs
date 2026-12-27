// Added tests: real no-data path, duplicates, phase transition, wrong explanation, lesson + blind package integrity.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OUT, sha, identity } from '../scripts/common.mjs';
import { fromFen, toFen, make } from '../scripts/board.mjs';
import { parseUci } from '../scripts/tactics.mjs';
import { check, verifyAll, replay } from '../scripts/verify-lesson.mjs';
let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); pass++; console.log('PASS', label); } catch (e) { fail++; console.log('FAIL', label, e.message); } };
const J = (f) => JSON.parse(readFileSync(OUT + f));
const claims = J('evidence/claims.json'), policy = J('bot-policy.spec.json'), courses = J('lessons/courses.json'), ledger = J('work/ledger.json');
t('no data: below threshold is never SUPPORTED/WEAK', () => {
  const thin = claims.filter((c) => c.opportunities < 300 || c.games < 100);
  console.log('   thin claims:', thin.length);
  assert.ok(thin.every((c) => c.status === 'INSUFFICIENT'));
});
t('no data: player without candidate is labelled, not styled', () => {
  for (const [p, c] of Object.entries(courses)) if (!policy.players[p].preferences.some((r) => r.role === 'candidate')) assert.ok(!c.note_he.startsWith('קורס סגנון'), p);
  assert.equal(Object.keys(courses).length, 12);
});
t('policy has 12 named players and only known candidates', () => {
  assert.ok('tal' in policy.players && 'anand' in policy.players);
  assert.deepEqual(Object.values(policy.players).flatMap((p) => p.preferences).filter((r) => r.role === 'candidate').map((r) => r.player + ':' + r.feature).sort(), ['karpov:offer', 'nakamura:king_center', 'tal:offer']);
});
t('duplicate under different names: initial and full form match, other initial does not', () => {
  assert.notEqual(identity('Tal, M', ['Tal, Mihail']), 'none'); assert.equal(identity('Tal, V', ['Tal, Mihail']), 'none');
  const byId = new Map(); for (const r of ledger) if (r.game_id && r.status === 'train') byId.set(r.attribution_id, (byId.get(r.attribution_id) || 0) + 1);
  assert.ok([...byId.values()].every((n) => n === 1), 'an attribution id appears twice in train');
});
t('phase transition: capture that crosses the threshold', () => {
  const np = (s) => s.b.reduce((n, p) => n + (p && !'pk'.includes(p.t) ? { n: 3, b: 3, r: 5, q: 9 }[p.t] : 0), 0);
  const a = fromFen('r2qk3/8/8/8/8/8/8/R2QK2R w - - 0 1'), b = make(a, parseUci(a, 'd1d8'));
  assert.ok(np(a) > 26 && np(b) <= 26);
});
t('position reconstruction: every lesson FEN replays to the same FEN', () => {
  for (const d of J('lessons/tal.json').decisions) assert.equal(toFen(fromFen(d.fen)), d.fen);
});
t('lesson: all stored assertions still hold', () => assert.ok(verifyAll(J('lessons/tal.json').verification.assertions).every((a) => a.ok)));
t('wrong chess explanation is rejected', () => {
  const fen = '2r3k1/pp4bp/3p2p1/3Ppb1n/1qr5/2N1B1PP/PP2QPBK/R1R5 b - - 1 21';
  assert.equal(check({ type: 'attacks', fen, from: 'g7', target: 'c3' }), false); // diagonal is still blocked
  assert.equal(check({ type: 'search', fen, move: 'h5f4', plies: 3, value: 3 }), false); // false "wins a piece"
  assert.throws(() => replay(fen, ['g7c3']));
});
t('test separation: transfer items are training games and answers are not in the lesson', () => {
  const test = J('lessons/tal.test.json'), ans = J('lessons/tal.answers.json'), lesson = readFileSync(OUT + 'lessons/tal.json', 'utf8') + readFileSync(OUT + 'lessons/tal.md', 'utf8');
  for (const i of test.items) { assert.equal(ledger.find((r) => r.player === 'tal' && r.index === i.source.record_index).status, 'train'); assert.ok(!lesson.includes(i.fen)); }
  assert.equal(ans.items.length, test.items.length);
});
t('blind package: hashes match, holdout only, no answers beside positions', () => {
  const m = J('blind-review/manifest.json'), pos = readFileSync(OUT + 'blind-review/positions.jsonl', 'utf8'), ans = readFileSync(OUT + 'blind-review/vault/answers.jsonl', 'utf8');
  assert.equal(sha(pos), m.positions_sha256); assert.equal(sha(ans), m.answers_sha256);
  const hold = new Set(ledger.filter((r) => r.status === 'holdout').map((r) => r.game_id));
  for (const l of ans.trim().split('\n')) assert.ok(hold.has(JSON.parse(l).game_id));
  assert.ok(pos.trim().split('\n').every((l) => Object.keys(JSON.parse(l)).join() === 'id,player,fen'));
});
console.log(JSON.stringify({ pass, fail }));
process.exit(fail ? 1 : 0);
