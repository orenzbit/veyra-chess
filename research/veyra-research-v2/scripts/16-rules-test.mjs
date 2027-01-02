// Tries to break the adaptive rules: synthetic evidence (test fixtures only) and the exact false-alarm rate under repeated checking.
import { readFileSync, writeFileSync } from 'node:fs';
const OUT = new URL('../', import.meta.url).pathname;
const { rules } = JSON.parse(readFileSync(OUT + 'learning/adaptive-rules.json', 'utf8'));
// The product's own wilson(), lifted from src/learning-history.ts so both use one definition.
const src = readFileSync(OUT + '../../src/learning-history.ts', 'utf8');
const body = src.slice(src.indexOf('export function wilson'), src.indexOf('// Distinct puzzles only')).replace('export ', '').replace(/:number/g, '');
const wilson = new Function('const validInt=(x)=>Number.isSafeInteger(x)&&x>=0;' + body + 'return wilson;')();
const fires = (rule, ev) => {
  const n = Object.values(rule.minimum_samples)[0];
  if (ev.n === undefined || ev.n < n) return false;
  const t = rule.trigger;
  if (t.metric.endsWith('wilson_low_pct')) return wilson(ev.errors, ev.n)[0] >= t.value;
  return t.op === '>=' ? ev.value >= t.value : ev.value === t.value;
};
const r = (id) => rules.find((x) => x.rule_id === id);
const cases = [
  ['one mistake in one game is not a weakness', 'R01', { errors: 1, n: 1 }, false],
  ['7 of 7 is still below the minimum sample', 'R01', { errors: 7, n: 7 }, false],
  ['3 of 8 does not fire', 'R01', { errors: 3, n: 8 }, false],
  ['5 of 8 fires', 'R01', { errors: 5, n: 8 }, true],
  ['missing data is not zero', 'R01', {}, false],
  ['zero errors never fires', 'R02', { errors: 0, n: 40 }, false],
  ['sacrifice rule needs 12 items', 'R05', { errors: 9, n: 11 }, false],
  ['pacing up needs 20 attempts', 'R10', { value: 1, n: 19 }, false],
  ['pacing up fires at 20', 'R10', { value: 1, n: 20 }, true],
  ['single game mistake goes to the queue only', 'R12', { value: 1, n: 1 }, true],
];
const results = cases.map(([name, id, ev, want]) => ({ name, rule: id, expected: want, got: fires(r(id), ev), ok: fires(r(id), ev) === want }));
// Exact probability that a game rule fires at least once while being re-checked after every opportunity game.
function falseAlarm(p, minN, maxN, threshold) {
  let alive = [1], fired = 0;
  for (let n = 1; n <= maxN; n++) {
    const next = new Array(n + 1).fill(0);
    alive.forEach((q, k) => { next[k] += q * (1 - p); next[k + 1] += q * p; });
    if (n >= minN) for (let k = 0; k <= n; k++) if (next[k] && wilson(k, n)[0] >= threshold) { fired += next[k]; next[k] = 0; }
    alive = next;
  }
  return Math.round(fired * 1000) / 10;
}
const alarms = [0.1, 0.2, 0.3].map((p) => ({ true_error_rate: p, checked_once_at_8_pct: falseAlarm(p, 8, 8, 30), rechecked_8_to_30_pct: falseAlarm(p, 8, 30, 30), rechecked_8_to_100_pct: falseAlarm(p, 8, 100, 30) }));
writeFileSync(OUT + 'validation/learning-rules-test.json', JSON.stringify({ scenarios: results, false_alarm_game_rules: alarms }, null, 1));
console.log(results.filter((x) => x.ok).length + '/' + results.length, 'scenarios'); console.table(alarms);
