// Browser worker compatibility limited to the two fixed assets in this repository.
import { parentPort } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
globalThis.self = globalThis;
globalThis.postMessage = data => parentPort.postMessage(data);
await import('../public/vendor/wasm-engine.js');
globalThis.importScripts = path => {
  if (path !== '/vendor/wasm-engine.js') throw new Error('Unknown worker asset');
};
globalThis.fetch = async path => {
  if (path !== '/vendor/chessy-ai-fast.wasm') throw new Error('Unknown WASM');
  return new Response(await readFile(new URL('../public/vendor/chessy-ai-fast.wasm', import.meta.url)));
};
await import('../public/engine-worker.js');
parentPort.on('message', data => self.onmessage({ data }));
