// Background function (the "-background" suffix gives it up to 15 minutes). Netlify answers the caller with
// 202 immediately; everything below runs afterwards. The user always comes from the session cookie.
import { sameOrigin, strictSameOrigin, supabaseRequest, json } from './_lib.mjs';
import { liveSession } from './auth.mjs';
import { puzzlesEnabledFor } from './lib/puzzle-config.mjs';
import { loadEngine } from './lib/engine-node.mjs';
import { runJob } from './lib/puzzle-jobs.mjs';
import { store } from './lib/puzzle-store.mjs';
import { atDailyCap } from './lib/puzzle-report-queue.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createHandler(deps = {}) {
  const session = deps.currentSession || liveSession;
  const db = deps.db || supabaseRequest;
  const env = deps.env || process.env;
  const getEngine = deps.loadEngine || loadEngine;
  const run = deps.runJob || runJob;
  const now = deps.now || Date.now;
  return async function handler(event) {
    if (event.httpMethod !== 'POST' || !sameOrigin(event) || !strictSameOrigin(event)) return json(403, { ok: false, error: 'forbidden' });
    const user = await session(event);
    if (!user?.user_id) return json(401, { ok: false, error: 'UNAUTHENTICATED' });
    if (!puzzlesEnabledFor(user.user_id, env)) return json(404, { ok: false, error: 'DISABLED' });
    let jobId = '';
    try { jobId = String(JSON.parse(event.body || '{}').jobId || ''); } catch { /* handled below */ }
    if (!UUID_RE.test(jobId)) return json(400, { ok: false, error: 'bad_request' });
    // Cheap checks first: loading the engine costs real time, so only do it for a job this user can actually run now.
    let job = null;
    try { job = await store.getJob(db, String(user.user_id), jobId); } catch { return json(503, { ok: false, error: 'sync_unavailable' }); }
    const nowMs = now();
    const live = job && ['queued', 'running'].includes(job.status) && (!job.lease_until || Date.parse(job.lease_until) < nowMs);
    if (!live) return json(200, { ok: true, outcome: 'not_runnable' });
    try {
      if (atDailyCap(await store.getState(db, String(user.user_id)), nowMs)) {
        // Persist the pause so the client and recovery worker do not keep launching this job today.
        // The conditional update cannot overwrite a worker that claimed the job after our read.
        const paused = await store.pauseAtDailyCap(db, String(user.user_id), jobId, job.updated_at, new Date(nowMs).toISOString());
        return json(200, { ok: true, outcome: paused ? 'daily_cap' : 'not_runnable' });
      }
    } catch {return json(503,{ok:false,error:'sync_unavailable'});}
    const engine = await getEngine();
    const result = await run({ db, engine, userId: String(user.user_id), jobId });
    return json(200, { ok: true, outcome: result.outcome });
  };
}

import { productEnv } from './lib/product-flags.mjs';
export const handler = createHandler({ env: productEnv });
