import { createHash } from 'node:crypto';
function bad() {
  throw Object.assign(new Error('Invalid arena input'), {
    code: 'INVALID_INPUT',
  });
}
function canonical(v, seen = new Set()) {
  if (v === null || typeof v === 'boolean' || typeof v === 'string')
    return JSON.stringify(v);
  if (typeof v === 'number' && Number.isFinite(v)) return JSON.stringify(v);
  if (typeof v !== 'object' || seen.has(v)) bad();
  seen.add(v);
  const arr = Array.isArray(v),
    proto = Object.getPrototypeOf(v);
  if (
    arr
      ? proto !== Array.prototype
      : proto !== Object.prototype && proto !== null
  )
    bad();
  const keys = Reflect.ownKeys(v);
  if (
    keys.some(
      (k) =>
        typeof k !== 'string' ||
        ['__proto__', 'prototype', 'constructor'].includes(k),
    )
  )
    bad();
  const read = (k) => {
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!d || !d.enumerable || !Object.hasOwn(d, 'value')) bad();
    return canonical(d.value, seen);
  };
  let out;
  if (arr) {
    if (keys.length !== v.length + 1) bad();
    const a = [];
    for (let i = 0; i < v.length; i++) a.push(read(String(i)));
    out = '[' + a.join(',') + ']';
  } else
    out =
      '{' +
      keys
        .sort()
        .map((k) => JSON.stringify(k) + ':' + read(k))
        .join(',') +
      '}';
  seen.delete(v);
  return out;
}
export function digest(value) {
  return createHash('sha256').update(canonical(value), 'utf8').digest('hex');
}
const shape = (v, keys) => {
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(v, k))
  )
    bad();
};
const int = (v, a, b) => {
  if (!Number.isSafeInteger(v) || v < a || v > b) bad();
};
const match = (v, r) => {
  if (typeof v !== 'string' || !r.test(v)) bad();
};
const id = (v) => match(v, /^[a-zA-Z0-9_-]{1,64}(?![\s\S])/);
const sha = (v) => match(v, /^[0-9a-f]{64}(?![\s\S])/);
const freeze = (v) => {
  if (v && typeof v === 'object') {
    for (const x of Object.values(v)) freeze(x);
    Object.freeze(v);
  }
  return v;
};
function fen(v) {
  match(v, /^[\x20-\x7e]{1,160}(?![\s\S])/);
  const f = v.split(' ');
  if (f.length !== 6) bad();
  const ranks = f[0].split('/');
  if (ranks.length !== 8) bad();
  let k = 0,
    K = 0;
  for (const rank of ranks) {
    if (!/^[prnbqkPRNBQK1-8]+$/.test(rank) || /[1-8][1-8]/.test(rank)) bad();
    let n = 0;
    for (const c of rank) {
      n += /[1-8]/.test(c) ? Number(c) : 1;
      if (c === 'k') k++;
      if (c === 'K') K++;
    }
    if (n !== 8) bad();
  }
  if (
    k !== 1 ||
    K !== 1 ||
    !['w', 'b'].includes(f[1]) ||
    !(/^(?:-|K?Q?k?q?)$/.test(f[2]) && f[2]) ||
    !/^(?:-|[a-h][36])$/.test(f[3])
  )
    bad();
  for (let i = 4; i < 6; i++) {
    if (!/^(0|[1-9][0-9]*)$/.test(f[i])) bad();
    int(Number(f[i]), i === 4 ? 0 : 1, Number.MAX_SAFE_INTEGER);
  }
  return f.slice(0, 4).join(' ');
}
export function makePlan(config) {
  const c = JSON.parse(canonical(config));
  shape(c, [
    'runId',
    'seed',
    'speed',
    'initialMs',
    'incrementMs',
    'maxPlies',
    'maxAttempts',
    'engineHash',
    'rulesHash',
    'active',
    'candidate',
    'control',
    'openings',
    'policy',
  ]);
  id(c.runId);
  id(c.seed);
  if (!['rapid', 'blitz', 'bullet'].includes(c.speed)) bad();
  int(c.initialMs, 1, 86400000);
  int(c.incrementMs, 0, 60000);
  int(c.maxPlies, 1, 1000);
  int(c.maxAttempts, 1, 5);
  sha(c.engineHash);
  sha(c.rulesHash);
  const ids = new Set(),
    hashes = new Set();
  for (const x of [c.active, c.candidate, c.control]) {
    shape(x, ['id', 'hash']);
    id(x.id);
    sha(x.hash);
    if (ids.has(x.id) || hashes.has(x.hash)) bad();
    ids.add(x.id);
    hashes.add(x.hash);
  }
  if (!Array.isArray(c.openings) || c.openings.length !== 16) bad();
  const oi = new Set(),
    pos = new Set();
  for (const o of c.openings) {
    shape(o, ['id', 'fen']);
    id(o.id);
    const p = fen(o.fen);
    if (oi.has(o.id) || pos.has(p)) bad();
    oi.add(o.id);
    pos.add(p);
  }
  shape(c.policy, [
    'directMargin',
    'controlMargin',
    'alpha',
    'bootstrapSamples',
  ]);
  for (const [k, a, b] of [
    ['directMargin', 0, 0.2],
    ['controlMargin', 0, 0.2],
    ['alpha', 0.01, 0.1],
  ])
    if (typeof c.policy[k] !== 'number' || c.policy[k] < a || c.policy[k] > b)
      bad();
  int(c.policy.bootstrapSamples, 4096, 20000);
  const planId = digest({ version: 1, config: c }),
    games = [];
  for (let block = 0; block < 16; block++) {
    const o = c.openings[block],
      seed = digest([c.seed, c.speed, block, o.id]);
    for (const [kind, a, b] of [
      ['duel', c.candidate.id, c.active.id],
      ['candidateControl', c.candidate.id, c.control.id],
      ['activeControl', c.active.id, c.control.id],
    ])
      for (let leg = 0; leg < 2; leg++) {
        const index = games.length;
        games.push({
          planId,
          gameId: planId + '-' + String(index).padStart(3, '0'),
          index,
          block,
          kind,
          leg,
          openingId: o.id,
          fen: o.fen,
          white: leg ? b : a,
          black: leg ? a : b,
          seed,
        });
      }
  }
  return freeze({ version: 1, planId, config: c, games });
}
export function assertPlan(plan) {
  const s = canonical(plan);
  if (!plan || canonical(makePlan(plan.config)) !== s) bad();
  return true;
}
export function gamesFor(plan, stage) {
  assertPlan(plan);
  if (![12, 48, 96].includes(stage)) bad();
  return freeze(JSON.parse(canonical(plan.games.slice(0, stage))));
}
export function randomWord(seedHex, counter) {
  sha(seedHex);
  int(counter, 0, Number.MAX_SAFE_INTEGER);
  return parseInt(digest([seedHex, counter]).slice(0, 8), 16);
}
