import { Worker } from 'node:worker_threads';
export class ChessThread extends EventTarget {
  constructor() {
    super();
    this.thread = new Worker(new URL('./chess-thread.mjs', import.meta.url), {env:{}, execArgv:[]});
    this.thread.on('message', data => this.dispatchEvent(new MessageEvent('message',{data})));
    this.thread.on('error', () => this.dispatchEvent(new Event('error')));
  }
  postMessage(data) { this.thread.postMessage(data); }
  terminate() { return this.thread.terminate(); }
}
