// Storage contract. Every method is atomic and owner-scoped; a database adapter must keep both properties.
// There is deliberately no update or delete method.

export type VersionStatus = 'candidate' | 'approved' | 'blocked';
export type EventType = 'saved' | 'approved' | 'blocked' | 'activated' | 'rolled-back';

export interface ArtifactRecord { versionId: string; createdAt: string; checksum: string; json: string }
export interface OwnerState {
  revision: number;
  firstVersionId: string | null;
  activeVersionId: string | null;
  statuses: Record<string, VersionStatus>;
}
export interface AuditEvent { seq: number; type: EventType; versionId: string; fromVersionId: string | null; at: string }
export interface Transition {
  type: Exclude<EventType, 'saved'>;
  versionId: string;
  at: string;
}
export interface GamePin { gameId: string; versionId: string; checksum: string; seed: number | null; pinnedAt: string }

export interface BotArchiveRepository {
  /** Insert-if-absent. A first insert also records status "candidate" and a "saved" event. */
  insertArtifact(ownerId: string, record: ArtifactRecord): Promise<'inserted' | 'identical' | 'conflict'>;
  getArtifact(ownerId: string, versionId: string): Promise<ArtifactRecord | null>;
  /** Ordered by (createdAt, versionId). */
  listArtifacts(ownerId: string): Promise<ArtifactRecord[]>;
  getState(ownerId: string): Promise<OwnerState>;
  /** Compare-and-swap on revision; state change and audit event commit together. */
  applyTransition(ownerId: string, expectedRevision: number, transition: Transition): Promise<boolean>;
  listEvents(ownerId: string): Promise<AuditEvent[]>;
  getPin(ownerId: string, gameId: string): Promise<GamePin | null>;
  /** Insert-if-absent, only while the owner revision is unchanged. */
  insertPin(ownerId: string, expectedRevision: number, pin: GamePin): Promise<'inserted' | 'exists' | 'stale'>;
}

export const compareRecords = (a: ArtifactRecord, b: ArtifactRecord) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.versionId < b.versionId ? -1 : a.versionId > b.versionId ? 1 : 0;

interface Partition {
  artifacts: Map<string, ArtifactRecord>;
  state: OwnerState;
  events: AuditEvent[];
  pins: Map<string, GamePin>;
}

/** Deterministic adapter for tests. Atomic only within one JavaScript process; not durable. */
export class InMemoryBotArchiveRepository implements BotArchiveRepository {
  private owners = new Map<string, Partition>();

  private partition(ownerId: string): Partition {
    let p = this.owners.get(ownerId);
    if (!p) {
      p = { artifacts: new Map(), state: { revision: 0, firstVersionId: null, activeVersionId: null, statuses: Object.create(null) }, events: [], pins: new Map() };
      this.owners.set(ownerId, p);
    }
    return p;
  }

  async insertArtifact(ownerId: string, record: ArtifactRecord) {
    const p = this.partition(ownerId);
    const existing = p.artifacts.get(record.versionId);
    if (existing) return existing.json === record.json ? 'identical' as const : 'conflict' as const;
    p.artifacts.set(record.versionId, { ...record });
    p.state.statuses[record.versionId] = 'candidate';
    p.state.firstVersionId ??= record.versionId;
    p.state.revision += 1;
    p.events.push({ seq: p.events.length + 1, type: 'saved', versionId: record.versionId, fromVersionId: null, at: record.createdAt });
    return 'inserted' as const;
  }
  async getArtifact(ownerId: string, versionId: string) {
    const r = this.partition(ownerId).artifacts.get(versionId);
    return r ? { ...r } : null;
  }
  async listArtifacts(ownerId: string) {
    return Array.from(this.partition(ownerId).artifacts.values(), (r) => ({ ...r })).sort(compareRecords);
  }
  async getState(ownerId: string) {
    const s = this.partition(ownerId).state;
    return { ...s, statuses: Object.assign(Object.create(null), s.statuses) };
  }
  async applyTransition(ownerId: string, expectedRevision: number, t: Transition) {
    const p = this.partition(ownerId);
    if (p.state.revision !== expectedRevision || !p.artifacts.has(t.versionId)) return false;
    const moves = t.type === 'activated' || t.type === 'rolled-back';
    const event = { seq: p.events.length + 1, type: t.type, versionId: t.versionId, fromVersionId: moves ? p.state.activeVersionId : null, at: t.at };
    if (moves) p.state.activeVersionId = t.versionId;
    else p.state.statuses[t.versionId] = t.type as VersionStatus;
    p.state.revision += 1;
    p.events.push(event);
    return true;
  }
  async listEvents(ownerId: string) {
    return this.partition(ownerId).events.map((e) => ({ ...e }));
  }
  async getPin(ownerId: string, gameId: string) {
    const pin = this.partition(ownerId).pins.get(gameId);
    return pin ? { ...pin } : null;
  }
  async insertPin(ownerId: string, expectedRevision: number, pin: GamePin) {
    const p = this.partition(ownerId);
    if (p.pins.has(pin.gameId)) return 'exists' as const;
    if (p.state.revision !== expectedRevision) return 'stale' as const;
    p.pins.set(pin.gameId, { ...pin });
    return 'inserted' as const;
  }
}
