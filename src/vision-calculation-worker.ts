type Req = { fen: string; played: string; alternatives: string[] };
const scope: any = self;
const sqIndex = (s: string) => 'abcdefgh'.indexOf(s[0]) + (8 - Number(s[1])) * 8;
const fromUci = (u: string) => ({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)), promotion: u[4] ? u[4].toUpperCase() : null });
let ready: Promise<any> | null = null;
async function engine() {
  if (!ready) ready = (async () => {
    const loaderPath: string = '/vendor/wasm-engine.js';
    await import(loaderPath);
    const wasm = await fetch('/vendor/chessy-ai-fast.wasm').then(r => { if (!r.ok) throw new Error('engine-wasm-unavailable'); return r.arrayBuffer(); });
    const api = (self as any).WasmEngine;
    if (!api?.load) throw new Error('engine-loader-unavailable');
    return api.load(wasm);
  })();
  return ready;
}
async function evaluate(requests: Req[], toleranceCp: number) {
  const e = await engine(); const rows: any[] = [];
  for (const req of requests) {
    const sign = req.fen.split(' ')[1] === 'b' ? -1 : 1;
    e.beginAnalysis(req.fen, { nodeLimit: 45000, quiesce: true });
    const shallow = req.alternatives.map(u => ({ u, ...e.searchRoot(fromUci(u), 2, 1) })).filter((r: any) => r.complete).sort((a: any, b: any) => sign * (b.score - a.score));
    if (!shallow.some((x: any) => x.u === req.played)) { rows.push({ complete: false, played: req.played, best: req.played, lossCp: 0 }); continue; }
    const candidates = [...new Set([req.played, ...shallow.slice(0, 4).map((x: any) => x.u)])];
    e.beginAnalysis(req.fen, { nodeLimit: 70000, quiesce: true });
    const deep = candidates.map(u => ({ u, ...e.searchRoot(fromUci(u), 4, 2) }));
    if (deep.some((x: any) => !x.complete)) { rows.push({ complete: false, played: req.played, best: shallow[0]?.u || req.played, lossCp: 0 }); continue; }
    deep.sort((a: any, b: any) => sign * (b.score - a.score));
    const played = deep.find((x: any) => x.u === req.played)!; const best = deep[0];
    rows.push({ complete: true, played: req.played, best: best.u, lossCp: Math.max(0, sign * (best.score - played.score)), accepted: sign * (best.score - played.score) <= toleranceCp });
  }
  return { type: 'result', complete: rows.every(r => r.complete), rows };
}
scope.onmessage = async (event: MessageEvent) => {
  const data: any = event.data;
  if (data?.type !== 'evaluate' || !Array.isArray(data.requests)) return;
  try { scope.postMessage(await evaluate(data.requests, Math.max(0, Math.min(500, Number(data.toleranceCp) || 90)))); }
  catch (error: any) { scope.postMessage({ type: 'error', message: String(error?.message || error) }); }
};
