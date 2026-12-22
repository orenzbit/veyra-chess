// Owner-bound archive service: save, approve, block, activate, roll back, pin games.
// The caller must take ownerId from a server-verified session, never from request input.

import { ArchiveError, type ArchiveErrorCode, type BotArtifact, canonicalJson, deepFreeze, verifyArtifact } from './schema.js';
import type { ArtifactRecord, BotArchiveRepository, GamePin, OwnerState, Transition } from './repository.js';

export interface RuntimeSupport {
  /** modelType -> supported model versions */
  models: Record<string, string[]>;
  /** layer name -> supported layer versions */
  layers: Record<string, string[]>;
  moveSelectionVersions: string[];
  randomnessAlgorithms: string[];
  /** SHA-256 of the referenced bytes as they exist now, or null when unavailable. */
  hashBlob(ref: string): Promise<string | null>;
}

export type ChangeResult =
  | { ok: true; activeVersionId: string; previousVersionId: string | null; changed: boolean; revision: number }
  | { ok: false; code: ArchiveErrorCode; message: string; activeVersionId: string | null };

export interface PublicVersionView {
  versionId: string; createdAt: string; readable: boolean; status: string; active: boolean; first: boolean;
  modelType: string | null; modelVersion: string | null; moveSelectionVersion: string | null;
  trainingGameCount: number | null; trainingPositionCount: number | null; milestoneReason: string | null;
}

const own = <T>(map: Record<string, T>, key: string): T | undefined => (Object.prototype.hasOwnProperty.call(map, key) ? map[key] : undefined);

export class BotVersionArchive {
  constructor(
    private repo: BotArchiveRepository,
    private ownerId: string,
    private runtime: RuntimeSupport,
    private now: () => string = () => new Date().toISOString(),
  ) {
    if (typeof ownerId !== 'string' || !ownerId.trim()) throw new ArchiveError('NOT_FOUND', 'ownerId is required');
  }

  private async storage<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); } catch (error) {
      if (error instanceof ArchiveError) throw error;
      // Driver messages can carry connection details or row data, so they are not forwarded.
      throw new ArchiveError('STORAGE_FAILURE', 'repository operation failed; retry is safe');
    }
  }
  private state(): Promise<OwnerState> { return this.storage(() => this.repo.getState(this.ownerId)); }

  async save(input: BotArtifact): Promise<'inserted' | 'identical'> {
    const artifact = await verifyArtifact(input);
    if (artifact.parentVersionId !== null) await this.get(artifact.parentVersionId).catch((error) => {
      if (error.code === 'NOT_FOUND') throw new ArchiveError('PARENT_MISSING', artifact.parentVersionId!);
      throw error;
    });
    const outcome = await this.storage(() => this.repo.insertArtifact(this.ownerId, {
      versionId: artifact.versionId, createdAt: artifact.createdAt, checksum: artifact.checksum, json: canonicalJson(artifact),
    }));
    if (outcome === 'conflict') throw new ArchiveError('ID_CONFLICT', artifact.versionId);
    return outcome;
  }

  /** Loads and re-verifies. Every call returns a new frozen copy. */
  async get(versionId: string): Promise<BotArtifact> {
    const record = await this.storage(() => this.repo.getArtifact(this.ownerId, versionId));
    if (!record) throw new ArchiveError('NOT_FOUND', versionId);
    return this.open(record, versionId);
  }

  private async open(record: ArtifactRecord, versionId: string): Promise<BotArtifact> {
    let parsed: unknown;
    try { parsed = JSON.parse(record.json); } catch { throw new ArchiveError('CHECKSUM_MISMATCH', versionId); }
    const artifact = await verifyArtifact(parsed);
    if (artifact.versionId !== versionId || artifact.checksum !== record.checksum) throw new ArchiveError('CHECKSUM_MISMATCH', versionId);
    return artifact;
  }

  /** Public-safe, chronological. One damaged row is reported, not allowed to hide the rest of the history. */
  async list(): Promise<PublicVersionView[]> {
    const records = await this.storage(() => this.repo.listArtifacts(this.ownerId));
    const state = await this.state();
    const views: PublicVersionView[] = [];
    for (const record of records) {
      const a = await this.open(record, record.versionId).catch(() => null);
      views.push({
        versionId: record.versionId, createdAt: record.createdAt, readable: a !== null, status: state.statuses[record.versionId],
        active: state.activeVersionId === record.versionId, first: state.firstVersionId === record.versionId,
        modelType: a?.modelType ?? null, modelVersion: a?.modelVersion ?? null, moveSelectionVersion: a?.moveSelectionVersion ?? null,
        trainingGameCount: a?.trainingGameCount ?? null, trainingPositionCount: a?.trainingPositionCount ?? null, milestoneReason: a?.milestoneReason ?? null,
      });
    }
    return deepFreeze(views);
  }

  history() { return this.storage(() => this.repo.listEvents(this.ownerId)); }
  async status() { return deepFreeze(await this.state()); }

  /** Throws unless this runtime can reproduce the version exactly. */
  async assertRunnable(artifact: BotArtifact): Promise<void> {
    const r = this.runtime;
    if (!own(r.models, artifact.modelType)?.includes(artifact.modelVersion)) throw new ArchiveError('INCOMPATIBLE', `model ${artifact.modelType}@${artifact.modelVersion}`);
    for (const layer of artifact.layers) {
      if (!own(r.layers, layer.name)?.includes(layer.version)) throw new ArchiveError('INCOMPATIBLE', `layer ${layer.name}@${layer.version}`);
    }
    if (!r.moveSelectionVersions.includes(artifact.moveSelectionVersion)) throw new ArchiveError('MISSING_DEPENDENCY', `move selection ${artifact.moveSelectionVersion}`);
    if (!r.randomnessAlgorithms.includes(artifact.randomness.algorithm)) throw new ArchiveError('MISSING_DEPENDENCY', `randomness ${artifact.randomness.algorithm}`);
    for (const blob of [artifact.model, artifact.personalParameters]) {
      if (!blob) continue;
      const actual = await this.storage(() => r.hashBlob(blob.ref));
      if (actual === null) throw new ArchiveError('MISSING_DEPENDENCY', blob.ref);
      if (actual !== blob.sha256) throw new ArchiveError('CHECKSUM_MISMATCH', blob.ref);
    }
  }

  private async transition(state: OwnerState, type: Transition['type'], versionId: string): Promise<void> {
    const done = await this.storage(() => this.repo.applyTransition(this.ownerId, state.revision, { type, versionId, at: this.now() }));
    if (!done) throw new ArchiveError('CONFLICT', 'the archive changed; reload and retry');
  }

  async approve(versionId: string): Promise<void> {
    const state = await this.state();
    const artifact = await this.get(versionId);
    const status = state.statuses[versionId];
    if (status === 'approved') return;
    if (status !== 'candidate') throw new ArchiveError('INVALID_TRANSITION', `${status} -> approved`);
    if (artifact.qualityGateEvidenceRef === null) throw new ArchiveError('NOT_APPROVED', 'quality gate evidence is unavailable');
    await this.transition(state, 'approved', versionId);
  }

  async block(versionId: string): Promise<void> {
    const state = await this.state();
    if (!state.statuses[versionId]) throw new ArchiveError('NOT_FOUND', versionId);
    if (state.statuses[versionId] === 'blocked') return;
    if (state.activeVersionId === versionId) throw new ArchiveError('INVALID_TRANSITION', 'activate or roll back to another version before blocking the active one');
    await this.transition(state, 'blocked', versionId);
  }

  private async change(type: 'activated' | 'rolled-back', versionId: string, expectedRevision?: number): Promise<ChangeResult> {
    let active: string | null = null;
    try {
      const state = await this.state();
      active = state.activeVersionId;
      const artifact = await this.get(versionId);
      const status = state.statuses[versionId];
      if (status === 'blocked') throw new ArchiveError('BLOCKED', versionId);
      if (status !== 'approved') throw new ArchiveError('NOT_APPROVED', versionId);
      await this.assertRunnable(artifact);
      // A retry after a lost reply lands here and reports success without a second event.
      if (active === versionId) return { ok: true, activeVersionId: versionId, previousVersionId: active, changed: false, revision: state.revision };
      if (expectedRevision !== undefined && expectedRevision !== state.revision) throw new ArchiveError('CONFLICT', 'stale revision');
      if (type === 'rolled-back') {
        const events = await this.history();
        const wasActive = events.some((e) => e.versionId === versionId && (e.type === 'activated' || e.type === 'rolled-back'));
        if (!wasActive) throw new ArchiveError('NOT_PREVIOUSLY_ACTIVE', versionId);
      }
      await this.transition(state, type, versionId);
      return { ok: true, activeVersionId: versionId, previousVersionId: active, changed: true, revision: state.revision + 1 };
    } catch (error) {
      if (!(error instanceof ArchiveError)) throw error;
      // Report what is active now, which may differ from the first read after a conflict.
      const current = await this.state().then((s) => s.activeVersionId, () => active);
      return { ok: false, code: error.code, message: error.message, activeVersionId: current };
    }
  }

  activate(versionId: string, options: { expectedRevision?: number } = {}) { return this.change('activated', versionId, options.expectedRevision); }
  rollback(versionId: string, options: { expectedRevision?: number } = {}) { return this.change('rolled-back', versionId, options.expectedRevision); }

  /** Pins the active version to a new game. Repeating a gameId returns the original pin. */
  async startGame(gameId: string, seed: number | null = null): Promise<{ pin: GamePin; artifact: BotArtifact }> {
    if (typeof gameId !== 'string' || !gameId.trim()) throw new ArchiveError('INVALID_ARTIFACT', 'gameId is required');
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (await this.storage(() => this.repo.getPin(this.ownerId, gameId))) return this.resumeGame(gameId);
      const state = await this.state();
      if (!state.activeVersionId) throw new ArchiveError('NO_ACTIVE_VERSION', 'no version has been activated');
      const artifact = await this.get(state.activeVersionId);
      await this.assertRunnable(artifact);
      const { seedPolicy } = artifact.randomness;
      if (seedPolicy === 'per-game' && !Number.isSafeInteger(seed)) throw new ArchiveError('INVALID_ARTIFACT', 'this version needs an integer game seed');
      const pin: GamePin = {
        gameId, versionId: artifact.versionId, checksum: artifact.checksum, pinnedAt: this.now(),
        seed: seedPolicy === 'fixed' ? artifact.randomness.seed : seedPolicy === 'per-game' ? seed : null,
      };
      const outcome = await this.storage(() => this.repo.insertPin(this.ownerId, state.revision, pin));
      if (outcome === 'inserted') return { pin: deepFreeze(pin), artifact };
    }
    throw new ArchiveError('CONFLICT', 'the archive kept changing; retry');
  }

  /** Returns exactly the pinned version or throws. It never substitutes another one. */
  async resumeGame(gameId: string): Promise<{ pin: GamePin; artifact: BotArtifact }> {
    const pin = await this.storage(() => this.repo.getPin(this.ownerId, gameId));
    if (!pin) throw new ArchiveError('NOT_FOUND', gameId);
    const artifact = await this.get(pin.versionId);
    if (artifact.checksum !== pin.checksum) throw new ArchiveError('CHECKSUM_MISMATCH', pin.versionId);
    if ((await this.state()).statuses[pin.versionId] === 'blocked') throw new ArchiveError('BLOCKED', pin.versionId);
    await this.assertRunnable(artifact);
    return { pin: deepFreeze(pin), artifact };
  }
}
