import assert from 'node:assert/strict';
import { fetchLichessMemoryPage } from '../netlify/functions/lib/chess-memory-lichess.mjs';
import { canonicalizeGame } from '../netlify/functions/lib/chess-memory-import.mjs';
import { createFakeSupabase } from './lib/fake-supabase.mjs';
import { checkLichessRetry } from './lib/chess-memory-lichess-retry.mjs';

const baseTime = Date.UTC(2026, 9, 5, 12, 0, 0, 123);
const makeRow = (id, createdAt, username = 'fixtureuser') => {
  const pgn = [
    '[Event "Pager fixture"]', `[Site "https://lichess.org/${id}"]`,
    '[UTCDate "2026.10.05"]', '[UTCTime "12:00:00"]',
    `[White "${username}"]`, '[Black "Opponent"]', '[Result "1-0"]',
    '[Variant "Standard"]', '[TimeControl "300+0"]', '', '1. e4 e5 2. Nf3 Nc6 1-0',
  ].join('\n');
  return { id, createdAt, lastMoveAt: createdAt + 8000, speed: 'blitz', variant: 'standard',
    players: { white: { user: { name: username.toUpperCase(), id: username } }, black: { user: { id: 'opponent' } } },
    pgn: pgn + '\n' };
};
function fixture(rows, inclusiveUntil) {
  const requests = [];
  const fetchImpl = async (input) => {
    const url = new URL(input);
    requests.push(url);
    const until = Number(url.searchParams.get('until')) || Infinity;
    const max = Number(url.searchParams.get('max'));
    const selected = rows.filter(row => inclusiveUntil ? row.createdAt <= until : row.createdAt < until).slice(0, max);
    return new Response(selected.map(row => JSON.stringify(row)).join('\n') + (selected.length ? '\n' : ''), { status: 200 });
  };
  return { fetchImpl, requests };
}

const tied = [
  makeRow('aA000001', baseTime + 1), makeRow('Zz000002', baseTime), makeRow('bB000003', baseTime),
  makeRow('Yy000004', baseTime), makeRow('cC000005', baseTime - 1), makeRow('Xx000006', baseTime - 2),
  makeRow('dD000007', baseTime - 3),
];
for (const override of [{ pgn: tied[0].pgn.replace('1. e4 e5', '1. d4 d5') },
  { createdAt: baseTime }, { variant: 'chess960' }]) {
  const duplicate = fixture([tied[0], { ...tied[0], ...override }], true);
  await assert.rejects(fetchLichessMemoryPage({ username: 'fixtureuser', cursor: {}, limit: 1, fetchImpl: duplicate.fetchImpl }),
    { code: 'provider_identity_conflict' });
}
for (const inclusiveUntil of [false, true]) {
  const provider = fixture(tied, inclusiveUntil);
  let cursor = {};
  const received = [];
  for (let pageNumber = 0; pageNumber < 10; pageNumber++) {
    const page = await fetchLichessMemoryPage({ username: 'fixtureuser', cursor, limit: 2, fetchImpl: provider.fetchImpl });
    received.push(...page.games.map(game => game.id));
    if (page.exhausted) break;
    cursor = page.cursor;
  }
  assert.equal(received.length, tied.length, `all records must survive ${inclusiveUntil ? 'inclusive' : 'exclusive'} until ties`);
  assert.equal(new Set(received).size, tied.length, 'ID tuple cursor has no duplicate records');
}

const long = [
  ...Array.from({ length: 99 }, (_, index) => makeRow(`Lead${String(index).padStart(4, '0')}`, baseTime + 100 - index)),
  makeRow('Tie00001', baseTime), makeRow('Tie00002', baseTime), makeRow('Tie00003', baseTime),
  makeRow('Tail0001', baseTime - 1),
];
const longProvider = fixture(long, false);
let longCursor = {};
const allLong = [];
for (let pageNumber = 0; pageNumber < 5; pageNumber++) {
  const page = await fetchLichessMemoryPage({ username: 'fixtureuser', cursor: longCursor, fetchImpl: longProvider.fetchImpl });
  allLong.push(...page.games.map(game => game.id));
  if (page.exhausted) break;
  longCursor = page.cursor;
}
assert.equal(allLong.length, long.length, 'same-millisecond games at the 100-item boundary resume fully');
assert.equal(new Set(allLong).size, long.length);

const oversized = [
  ...Array.from({ length: 100 }, (_, index) => makeRow(`New${String(index).padStart(5, '0')}`, baseTime + 1000 - index)),
  ...Array.from({ length: 1001 }, (_, index) => makeRow(`Old${String(index).padStart(5, '0')}`, baseTime - 1000)),
];
const saturated = fixture(oversized, false);
const first = await fetchLichessMemoryPage({ username: 'fixtureuser', cursor: {}, limit: 100, fetchImpl: saturated.fetchImpl });
assert.equal(first.games.length, 100);
await assert.rejects(fetchLichessMemoryPage({ username: 'fixtureuser', cursor: first.cursor, limit: 100, fetchImpl: saturated.fetchImpl }),
  error => error.code === 'timestamp_tie_overflow');

const rawSource = 'https://lichess.org/AbCd1234';
const canonical = canonicalizeGame({ provider: 'lichess', sourceGameId: rawSource, url: rawSource, pgn: tied[0].pgn,
  userColor: 'w', createdAt: tied[0].createdAt, sourceSpeed: 'ultrabullet', providerTimeClass: 'bullet', clocks: [12345, 12001] });
assert.equal(canonical.identityKey, 'lichess:' + (await import('node:crypto')).default.createHash('sha256').update(rawSource).digest('hex'));
assert.equal(canonical.gameJson.playerColor, 'white');
assert.equal(canonical.gameJson.playedAt, null, 'createdAt is retained separately and not relabeled as finish time');
assert.equal(canonical.gameJson.sourceCreatedAt, new Date(tied[0].createdAt).toISOString());
assert.equal(canonical.gameJson.sourceSpeed, 'ultrabullet');
assert.deepEqual(canonical.gameJson.sourceClocksCentiseconds, [12345, 12001]);
assert.equal(canonical.gameJson.trainingEligible, true);

let slowCalls = 0;
const slowRows = [makeRow('aA000001', baseTime + 1), makeRow('Zz000002', baseTime), makeRow('bB000003', baseTime)];
const ndjson = rows => rows.map(row => JSON.stringify(row) + '\n').join('');
await assert.rejects(fetchLichessMemoryPage({ username: 'fixtureuser', limit: 2, maxBytes: Buffer.byteLength(ndjson(slowRows)) + 1,
  fetchImpl: async () => new Response(ndjson(slowRows)) }), { code: 'provider_response_too_large' });
for (const nextRows of [
  [slowRows[0], { ...slowRows[1], speed: 'bullet' }, slowRows[2]],
  [slowRows[0], slowRows[2]],
]) {
  let calls = 0;
  await assert.rejects(fetchLichessMemoryPage({ username: 'fixtureuser', limit: 2, fetchImpl: async () =>
    new Response(ndjson(++calls === 1 ? slowRows : nextRows)) }), { code: 'provider_identity_conflict' });
  assert.equal(calls, 2);
}
const empty = await fetchLichessMemoryPage({ username: 'fixtureuser', fetchImpl: async () => new Response('') });
assert.equal(empty.exhausted, true);
assert.deepEqual(empty.games, []);
for (const [headers, code] of [
  [{ 'content-range': 'bytes 0-9/20' }, 'provider_invalid_ndjson'],
  [{ 'content-length': '4096' }, 'provider_response_too_large'],
]) {
  await assert.rejects(fetchLichessMemoryPage({ username: 'fixtureuser', maxBytes: 2048,
    fetchImpl: async () => new Response(ndjson([slowRows[0]]), { headers }) }), { code });
}
await assert.rejects(fetchLichessMemoryPage({ username: 'fixtureuser', maxBytes: 64,
  fetchImpl: async () => new Response(ndjson([slowRows[0]])) }), { code: 'provider_response_too_large' });
await assert.rejects(fetchLichessMemoryPage({ username: 'fixtureuser', limit: 2, timeoutMs: 35, fetchImpl: async (_input, options) => {
  slowCalls++;
  if (slowCalls === 1) return new Response(slowRows.map(row => JSON.stringify(row)).join('\n') + '\n');
  return new Promise((resolve, reject) => {
    const keepAlive = setTimeout(() => reject(new Error('deadline was not enforced')), 100);
    options.signal.addEventListener('abort', () => { clearTimeout(keepAlive); reject(options.signal.reason); }, { once: true });
  });
} }), error => error.code === 'provider_timeout');
assert.equal(slowCalls, 2, 'adaptive tie lookahead shares one bounded provider deadline');
await checkLichessRetry(createFakeSupabase(), 'fixture-owner');
console.log('PASS: Lichess pager tuple ties, inclusive/exclusive boundaries, 100-row tie boundary, saturated cohort, source provenance, and shared adaptive-request deadline.');
