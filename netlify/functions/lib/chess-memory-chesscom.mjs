import { createHash } from 'node:crypto';
import { cleanUsername, fetchChessComPage, SourceError } from './puzzle-sources.mjs';

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_FETCH_MS = 12000;

function fail(code) { throw new SourceError(code); }

// Bound the entire page, including the index and all selected months. Reject
// truncated JSON before the shared pager can interpret it as empty history.
async function readJson(response, budget) {
  if (Number(response.headers?.get?.('content-length')) > budget.remaining) {
    await response.body?.cancel?.();
    fail('provider_response_too_large');
  }
  const reader = response.body?.getReader?.();
  if (!reader) {
    if (!response.json) fail('provider_invalid_json');
    const data = await response.json();
    budget.remaining -= Buffer.byteLength(JSON.stringify(data));
    if (budget.remaining < 0) fail('provider_response_too_large');
    return data;
  }
  const chunks = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      budget.remaining -= value.byteLength;
      if (budget.remaining < 0) {
        await reader.cancel();
        fail('provider_response_too_large');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
}

function archiveIndex(data, prefix, cursor) {
  if (!Array.isArray(data?.archives)) fail('provider_invalid_archives');
  const months = new Set();
  for (const url of data.archives) {
    if (typeof url !== 'string' || !url.toLowerCase().startsWith(prefix.toLowerCase())) fail('provider_invalid_archives');
    const month = url.slice(prefix.length);
    if (!/^\d{4}\/(?:0[1-9]|1[0-2])$/.test(month)) fail('provider_invalid_archives');
    months.add(month);
  }
  if (cursor.beforeMonth && !months.has(cursor.beforeMonth)) fail('provider_cursor_missing');
  // Give the pager a single spelling of the account to preserve month order.
  return { archives: [...months].map(month => prefix + month) };
}

// A repeated identity must not let the last entry overwrite a conflicting
// player assignment, rating or clock before attachSourceFacts can check it.
function sameProviderRecord(a, b) {
  return a.pgn === b.pgn && a.end_time === b.end_time && a.rules === b.rules &&
    a.time_class === b.time_class && a.time_control === b.time_control &&
    ['white', 'black'].every(side => a[side]?.username === b[side]?.username &&
      a[side]?.rating === b[side]?.rating);
}

function validateMonth(data, month, cursor, records) {
  if (!Array.isArray(data?.games)) fail('provider_invalid_month');
  let found = cursor.beforeMonth !== month || !cursor.beforeIdentity;
  for (const row of data.games) {
    if (typeof row?.pgn !== 'string' || row.pgn.trim().length <= 10 || row.pgn.includes('\0')) fail('provider_invalid_game');
    if (row.rules != null && (typeof row.rules !== 'string' || !/^[a-z0-9_-]{1,48}$/i.test(row.rules))) fail('provider_invalid_game');
    const end = row.end_time == null || row.end_time === '' ? null : row.end_time;
    if (end !== null && (!Number.isSafeInteger(end) || end <= 0 || end > 8640000000000)) fail('provider_invalid_game');
    // Use precisely the same tie key as fetchChessComPage. Never shorten a
    // supplied ID to fit the storage limit and collapse two distinct games.
    const source = /^https:\/\/www\.chess\.com\//i.test(row.url || '') ? row.url : row.uuid;
    if (source != null && (typeof source !== 'string' || source.length > 300 || source.trim() !== source || /[\x00-\x1f]/.test(source))) {
      fail('provider_invalid_game');
    }
    const identity = source || 'pgn:' + createHash('sha256').update(row.pgn.replace(/\r\n?/g, '\n').trim()).digest('hex').slice(0, 16);
    if (identity === cursor.beforeIdentity && end === cursor.beforeEndTime) found = true;
    const prior = records.get('chesscom:' + identity);
    if (prior && !sameProviderRecord(prior, row)) fail('provider_identity_conflict');
    records.set('chesscom:' + identity, row);
  }
  if (!found) fail('provider_cursor_missing');
  return data;
}

function attachSourceFacts(game, record) {
  if (!record || record.pgn !== game.pgn) fail('provider_identity_conflict');
  // A legal standard mainline does not prove the provider played standard
  // chess. Some exports contain only a JSON rules field, without a Variant tag.
  if (record.rules && record.rules.toLowerCase() !== 'chess') game.variant = record.rules;
  if (typeof record.time_control === 'string' && /^[0-9+/:?-]{1,64}$/.test(record.time_control)) {
    game.timeControl = record.time_control;
  }
  for (const color of ['white', 'black']) {
    const player = record[color];
    if (!player || typeof player.username !== 'string') continue;
    const header = game.headers[color === 'white' ? 'White' : 'Black'];
    if (header && header.trim().toLowerCase() !== player.username.trim().toLowerCase()) {
      game.trainingExcluded = true;
    } else if (header && Number.isInteger(player.rating)) {
      game[color + 'Rating'] = player.rating;
    }
  }
}

export async function fetchChessComMemoryPage({ username, cursor = {}, limit, fetchImpl = fetch,
  timeoutMs = MAX_FETCH_MS, maxBytes = MAX_BYTES }) {
  const name = cleanUsername(username);
  if (!name) fail('bad_username');
  const prefix = 'https://api.chess.com/pub/player/' + encodeURIComponent(name) + '/games/';
  const signal = AbortSignal.timeout(Math.max(1, Math.min(MAX_FETCH_MS, Math.floor(timeoutMs) || MAX_FETCH_MS)));
  const budget = { remaining: Math.min(MAX_BYTES, Math.max(1, Number(maxBytes) || MAX_BYTES)) };
  const records = new Map();
  const checkedFetch = async (url, options) => {
    signal.throwIfAborted();
    const response = await fetchImpl(url, { ...options, signal, redirect: 'error' });
    if (!response.ok) return response;
    return { ok: true, status: response.status, json: async () => {
      if (response.status !== 200 || response.headers?.has?.('content-range')) {
        await response.body?.cancel?.();
        fail('provider_invalid_json');
      }
      let data;
      try {
        data = await readJson(response, budget);
      } catch (error) {
        if (error instanceof SourceError) throw error;
        fail('provider_invalid_json');
      }
      signal.throwIfAborted();
      return url === prefix + 'archives' ? archiveIndex(data, prefix, cursor) : validateMonth(data, url.slice(prefix.length), cursor, records);
    } };
  };
  try {
    const page = await fetchChessComPage(name, cursor, limit, checkedFetch);
    for (const game of page.games) attachSourceFacts(game, records.get(game.key));
    return page;
  } catch (error) {
    if (signal.aborted) fail('provider_timeout');
    throw error;
  }
}
