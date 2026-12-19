import { randomUUID } from 'node:crypto';
import { ingestSavedGameRecord } from './chess-memory-local.mjs';

const enc = encodeURIComponent;
const MAX_BATCH = 5;
const LEASE_MS = 2 * 60 * 1000;
const MAX_BACKOFF_MS = 24 * 60 * 60 * 1000;

async function outboxRow(db, userId, sourceGameId) {
  const rows = await db(`user_chess_memory_saved_outbox?select=*&user_id=eq.${enc(userId)}&source_game_id=eq.${enc(sourceGameId)}&limit=1`);
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function claimOutbox(db, row, now) {
  if (!row || !['pending', 'processing'].includes(row.status)) return null;
  if (Date.parse(String(row.available_at || '')) > now.getTime()) return null;
  if (Date.parse(String(row.lease_until || '')) > now.getTime()) return null;
  const leaseId = randomUUID();
  const updated = {
    status: 'processing', lease_id: leaseId,
    lease_until: new Date(now.getTime() + LEASE_MS).toISOString(),
    attempts: Number(row.attempts || 0) + 1, updated_at: now.toISOString(),
  };
  const base = `user_chess_memory_saved_outbox?user_id=eq.${enc(row.user_id)}&source_game_id=eq.${enc(row.source_game_id)}&status=eq.${row.status}&available_at=lte.${enc(now.toISOString())}`;
  for (const leaseFilter of ['lease_until=is.null', `lease_until=lt.${enc(now.toISOString())}`]) {
    await db(`${base}&${leaseFilter}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(updated),
    });
    const readback = await outboxRow(db, row.user_id, row.source_game_id);
    if (readback?.status === 'processing' && readback.lease_id === leaseId) return readback;
  }
  return null;
}

async function finish(db, item, now, status, error = null) {
  const body = {
    status, lease_id: null, lease_until: null,
    last_error: error, updated_at: now.toISOString(),
    ...(status === 'completed' || status === 'discarded' ? { completed_at: now.toISOString() } : {}),
  };
  await db(`user_chess_memory_saved_outbox?user_id=eq.${enc(item.user_id)}&source_game_id=eq.${enc(item.source_game_id)}&lease_id=eq.${enc(item.lease_id)}&status=eq.processing`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(body),
  });
  const readback = await outboxRow(db, item.user_id, item.source_game_id);
  return readback?.status === status && !readback.lease_id ? readback : null;
}

function retryDelay(attempts) {
  return Math.min(60_000 * (2 ** Math.min(Math.max(0, attempts - 1), 10)), MAX_BACKOFF_MS);
}

function safeError(error) {
  const value = String(error?.code || error?.message || 'projection_failed');
  return /^[A-Za-z0-9_.:-]{1,200}$/.test(value) ? value : 'projection_failed';
}

async function projectClaimed(db, item, now, projector) {
  try {
    const games = await db(`user_games?select=id,pgn,meta,created_at&user_id=eq.${enc(item.user_id)}&id=eq.${enc(item.source_game_id)}&limit=1`);
    const source = Array.isArray(games) ? games[0] : null;
    if (!source) {
      const saved = await finish(db, item, now, 'discarded', 'source_deleted');
      return { status: saved ? 'discarded' : 'lease_lost', result: null };
    }
    const result = await projector({ db, userId: item.user_id, row: source });
    const saved = await finish(db, item, now, 'completed');
    return { status: saved ? 'completed' : 'lease_lost', result: saved ? result : null };
  } catch (error) {
    const attempts = Number(item.attempts || 1);
    const retryAt = new Date(now.getTime() + retryDelay(attempts));
    const message = safeError(error);
    const saved = await db(`user_chess_memory_saved_outbox?user_id=eq.${enc(item.user_id)}&source_game_id=eq.${enc(item.source_game_id)}&lease_id=eq.${enc(item.lease_id)}&status=eq.processing`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ status: 'pending', lease_id: null, lease_until: null, available_at: retryAt.toISOString(), last_error: message, updated_at: now.toISOString() }),
    });
    return { status: Array.isArray(saved) && saved[0] ? 'retry' : 'lease_lost', error: message, retryAt: retryAt.toISOString() };
  }
}

export async function processSavedMemoryOutboxItem({ db, userId, sourceGameId, now = new Date(), projector = ingestSavedGameRecord }) {
  const row = await outboxRow(db, userId, sourceGameId);
  if (!row) return { status: 'missing' };
  if (row.status === 'completed' || row.status === 'discarded') return { status: row.status };
  const item = await claimOutbox(db, row, now);
  if (!item) return { status: 'pending' };
  return projectClaimed(db, item, now, projector);
}

export async function processSavedMemoryOutbox({ db, now = new Date(), batchLimit = MAX_BATCH, projector = ingestSavedGameRecord }) {
  const limit = Math.max(1, Math.min(MAX_BATCH, Number(batchLimit) || MAX_BATCH));
  const readyQuery = `select=user_id,source_game_id,status,attempts,available_at,lease_until&available_at=lte.${enc(now.toISOString())}&order=created_at.asc&limit=${limit}`;
  // Split fresh and expired leases so a page of actively leased jobs cannot
  // occupy the limited window and starve other eligible rows.
  const [pending, expired] = await Promise.all([
    db(`user_chess_memory_saved_outbox?${readyQuery}&status=eq.pending`),
    db(`user_chess_memory_saved_outbox?${readyQuery}&status=eq.processing&lease_until=lt.${enc(now.toISOString())}`),
  ]);
  const rows = [...(Array.isArray(pending) ? pending : []), ...(Array.isArray(expired) ? expired : [])]
    .sort((a, b) => Date.parse(a.available_at) - Date.parse(b.available_at))
    .slice(0, limit);
  const summary = { scanned: rows.length, completed: 0, retried: 0, discarded: 0, busy: 0 };
  for (const row of rows) {
    const item = await claimOutbox(db, row, now);
    if (!item) { summary.busy++; continue; }
    const result = await projectClaimed(db, item, now, projector);
    if (result.status === 'completed') summary.completed++;
    else if (result.status === 'retry') summary.retried++;
    else if (result.status === 'discarded') summary.discarded++;
    else summary.busy++;
  }
  return summary;
}
