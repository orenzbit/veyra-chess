import { assertPlan, digest, randomWord } from './plan.mjs';
const bad = () => {
  throw Object.assign(new Error('Invalid arena game'), {
    code: 'INVALID_GAME',
  });
};
const shape = (v, k) => {
  digest(v);
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).length !== k.length ||
    k.some((x) => !Object.hasOwn(v, x))
  )
    bad();
};
const nat = (v) => {
  if (!Number.isSafeInteger(v) || v < 0) bad();
  return v;
};
const uci = (v) => {
  if (
    typeof v !== 'string' ||
    !/^[a-h][1-8][a-h][1-8][qrbn]?(?![\s\S])/.test(v)
  )
    bad();
  return v;
};
const cp = (v) => {
  if (
    v !== null &&
    (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100000)
  )
    bad();
  return v;
};
function game(plan, id, verified = false) {
  if (!verified) assertPlan(plan);
  const g = plan.games.find((x) => x.gameId === id);
  if (!g) bad();
  return g;
}
export function startRecord(plan, gameId) {
  game(plan, gameId);
  return { planId: plan.planId, gameId, plies: [], flagMs: null };
}
const side = (b) => {
  const s = b.turn();
  if (s !== 'w' && s !== 'b') bad();
  return s;
};
const winner = (s) => (s === 'w' ? '0-1' : '1-0');
function terminal(b, n, c) {
  const mate = b.isCheckmate(),
    draw = b.isDraw();
  if (typeof mate !== 'boolean' || typeof draw !== 'boolean' || (mate && draw))
    bad();
  if (mate) return ['complete', winner(side(b)), 'mate'];
  if (draw) return ['complete', '1/2-1/2', 'draw'];
  if (n >= c.maxPlies) return ['capped', null, 'plyLimit'];
  return ['open', null, 'playing'];
}
function legal(b) {
  const a = b.moves({ verbose: true });
  if (!Array.isArray(a)) bad();
  const list = a.map((m) => uci(m.from + m.to + (m.promotion ?? ''))).sort();
  if (new Set(list).size !== list.length || !list.length) bad();
  return list;
}
function move(b, u) {
  const m = { from: u.slice(0, 2), to: u.slice(2, 4) };
  if (u.length === 5) m.promotion = u[4];
  const s = side(b);
  if (!b.move(m) || side(b) === s) bad();
}
function replay(plan, r, d, verified = false) {
  shape(r, ['planId', 'gameId', 'plies', 'flagMs']);
  const g = game(plan, r.gameId, verified),
    c = plan.config;
  if (
    r.planId !== plan.planId ||
    !Array.isArray(r.plies) ||
    r.plies.length > c.maxPlies ||
    d.rulesHash !== c.rulesHash ||
    d.engineHash !== c.engineHash
  )
    bad();
  const b = d.createBoard(g.fen);
  if (
    b.fen() !== g.fen ||
    side(b) !== g.fen.split(' ')[1] ||
    b.isCheckmate() ||
    b.isDraw()
  )
    bad();
  const clocks = { w: c.initialMs, b: c.initialMs };
  let t = terminal(b, 0, c);
  for (let i = 0; i < r.plies.length; i++) {
    const p = r.plies[i];
    shape(p, ['uci', 'spentMs', 'cpLoss']);
    if (t[0] !== 'open') bad();
    const s = side(b);
    if (!legal(b).includes(uci(p.uci)) || nat(p.spentMs) >= clocks[s]) bad();
    cp(p.cpLoss);
    move(b, p.uci);
    clocks[s] = nat(clocks[s] - p.spentMs + c.incrementMs);
    t = terminal(b, i + 1, c);
  }
  if (r.flagMs !== null) {
    const s = side(b);
    if (t[0] !== 'open' || nat(r.flagMs) < clocks[s]) bad();
    clocks[s] = 0;
    let result = null;
    try {
      result = d.flagResult?.({ fen: b.fen(), side: s }) ?? null;
    } catch {}
    if (result !== null && result !== winner(s) && result !== '1/2-1/2') bad();
    t =
      result === null
        ? ['unresolvedFlag', null, 'unresolvedFlag']
        : ['complete', result, 'clock'];
  }
  return {
    b,
    g,
    view: {
      status: t[0],
      result: t[1],
      reason: t[2],
      fen: b.fen(),
      side: side(b),
      clocks,
      plyCount: r.plies.length,
    },
  };
}
export function inspect(plan, record, deps) {
  try {
    return replay(plan, record, deps).view;
  } catch (e) {
    bad();
  }
}
// Internal batch API: validate the immutable plan once, replay every record independently.
export function inspectMany(plan, records, deps) {
  assertPlan(plan);
  digest(records);
  if (!Array.isArray(records) || records.length > 96) bad();
  try {
    return records.map((r) => replay(plan, r, deps, true).view);
  } catch (e) {
    bad();
  }
}
async function choose(d, args, signal) {
  const interrupted = Symbol();
  if (signal?.aborted) return { interrupted: true };
  let listener;
  const abort = new Promise((resolve) => {
    listener = () => resolve(interrupted);
    signal?.addEventListener('abort', listener, { once: true });
  });
  try {
    const work = Promise.resolve().then(() =>
      signal?.aborted ? interrupted : d.choose(args),
    );
    const value = await Promise.race([work, abort]);
    return value === interrupted ? { interrupted: true } : { value };
  } catch {
    return { interrupted: true };
  } finally {
    signal?.removeEventListener('abort', listener);
  }
}
function validateOptions(options) {
  if (!options || Object.getPrototypeOf(options) !== Object.prototype) bad();
  const keys = Reflect.ownKeys(options);
  if (
    !keys.includes('maxSteps') ||
    keys.some((k) => !['maxSteps', 'signal'].includes(k))
  )
    bad();
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(options, k);
    if (!d.enumerable || !Object.hasOwn(d, 'value')) bad();
  }
  if (options.signal !== undefined && !(options.signal instanceof AbortSignal))
    bad();
}
export async function advance(plan, record, deps, options) {
  try {
    return await advanceInternal(plan, record, deps, options);
  } catch (e) {
    bad();
  }
}
async function advanceInternal(plan, record, deps, options) {
  validateOptions(options);
  const { maxSteps, signal } = options;
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 1 || maxSteps > 64) bad();
  let { b, g, view } = replay(plan, record, deps);
  let r = structuredClone(record);
  const c = plan.config;
  let interrupted = false;
  for (let i = 0; i < maxSteps && view.status === 'open'; i++) {
    if (signal?.aborted) {
      interrupted = true;
      break;
    }
    const s = view.side,
      ls = legal(b),
      artifact = [c.active, c.candidate, c.control].find(
        (a) => a.id === (s === 'w' ? g.white : g.black),
      );
    const chosen = await choose(
      deps,
      {
        artifact: { ...artifact },
        fen: view.fen,
        side: s,
        legalUci: [...ls],
        word: randomWord(g.seed, r.plies.length),
        ply: r.plies.length,
        clocks: { ...view.clocks },
        speed: c.speed,
        incrementMs: c.incrementMs,
        signal,
      },
      signal,
    );
    if (signal?.aborted || chosen.interrupted) {
      interrupted = true;
      break;
    }
    const a = chosen.value;
    digest(a);
    if (a?.kind === 'interrupted') {
      shape(a, ['kind']);
      interrupted = true;
      break;
    }
    shape(a, ['kind', 'uci', 'spentMs']);
    if (a.kind !== 'move' || !ls.includes(uci(a.uci))) bad();
    nat(a.spentMs);
    if (a.spentMs >= view.clocks[s]) {
      r.flagMs = a.spentMs;
      view = replay(plan, r, deps, true).view;
      break;
    } else {
      let loss = null;
      try {
        loss = cp(
          deps.measure?.({ fen: view.fen, uci: a.uci, side: s }) ?? null,
        );
      } catch {}
      r.plies.push({ uci: a.uci, spentMs: a.spentMs, cpLoss: loss });
      move(b, a.uci);
      view.clocks[s] = nat(view.clocks[s] - a.spentMs + c.incrementMs);
      const [status, result, reason] = terminal(b, r.plies.length, c);
      view = {
        status,
        result,
        reason,
        fen: b.fen(),
        side: side(b),
        clocks: view.clocks,
        plyCount: r.plies.length,
      };
    }
  }
  return { record: r, view, interrupted };
}
