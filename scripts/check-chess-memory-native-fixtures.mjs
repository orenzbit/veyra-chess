// Run one controlled fixture against a fresh, isolated, pre-seeded Auth
// owner. The local PostgREST service is real. Both chess providers are fixtures.
import { checkChessComRetry } from './lib/chess-memory-chesscom-retry.mjs';
import { checkLichessRetry } from './lib/chess-memory-lichess-retry.mjs';
import { checkLocalIdentity } from './lib/chess-memory-local-identity.mjs';
import { checkMemoryRefresh } from './lib/chess-memory-refresh-proof.mjs';
import { checkPhaseReads } from './lib/chess-memory-phase-proof.mjs';

const fixtures = new Map([
  ['chesscom', checkChessComRetry], ['lichess', checkLichessRetry],
  ['identity', checkLocalIdentity], ['refresh', checkMemoryRefresh], ['phase', checkPhaseReads],
]);
const memoryTables = ['games', 'aliases', 'imports', 'provider_imports', 'ingest_state', 'plies', 'decisions']
  .map(name => 'user_chess_memory_' + name);
const readOnly = ['user_app_state', 'user_games'];
const keys = new Set(['rpc/repair_user_chess_memory_validation', 'rpc/get_user_chess_memory_alias_flags']);
class FixtureError extends Error {}
function guard(ok, reason) { if (!ok) throw new FixtureError(reason); }

async function main() {
  const { VALIDATE_DISPOSABLE_MEMORY: optIn, VALIDATE_OWNER_ID: owner,
    VALIDATE_POSTGREST_ROOT: root, VALIDATE_SERVICE_JWT: jwt } = process.env;
  const mode = process.argv[2];
  guard(fixtures.has(mode) && process.argv.length === 3, 'unknown_fixture');
  guard(optIn === 'empty-local-test-owner' && /^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(root) &&
    /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(owner) && jwt, 'disposable_loopback_owner_required');
  const tables = [...memoryTables, 'user_chess_dna_games', ...readOnly];
  const db = async (path, options = {}) => {
    const method = options.method || 'GET';
    const [table, query] = path.split('?');
    const body = options.body === undefined ? null : JSON.parse(options.body);
    if (method === 'POST' && keys.has(path)) {
      guard(body?.p_user_id === owner, 'rpc_owner_mismatch');
    } else {
      guard(tables.includes(table) && ['GET', 'POST', 'PATCH'].includes(method), 'invalid_operation');
      if (method !== 'GET') {
        guard(!readOnly.includes(table) && (table !== 'user_chess_dna_games' ||
          (mode === 'identity' && method === 'POST')), 'invalid_write');
      }
      if (method === 'POST') {
        const rows = [body].flat();
        guard(rows.length && rows.every(row => row?.user_id === owner), 'insert_owner_mismatch');
      } else {
        const users = new URLSearchParams(query).getAll('user_id');
        guard(users.length === 1 && users[0] === 'eq.' + owner && !body?.user_id, 'query_owner_mismatch');
      }
    }
    const response = await fetch(root + '/' + path, { method, body: options.body, redirect: 'error',
      headers: { ...options.headers, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15000) });
    guard(response.ok, 'database_operation_failed');
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  };
  for (const table of tables) {
    const rows = await db(table + '?select=user_id&user_id=eq.' + owner + '&limit=1');
    guard(Array.isArray(rows) && !rows.length, 'empty_owner_required');
  }
  await fixtures.get(mode)(db, owner);
  console.log(JSON.stringify({ mode, passed: true, postgrest: 'loopback', providers: 'synthetic' }));
}

main().catch(error => {
  // Never include request URLs, raw response bodies or assertion operands.
  console.error('Native memory check stopped', error instanceof FixtureError ? error.message : 'fixture_failed');
  process.exitCode = 1;
});
