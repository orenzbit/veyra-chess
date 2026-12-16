import { json } from './_lib.mjs';

// Feature flags the client asks for once at start. Each is off unless its env var is exactly "true" (any case).
// decisiveMoments: the review screen's decisive-moments panel (DECISIVE_MOMENTS_ENABLED).
// weeklyReport: the statistics page's weekly report card (WEEKLY_REPORT_ENABLED).
const FLAGS = { decisiveMoments: 'DECISIVE_MOMENTS_ENABLED', weeklyReport: 'WEEKLY_REPORT_ENABLED' };

export function createHandler(deps = {}) {
  const env = deps.env || process.env;
  return async function handler(event) {
    if (event.httpMethod !== 'GET') return json(405, { ok: false, error: 'method_not_allowed' }, { 'cache-control': 'no-store' });
    const flags = Object.fromEntries(Object.entries(FLAGS).map(([key, name]) => [key, String(env[name] || '').toLowerCase() === 'true']));
    return json(200, { ok: true, ...flags }, { 'cache-control': 'no-store' });
  };
}

import { productEnv } from './lib/product-flags.mjs';
export const handler = createHandler({ env: productEnv });
