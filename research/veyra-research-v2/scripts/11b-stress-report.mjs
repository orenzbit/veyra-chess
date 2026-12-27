import { readFileSync, writeFileSync } from 'node:fs';
const OUT = new URL('../', import.meta.url).pathname;
const out = [0, 1].flatMap((i) => readFileSync(`${OUT}work/stress-${i}.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const sum = (v) => { const l = out.filter((o) => o.verdict === v && o.verdict_holds !== null); return { checked: l.length, held: l.filter((o) => o.verdict_holds).length }; };
const sol = out.filter((o) => o.had_solution);
const result = { nodes: 4000000, agrees: sum('ENGINE_AGREES'), disputes: sum('ENGINE_DISPUTES'), solutions: { checked: sol.length, still_best: sol.filter((o) => o.solution_still_best).length }, rows: out };
writeFileSync(OUT + 'validation/stress-4M.json', JSON.stringify(result, null, 1));
console.log(JSON.stringify({ ...result, rows: undefined }));
