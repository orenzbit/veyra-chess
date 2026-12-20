// Local, deterministic worker for build-opening-practice.py. No network.
import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const context=vm.createContext({WebAssembly,TextEncoder,TextDecoder,Uint8Array,performance});
vm.runInContext(readFileSync('public/vendor/wasm-engine.js','utf8'),context);
const engine=await context.WasmEngine.load(readFileSync('public/vendor/chessy-ai-fast.wasm'));
const square=i=>'abcdefgh'[i%8]+(8-Math.floor(i/8));
for await (const row of createInterface({input:process.stdin})){
  const {fen,positions}=JSON.parse(row);
  const {move,depth,stopReason}=engine.search(fen,{maxDepth:10,nodeLimit:18000,timeMs:0,quiesce:true,positions});
  if(!move||(!depth&&stopReason!=='mate')) throw Error('Incomplete search '+fen);
  console.log(JSON.stringify([square(move.from)+square(move.to)+(move.promotion||'').toLowerCase(),depth]));
}
