import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// Run in a clean environment, with no deployment overrides.
for (const [name, flags] of Object.entries({
  features: ['weeklyReport', 'decisiveMoments'],
  'coach-flags': ['explain'],
  'learning-path': ['enabled', 'dnaPlan', 'mistakeReview'],
  'analyze-yourself': [],
  'daily-streak': [],
})) {
  const { handler } = await import('../netlify/functions/' + name + '.mjs');
  const result = await handler({ httpMethod: 'GET', headers: {} });
  assert.equal(result.statusCode, flags.length ? 200 : 401, name);
  for (const key of flags) assert.equal(JSON.parse(result.body)[key], true, key);
}

const listeners = {};
const origin = 'https://example.org';
let online = true;
const cache = { match: async () => new Response('old'), put: async () => {} };
vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), {
  URL, self: { location: { origin }, addEventListener(type, fn) { listeners[type] = fn; } },
  caches: { open: async () => cache },
  fetch: async () => {
    if (!online) throw new Error('offline');
    return new Response('new');
  },
});
for (online of [true, false]) {
  let reply;
  listeners.fetch({
    request: new Request(origin + '/src/review-metrics.js'),
    respondWith(promise) { reply = promise; },
    waitUntil() {},
  });
  assert.equal(await (await reply).text(), online ? 'new' : 'old');
}
console.log('PASS feature defaults, login boundaries and online/offline review modules');
