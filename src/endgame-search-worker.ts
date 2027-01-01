// The same local Chessy WASM engine the review screen uses.
const loader:string='/vendor/wasm-engine.js';
let ready:Promise<any>;
async function load(){
  await import(loader);
  const r=await fetch('/vendor/chessy-ai-fast.wasm');
  if(!r.ok)throw Error('Engine unavailable');
  return (self as any).WasmEngine.load(await r.arrayBuffer());
}
const square=(n:number)=>'abcdefgh'[n%8]+(8-Math.floor(n/8));
self.onmessage=async({data})=>{
  const {id,fen}=data;
  try{
    const engine=await (ready??=load());
    const {move}=engine.search(fen,{maxDepth:9,nodeLimit:120000,timeMs:0,quiesce:true});
    const uci=square(move.from)+square(move.to)+(move.promotion||'').toLowerCase();
    self.postMessage({id,fen,uci});
  }catch{self.postMessage({id,fen,error:true})}
};
export {};
