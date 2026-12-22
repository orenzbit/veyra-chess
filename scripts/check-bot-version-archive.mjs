// Scenarios 01-40. The same suite runs on the in-memory adapter and on PostgreSQL (PGlite, single connection).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { ARTIFACT_SCHEMA_VERSION, canonicalJson, sealArtifact, sha256Hex, verifyArtifact } from '../dist/src/bot-archive/schema.js';
import { InMemoryBotArchiveRepository } from '../dist/src/bot-archive/repository.js';
import { BotVersionArchive } from '../dist/src/bot-archive/archive.js';
import { DEFAULT_MILESTONE_THRESHOLDS, evaluateMilestone } from '../dist/src/bot-archive/milestones.js';
import { pgBotArchiveRepository } from './lib/bot-archive-pg-adapter.mjs';

const MODEL = await sha256Hex('model-bytes');
const PARAMS = await sha256Hex('param-bytes');
const stamp = (i) => new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString();
const body = (id, i = 0, extra = {}) => ({
  artifactSchemaVersion: ARTIFACT_SCHEMA_VERSION, versionId: id, createdAt: stamp(i), parentVersionId: null,
  modelType: 'position-book', modelVersion: '1', model: { ref: 'blob:model', sha256: MODEL },
  personalParameters: { ref: 'blob:params', sha256: PARAMS }, layers: [{ name: 'style', version: '1', parameters: { weight: 0.5 } }],
  moveSelectionVersion: 'adaptive-v1', gameConfig: { halfLifeDays: 45 },
  randomness: { algorithm: 'mulberry32', seedPolicy: 'per-game', seed: null }, trainingSnapshotRef: 'snapshot:1',
  trainingGameCount: 120, trainingPositionCount: 3000, evaluationMetrics: null, qualityGateEvidenceRef: 'gate:1', milestoneReason: null, ...extra,
});
const art = (id, i, extra) => sealArtifact(body(id, i, extra));
const blobs = { 'blob:model': MODEL, 'blob:params': PARAMS };
const runtime = (overrides = {}) => ({
  models: { 'position-book': ['1'] }, layers: { style: ['1'] }, moveSelectionVersions: ['adaptive-v1'],
  randomnessAlgorithms: ['mulberry32'], hashBlob: async (ref) => blobs[ref] ?? null, ...overrides,
});
const rejects = (promise, code) => assert.rejects(promise, (e) => (assert.equal(e.code, code), true));

// PostgreSQL setup: the proposal file applied to a fresh embedded server.
const pg = new PGlite();
await pg.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key);');
await pg.exec(readFileSync(new URL('../supabase/proposals/bot-version-archive.sql', import.meta.url), 'utf8'));
const query = async (sql, params) => (await pg.query(sql, params)).rows;

const adapters = [
  ['memory', async () => ({ repo: new InMemoryBotArchiveRepository(), newOwner: async () => randomUUID() })],
  ['postgres', async () => ({ repo: pgBotArchiveRepository(query), newOwner: async () => { const id = randomUUID(); await query('insert into auth.users values ($1)', [id]); return id; } })],
];

for (const [name, make] of adapters) {
  const setup = async (rt = runtime()) => {
    const { repo, newOwner } = await make();
    const owner = await newOwner();
    let tick = 1000;
    const clock = () => stamp(tick++);
    return { repo, owner, newOwner, clock, archive: new BotVersionArchive(repo, owner, rt, clock) };
  };
  /** v1 active, v2 approved but inactive. */
  const two = async (rt) => {
    const s = await setup(rt);
    await s.archive.save(await art('v1', 1)); await s.archive.approve('v1'); await s.archive.activate('v1');
    await s.archive.save(await art('v2', 2, { parentVersionId: 'v1' })); await s.archive.approve('v2');
    return s;
  };
  const t = (label, fn) => test(`[${name}] ${label}`, fn);

  t('01-03 first version, candidate, first preserved', async () => {
    const { archive } = await setup();
    assert.equal(await archive.save(await art('v1', 1)), 'inserted');
    await archive.save(await art('v2', 2, { parentVersionId: 'v1' }));
    const list = await archive.list();
    assert.deepEqual(list.map((v) => [v.versionId, v.first, v.status]), [['v1', true, 'candidate'], ['v2', false, 'candidate']]);
  });

  t('04-05 conflicting id rejected, identical write idempotent', async () => {
    const { archive } = await setup();
    const v1 = await art('v1', 1);
    await archive.save(v1);
    assert.equal(await archive.save(v1), 'identical');
    await rejects(archive.save(await art('v1', 1, { trainingGameCount: 5 })), 'ID_CONFLICT');
    assert.equal((await archive.get('v1')).trainingGameCount, 120);
    assert.equal((await archive.history()).length, 1);
  });

  t('06-09 corrupted, invalid, future and incomplete artifacts', async () => {
    const { archive } = await setup();
    const v1 = await art('v1', 1);
    await rejects(archive.save({ ...v1, trainingGameCount: 9 }), 'CHECKSUM_MISMATCH');
    await rejects(archive.save({ ...v1, pgn: '1. e4 e5' }), 'INVALID_ARTIFACT');
    await rejects(sealArtifact(body('v1', 1, { artifactSchemaVersion: 2 })), 'UNSUPPORTED_SCHEMA');
    await rejects(sealArtifact(body('v1', 1, { artifactSchemaVersion: 0 })), 'INVALID_ARTIFACT');
    const missing = body('v1', 1); delete missing.moveSelectionVersion;
    await rejects(sealArtifact(missing), 'INVALID_ARTIFACT');
    await rejects(archive.save(await art('v2', 2, { parentVersionId: 'ghost' })), 'PARENT_MISSING');
    assert.equal((await archive.list()).length, 0);
  });

  t('10-13 activation and lifecycle rules', async () => {
    const { archive } = await setup();
    await archive.save(await art('v1', 1));
    assert.equal((await archive.activate('v1')).code, 'NOT_APPROVED');
    await archive.approve('v1');
    assert.equal((await archive.activate('v1')).ok, true);
    await rejects(archive.block('v1'), 'INVALID_TRANSITION');
    await archive.save(await art('v2', 2)); await archive.block('v2');
    assert.equal((await archive.activate('v2')).code, 'BLOCKED');
    await rejects(archive.approve('v2'), 'INVALID_TRANSITION');
    await archive.save(await art('v3', 3, { qualityGateEvidenceRef: null }));
    await rejects(archive.approve('v3'), 'NOT_APPROVED');
    assert.equal((await archive.status()).activeVersionId, 'v1');
  });

  t('14-15 rollback keeps the newer version', async () => {
    const { archive } = await two();
    assert.equal((await archive.rollback('v2')).code, 'NOT_PREVIOUSLY_ACTIVE');
    await archive.activate('v2');
    const result = await archive.rollback('v1');
    assert.deepEqual([result.ok, result.activeVersionId, result.previousVersionId], [true, 'v1', 'v2']);
    assert.equal((await archive.get('v2')).versionId, 'v2');
    assert.equal((await archive.history()).at(-1).type, 'rolled-back');
    assert.equal((await archive.rollback('v1')).changed, false);
  });

  t('16-19 other accounts cannot read, write, activate or roll back', async () => {
    const { repo, newOwner, archive, clock } = await two();
    const other = new BotVersionArchive(repo, await newOwner(), runtime(), clock);
    await rejects(other.get('v1'), 'NOT_FOUND');
    assert.equal((await other.list()).length, 0);
    await other.save(await art('v1', 1, { trainingGameCount: 1 }));
    assert.equal((await archive.get('v1')).trainingGameCount, 120);
    assert.equal((await other.activate('v2')).code, 'NOT_FOUND');
    assert.equal((await other.rollback('v2')).code, 'NOT_FOUND');
    await rejects(other.resumeGame('g1'), 'NOT_FOUND');
    assert.equal((await archive.status()).activeVersionId, 'v1');
  });

  t('20 and 36 simultaneous activation and rollback: exactly one wins (5 rounds)', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { archive } = await two();
      await archive.save(await art('v3', 3)); await archive.approve('v3');
      let revision = (await archive.status()).revision;
      let results = await Promise.all([archive.activate('v2', { expectedRevision: revision }), archive.activate('v3', { expectedRevision: revision })]);
      assert.deepEqual(results.map((r) => r.ok).sort(), [false, true]);
      const winner = results.find((r) => r.ok).activeVersionId;
      assert.equal(results.find((r) => !r.ok).code, 'CONFLICT');
      assert.equal((await archive.status()).activeVersionId, winner);
      await archive.activate(winner === 'v2' ? 'v3' : 'v2');
      revision = (await archive.status()).revision;
      results = await Promise.all([archive.rollback('v1', { expectedRevision: revision }), archive.rollback(winner, { expectedRevision: revision })]);
      assert.deepEqual(results.map((r) => r.ok).sort(), [false, true]);
    }
  });

  t('21-24 interrupted and failed writes, retry, previous version kept', async () => {
    const s = await two();
    let mode = 'before';
    const flaky = new Proxy(s.repo, { get: (target, key) => async (...args) => {
      const write = ['insertArtifact', 'applyTransition', 'insertPin'].includes(key);
      if (write && mode === 'before') throw new Error('disk secret=abc');
      const out = await target[key](...args);
      if (write && mode === 'after') throw new Error('reply lost');
      return out;
    } });
    const archive = new BotVersionArchive(flaky, s.owner, runtime(), s.clock);
    const v3 = await art('v3', 3);
    await assert.rejects(archive.save(v3), (e) => e.code === 'STORAGE_FAILURE' && !e.message.includes('secret'));
    const failed = await archive.activate('v2');
    assert.deepEqual([failed.ok, failed.code, failed.activeVersionId], [false, 'STORAGE_FAILURE', 'v1']);
    mode = 'after';
    await rejects(archive.save(v3), 'STORAGE_FAILURE');
    assert.equal((await archive.activate('v2')).code, 'STORAGE_FAILURE');
    mode = 'none';
    assert.equal(await archive.save(v3), 'identical');
    assert.equal((await archive.activate('v2')).changed, false);
    assert.equal((await archive.history()).filter((e) => e.type === 'activated' && e.versionId === 'v2').length, 1);
  });

  t('25-27 game stays pinned while new games use the new version', async () => {
    const { archive } = await two();
    const first = await archive.startGame('g1', 7);
    await archive.activate('v2');
    const resumed = await archive.resumeGame('g1');
    assert.equal(resumed.artifact.versionId, 'v1');
    assert.deepEqual(resumed.pin, first.pin);
    assert.equal((await archive.startGame('g1', 99)).pin.versionId, 'v1');
    assert.equal((await archive.startGame('g2', 8)).artifact.versionId, 'v2');
    await archive.block('v1');
    await rejects(archive.resumeGame('g1'), 'BLOCKED');
    await rejects(archive.startGame('g3'), 'INVALID_ARTIFACT');
  });

  t('activation racing a new game never leaves a torn pin (5 rounds)', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { archive } = await two();
      const [game] = await Promise.all([archive.startGame('g', 1), archive.activate('v2')]);
      assert.equal(game.artifact.checksum, game.pin.checksum);
      assert.equal(game.artifact.versionId, game.pin.versionId);
    }
  });

  t('30 missing or changed runtime dependencies fail explicitly', async () => {
    const s = await two();
    await s.archive.startGame('g1', 1);
    for (const [override, code] of [
      [{ moveSelectionVersions: [] }, 'MISSING_DEPENDENCY'], [{ models: {} }, 'INCOMPATIBLE'], [{ layers: {} }, 'INCOMPATIBLE'],
      [{ randomnessAlgorithms: [] }, 'MISSING_DEPENDENCY'], [{ hashBlob: async () => null }, 'MISSING_DEPENDENCY'],
      [{ hashBlob: async () => 'f'.repeat(64) }, 'CHECKSUM_MISMATCH'],
    ]) {
      const other = new BotVersionArchive(s.repo, s.owner, runtime(override), s.clock);
      await rejects(other.resumeGame('g1'), code);
      assert.equal((await other.rollback('v2')).code, code);
    }
    assert.equal((await s.archive.status()).activeVersionId, 'v1');
  });

  t('31 returned objects cannot change the archive', async () => {
    const { archive } = await two();
    const v1 = await archive.get('v1');
    assert.throws(() => { v1.layers[0].parameters.weight = 9; }, TypeError);
    const status = await archive.status();
    assert.throws(() => { status.statuses.v1 = 'blocked'; }, TypeError);
    assert.equal((await archive.get('v1')).layers[0].parameters.weight, 0.5);
  });

  t('35, 37 and 40: 500 versions, stable order, consistent audit', async () => {
    const { archive } = await setup();
    const order = Array.from({ length: 500 }, (_, i) => (i * 137) % 500);
    for (const i of order) await archive.save(await art(`v${String(i).padStart(3, '0')}`, Math.floor(i / 2)));
    const ids = (await archive.list()).map((v) => v.versionId);
    assert.equal(ids.length, 500);
    assert.deepEqual(ids, [...ids].sort());
    const events = await archive.history();
    assert.deepEqual(events.map((e) => e.seq), events.map((_, i) => i + 1));
    assert.equal((await archive.status()).revision, 500);
    assert.equal((await archive.status()).firstVersionId, 'v000');
  });

  t('39 public view carries no private fields', async () => {
    const { archive, owner } = await two();
    const text = JSON.stringify(await archive.list());
    for (const secret of [owner, 'blob:', 'snapshot:', 'gate:', MODEL, 'halfLifeDays']) assert.ok(!text.includes(secret), secret);
  });
}

test('damaged stored artifact: rejected on load and rollback, history still listed', async () => {
  const repo = new InMemoryBotArchiveRepository();
  const archive = new BotVersionArchive(repo, 'owner', runtime());
  await archive.save(await art('v1', 1)); await archive.approve('v1'); await archive.activate('v1');
  await archive.save(await art('v2', 2)); await archive.approve('v2'); await archive.activate('v2');
  const stored = repo.owners.get('owner').artifacts.get('v1');
  stored.json = stored.json.replace('120', '121');
  await rejects(archive.get('v1'), 'CHECKSUM_MISMATCH');
  assert.equal((await archive.rollback('v1')).code, 'CHECKSUM_MISMATCH');
  assert.equal((await archive.status()).activeVersionId, 'v2');
  assert.deepEqual((await archive.list()).map((v) => v.readable), [false, true]);
});

test('08 a stored future schema is refused and left byte-identical', async () => {
  const repo = new InMemoryBotArchiveRepository();
  const archive = new BotVersionArchive(repo, 'owner', runtime());
  const future = canonicalJson({ ...body('v9', 9, { artifactSchemaVersion: 2 }), checksum: 'a'.repeat(64) });
  await repo.insertArtifact('owner', { versionId: 'v9', createdAt: stamp(9), checksum: 'a'.repeat(64), json: future });
  await rejects(archive.get('v9'), 'UNSUPPORTED_SCHEMA');
  assert.equal((await archive.activate('v9')).code, 'UNSUPPORTED_SCHEMA');
  assert.equal((await repo.getArtifact('owner', 'v9')).json, future);
});

test('[postgres] a pin for a non-active version or wrong checksum is refused', async () => {
  const id = randomUUID(); await query('insert into auth.users values ($1)', [id]);
  const repo = pgBotArchiveRepository(query);
  const archive = new BotVersionArchive(repo, id, runtime());
  await archive.save(await art('v1', 1)); await archive.approve('v1'); await archive.activate('v1');
  await archive.save(await art('v2', 2));
  const { revision } = await archive.status();
  const pin = { gameId: 'g', versionId: 'v2', checksum: (await archive.get('v2')).checksum, seed: 1, pinnedAt: stamp(3) };
  assert.equal(await repo.insertPin(id, revision, pin), 'stale');
  assert.equal(await repo.insertPin(id, revision, { ...pin, versionId: 'v1' }), 'stale');
});

test('28-29 deterministic serialization and reload', async () => {
  const v = await art('v1', 1);
  const shuffled = Object.fromEntries(Object.entries(body('v1', 1)).reverse());
  assert.equal((await sealArtifact(shuffled)).checksum, v.checksum);
  assert.deepEqual(await verifyArtifact(JSON.parse(canonicalJson(v))), v);
});

test('38 non-finite and malformed numbers', async () => {
  for (const extra of [{ trainingGameCount: -1 }, { trainingGameCount: 1.5 }, { gameConfig: { a: NaN } },
    { gameConfig: { a: Infinity } }, { evaluationMetrics: { acpl: '10' } }]) {
    await rejects(art('v1', 1, extra), 'INVALID_ARTIFACT');
  }
  assert.throws(() => canonicalJson([undefined]));
  assert.throws(() => canonicalJson(new Array(1)));
});

const sample = (errors, extra = {}) => ({ metricId: 'blunder-rate', evaluationDatasetRef: 'holdout:1', engineVersion: 'sf-16', timeClass: 'rapid', evidenceRef: 'ev:1', errors, trials: 2000, games: 100, ...extra });
const score = (points, games = 400) => ({ opponentPoolRef: 'pool:1', points, games });
const improve = (b, c, performance = { baseline: score(200), candidate: score(220) }) => ({ hasEarlierVersion: true, improvement: { baseline: b, candidate: c, performance } });

test('32-34 milestone decisions', () => {
  assert.equal(evaluateMilestone({ hasEarlierVersion: false }).decision, 'MILESTONE');
  assert.equal(evaluateMilestone({ hasEarlierVersion: true, preserveRequested: true }).decision, 'MILESTONE');
  assert.equal(evaluateMilestone(improve(sample(200), sample(100))).decision, 'MILESTONE');
  assert.equal(evaluateMilestone(improve(sample(200), sample(180))).decision, 'NOT_MILESTONE');
  const insufficient = [
    { hasEarlierVersion: true }, improve(sample(4, { trials: 40, games: 2 }), sample(1, { trials: 40, games: 2 })),
    improve(sample(200), sample(100, { evaluationDatasetRef: 'holdout:2' })), improve(sample(200), sample(100, { engineVersion: 'sf-17' })),
    improve(sample(200), sample(NaN)), improve(sample(200), sample(3000)), improve(sample(200), sample(100), null),
    improve(sample(35), sample(19)), improve(sample(200), sample(100), { baseline: score(30, 60), candidate: score(29, 60) }),
  ];
  for (const input of insufficient) assert.equal(evaluateMilestone(input).decision, 'INSUFFICIENT_EVIDENCE', JSON.stringify(input));
  assert.equal(evaluateMilestone(improve(sample(200), sample(100), { baseline: score(300), candidate: score(100) })).decision, 'NOT_MILESTONE');
  assert.equal(evaluateMilestone(improve(sample(200), sample(100))).thresholdsVersion, DEFAULT_MILESTONE_THRESHOLDS.version);
  assert.throws(() => evaluateMilestone({ hasEarlierVersion: false }, { ...DEFAULT_MILESTONE_THRESHOLDS, z: NaN }));
});

test('[postgres] artifacts immutable, browser roles and direct server writes denied', async () => {
  const id = randomUUID(); await query('insert into auth.users values ($1)', [id]);
  const archive = new BotVersionArchive(pgBotArchiveRepository(query), id, runtime());
  await archive.save(await art('v1', 1));
  await assert.rejects(query("update public.bot_versions set artifact_json='x' where user_id=$1", [id]), /immutable/);
  for (const role of ['anon', 'authenticated']) {
    await pg.exec(`set role ${role}`);
    await assert.rejects(query('select * from public.bot_versions'), /permission denied/);
    await assert.rejects(query("select public.bot_archive_transition($1,1,'approved','v1','x')", [id]), /permission denied/);
    await pg.exec('reset role');
  }
  await pg.exec('set role service_role');
  await assert.rejects(query('delete from public.bot_versions'), /permission denied/);
  await assert.rejects(query("update public.bot_archive_state set active_version_id='v1'"), /permission denied/);
  await pg.exec('reset role');
  await query('delete from auth.users where id=$1', [id]);
  assert.equal((await query('select count(*)::int as n from public.bot_versions where user_id=$1', [id]))[0].n, 0);
});
