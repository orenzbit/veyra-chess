// Immutable personal-bot artifact: types, strict validation, canonical serialization.
// Pure TypeScript, no dependencies. `null` always means "explicitly unavailable".

export const ARTIFACT_SCHEMA_VERSION = 1;

export type Scalar = number | boolean | string | null;
export interface BlobRef { ref: string; sha256: string }
export interface LayerSpec { name: string; version: string; parameters: Record<string, Scalar> }

export interface BotArtifactBody {
  artifactSchemaVersion: number;
  versionId: string;
  createdAt: string;
  parentVersionId: string | null;
  modelType: string;
  modelVersion: string;
  model: BlobRef;
  personalParameters: BlobRef | null;
  layers: LayerSpec[];
  moveSelectionVersion: string;
  gameConfig: Record<string, Scalar>;
  randomness: { algorithm: string; seedPolicy: 'per-game' | 'fixed' | 'unseeded'; seed: number | null };
  trainingSnapshotRef: string | null;
  trainingGameCount: number | null;
  trainingPositionCount: number | null;
  evaluationMetrics: Record<string, number> | null;
  qualityGateEvidenceRef: string | null;
  milestoneReason: string | null;
}
export interface BotArtifact extends BotArtifactBody { checksum: string }

export type ArchiveErrorCode =
  | 'INVALID_ARTIFACT' | 'UNSUPPORTED_SCHEMA' | 'CHECKSUM_MISMATCH' | 'ID_CONFLICT' | 'NOT_FOUND'
  | 'PARENT_MISSING' | 'INVALID_TRANSITION' | 'NOT_APPROVED' | 'BLOCKED' | 'INCOMPATIBLE'
  | 'MISSING_DEPENDENCY' | 'CONFLICT' | 'NOT_PREVIOUSLY_ACTIVE' | 'NO_ACTIVE_VERSION' | 'STORAGE_FAILURE';

export class ArchiveError extends Error {
  code: ArchiveErrorCode;
  constructor(code: ArchiveErrorCode, message: string) {
    super(`${code}: ${message}`);
    this.name = 'ArchiveError';
    this.code = code;
  }
}

const bad = (message: string): never => { throw new ArchiveError('INVALID_ARTIFACT', message); };

/** Deterministic JSON: sorted keys; rejects anything JSON would silently drop or rewrite. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : bad('non-finite number');
  if (Array.isArray(value)) return `[${Array.from(value, canonicalJson).join(',')}]`;
  if (isPlain(value)) {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return bad(`unsupported value of type ${typeof value}`);
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function isPlain(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

// Tokens only: no whitespace, so PGN movetext and prose cannot be smuggled in; no "@", so no emails.
const TOKEN = /^[A-Za-z0-9][A-Za-z0-9._:/+-]{0,127}$/;
const HEX = /^[0-9a-f]{64}$/;

function exactKeys(value: unknown, keys: string[], where: string): Record<string, any> {
  if (!isPlain(value)) return bad(`${where} must be an object`);
  for (const key of keys) if (!(key in value) || value[key] === undefined) bad(`${where}.${key} is missing`);
  for (const key of Object.keys(value)) if (!keys.includes(key)) bad(`${where}.${key} is not allowed`);
  return value;
}
const token = (v: unknown, where: string) => (typeof v === 'string' && TOKEN.test(v) ? v : bad(`${where} is not a valid token`));
const optionalToken = (v: unknown, where: string) => { if (v !== null) token(v, where); };
const count = (v: unknown, where: string) => { if (v !== null && !(Number.isSafeInteger(v) && (v as number) >= 0)) bad(`${where} must be a non-negative integer or null`); };
function scalars(v: unknown, where: string) {
  if (!isPlain(v)) bad(`${where} must be an object`);
  for (const [k, x] of Object.entries(v as object)) {
    token(k, `${where} key`);
    if (x === null || typeof x === 'boolean') continue;
    if (typeof x === 'number') { if (!Number.isFinite(x)) bad(`${where}.${k} is not finite`); } else token(x, `${where}.${k}`);
  }
}
function blob(v: unknown, where: string) {
  const b = exactKeys(v, ['ref', 'sha256'], where);
  token(b.ref, `${where}.ref`);
  if (typeof b.sha256 !== 'string' || !HEX.test(b.sha256)) bad(`${where}.sha256 must be 64 hex characters`);
}

const BODY_KEYS = ['artifactSchemaVersion', 'versionId', 'createdAt', 'parentVersionId', 'modelType', 'modelVersion', 'model',
  'personalParameters', 'layers', 'moveSelectionVersion', 'gameConfig', 'randomness', 'trainingSnapshotRef',
  'trainingGameCount', 'trainingPositionCount', 'evaluationMetrics', 'qualityGateEvidenceRef', 'milestoneReason'];

export function validateBody(input: unknown): asserts input is BotArtifactBody {
  if (!isPlain(input)) bad('artifact must be an object');
  const schema = (input as any).artifactSchemaVersion;
  if (Number.isSafeInteger(schema) && schema > ARTIFACT_SCHEMA_VERSION) {
    throw new ArchiveError('UNSUPPORTED_SCHEMA', `schema ${schema} is newer than ${ARTIFACT_SCHEMA_VERSION}`);
  }
  const a = exactKeys(input, BODY_KEYS, 'artifact');
  if (a.artifactSchemaVersion !== ARTIFACT_SCHEMA_VERSION) bad('unknown artifact schema version');
  token(a.versionId, 'versionId');
  if (typeof a.createdAt !== 'string' || Number.isNaN(Date.parse(a.createdAt)) || new Date(a.createdAt).toISOString() !== a.createdAt) bad('createdAt must be a UTC ISO timestamp');
  optionalToken(a.parentVersionId, 'parentVersionId');
  if (a.parentVersionId === a.versionId) bad('a version cannot be its own parent');
  token(a.modelType, 'modelType');
  token(a.modelVersion, 'modelVersion');
  blob(a.model, 'model');
  if (a.personalParameters !== null) blob(a.personalParameters, 'personalParameters');
  if (!Array.isArray(a.layers)) bad('layers must be an array');
  const names = new Set<string>();
  for (const layer of a.layers) {
    const l = exactKeys(layer, ['name', 'version', 'parameters'], 'layer');
    token(l.name, 'layer.name'); token(l.version, 'layer.version'); scalars(l.parameters, 'layer.parameters');
    if (names.has(l.name)) bad(`duplicate layer ${l.name}`);
    names.add(l.name);
  }
  token(a.moveSelectionVersion, 'moveSelectionVersion');
  scalars(a.gameConfig, 'gameConfig');
  const r = exactKeys(a.randomness, ['algorithm', 'seedPolicy', 'seed'], 'randomness');
  token(r.algorithm, 'randomness.algorithm');
  if (!['per-game', 'fixed', 'unseeded'].includes(r.seedPolicy)) bad('unknown seedPolicy');
  if (r.seedPolicy === 'fixed' ? !Number.isSafeInteger(r.seed) : r.seed !== null) bad('seed must be set only for the fixed policy');
  optionalToken(a.trainingSnapshotRef, 'trainingSnapshotRef');
  count(a.trainingGameCount, 'trainingGameCount');
  count(a.trainingPositionCount, 'trainingPositionCount');
  if (a.evaluationMetrics !== null) {
    scalars(a.evaluationMetrics, 'evaluationMetrics');
    for (const v of Object.values(a.evaluationMetrics)) if (typeof v !== 'number') bad('evaluation metrics must be numbers');
  }
  optionalToken(a.qualityGateEvidenceRef, 'qualityGateEvidenceRef');
  optionalToken(a.milestoneReason, 'milestoneReason');
}

export async function sealArtifact(body: BotArtifactBody): Promise<BotArtifact> {
  validateBody(body);
  const json = canonicalJson(body);
  return deepFreeze({ ...JSON.parse(json), checksum: await sha256Hex(json) });
}

/** Validates schema and checksum and returns a detached, frozen copy. */
export async function verifyArtifact(input: unknown): Promise<BotArtifact> {
  if (!isPlain(input)) bad('artifact must be an object');
  const { checksum, ...body } = input as Record<string, unknown>;
  validateBody(body);
  const json = canonicalJson(body);
  if (checksum !== await sha256Hex(json)) throw new ArchiveError('CHECKSUM_MISMATCH', (body as BotArtifactBody).versionId);
  return deepFreeze({ ...JSON.parse(json), checksum: checksum as string });
}
