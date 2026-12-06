import { supabaseRequest } from './_lib.mjs';
import { processSavedMemoryOutbox } from './lib/chess-memory-saved-outbox.mjs';

export const config = { schedule: '*/10 * * * *' };

export function createHandler({ db = supabaseRequest, now = () => new Date(), drain = processSavedMemoryOutbox } = {}) {
  return async () => {
    const result = await drain({ db, now: now(), batchLimit: 5 });
    return new Response(JSON.stringify({ ok: true, ...result }), {
      status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  };
}

export default createHandler();
