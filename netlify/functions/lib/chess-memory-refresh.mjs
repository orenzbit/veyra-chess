import { createHash } from 'node:crypto';
import { cleanUsername } from './puzzle-sources.mjs';

const enc = encodeURIComponent;
const fields = ['games_seen', 'games_added', 'games_duplicate', 'games_unverified'];
const totals = state => fields.map(field => Number(state[field] || 0));

// This is a checkpoint precondition, never a bearer credential. The caller
// still needs an authenticated owner and that owner's linked profile.
function completedKey(state, provider) {
  if (state?.completed !== true || !state.user_id || !state.username || state.lease_id || state.lease_until) return null;
  return createHash('sha256').update(JSON.stringify([
    'memory-refresh-v1', state.user_id, provider, state.username, state.revision, state.updated_at,
  ])).digest('hex');
}

export function providerCursor(cursor) {
  const { _scan, ...publicCursor } = cursor || {};
  return publicCursor;
}

export function continuedCursor(prior, next) {
  return prior?._scan ? { ...providerCursor(next), _scan: prior._scan } : next;
}

export function refreshFields(state, provider) {
  const key = completedKey(state, provider);
  const scan = state.cursor?._scan;
  const result = key ? { refreshKey: key } : {};
  if (scan) {
    const counts = totals(state).map((total, i) => total - scan.baseline?.[i]);
    if (counts.some(n => !Number.isSafeInteger(n) || n < 0)) throw new Error('invalid_scan_counts');
    const [seen, added, duplicates, unverified] = counts;
    result.scan = { seen, added, duplicates, unverified };
  }
  return result;
}

// Re-scan all source pages because older months can be corrected. The
// caller continues via ordinary bounded imports. Neither a refresh nor
// redelivery of one invokes the provider or deletes an archived game.
export async function startMemoryRefresh({ db, userId, provider, username, refreshKey, now = new Date() }) {
  const name = cleanUsername(username).toLowerCase();
  if (!userId || !name || !['chesscom', 'lichess'].includes(provider)) throw new Error('refresh_conflict');
  if (typeof refreshKey !== 'string' || !/^[0-9a-f]{64}$/.test(refreshKey)) throw new Error('bad_refresh_key');
  const path = provider === 'chesscom'
    ? 'user_chess_memory_imports?'
    : 'user_chess_memory_provider_imports?provider=eq.lichess&';
  const scoped = path + 'user_id=eq.' + enc(userId) + '&username=eq.' + enc(name);
  const read = async () => (await db(scoped + '&select=*&limit=1'))?.[0];
  const state = await read();
  if (state?.cursor?._scan?.key === refreshKey) return state;
  if (completedKey(state, provider) !== refreshKey) throw new Error('refresh_conflict');
  const rows = await db(scoped + '&completed=eq.true&lease_id=is.null&lease_until=is.null&revision=eq.' + enc(state.revision), {
    method: 'PATCH', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      cursor: { _scan: { key: refreshKey, baseline: totals(state) } },
      completed: false, revision: Number(state.revision) + 1, updated_at: now.toISOString(), last_error: null,
    }),
  });
  // A competing request can have applied the same operation. Confirm the
  // exact marker, even if that worker has already advanced a page.
  const confirmed = rows?.[0] || await read();
  if (confirmed?.cursor?._scan?.key !== refreshKey) throw new Error('refresh_conflict');
  return confirmed;
}
