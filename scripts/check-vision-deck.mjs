import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';
import { memory, memoryDeck, fullMemoryDeck, memoryTiming, pieces, squares, round, answer, passed } from '../dist/src/vision-training.js';
import { snapshot, record, choose } from '../dist/src/vision-session.js';

const replayPaths=new Map(JSON.parse(await readFile(new URL('./fixtures/vision-paths.json',import.meta.url),'utf8')).map(x=>[x.fen,x.path]));

assert.equal(memoryDeck.length,18);
assert.deepEqual(memoryDeck.slice(0,6).map(x=>x.fen),memory);
assert.ok(fullMemoryDeck.length>=400);
assert.deepEqual(fullMemoryDeck.slice(0,18),memoryDeck);
assert.equal(new Set(fullMemoryDeck.map(x=>x.fen.split(' ')[0])).size,fullMemoryDeck.length);
const distribution=new Map();
for(let index=0;index<fullMemoryDeck.length;index++) {
  const {fen,tip}=fullMemoryDeck[index];
  const game=new Chess(fen), board=pieces(game), count=Object.keys(board).length;
  assert.ok(count>=3 && count<=32);
  assert.ok(game.moves().length>0 && !game.isCheckmate() && !game.isStalemate());
  assert.match(tip[0],/[א-ת]/); assert.match(tip[1],/[A-Za-z]{3}/);
  assert.ok(tip.every(x=>x.length<105));
  if(index>=18) {
    assert.equal((tip[1].match(/[a-h][1-8]/g)||[]).length,3);
    const path=replayPaths.get(fen);
    assert.ok(Array.isArray(path)&&path.length>0,'generated snapshot needs a replay fixture');
    const replay=new Chess();
    for(const uci of path) {
      const move=replay.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
      assert.ok(move,'generated replay move must be legal: '+uci);
    }
    assert.equal(replay.fen(),fen,'generated snapshot must match its replayed legal path');
  }
  const timing=memoryTiming(fen); assert.ok(timing.view>=5&&timing.view<=30&&timing.reply>=10&&timing.reply<=60);
  distribution.set(count,(distribution.get(count)||0)+1);
}
assert.equal(distribution.size,30);
let recall=round();
assert.deepEqual([...recall.order.slice(0,64)].sort(),[...squares].sort());
for(let i=0;i<100;i++) { recall=answer(recall,recall.order[recall.count]); recall={...recall,clicked:''}; }
assert.equal(recall.count,100); assert.equal(recall.order.length,100); assert.ok(passed(recall));
let missed=round();
for(let i=0;i<64;i++) { const target=missed.order[missed.count]; missed=answer(missed,i===0?squares.find(sq=>sq!==target):target); missed={...missed,clicked:''}; }
assert.equal(missed.count,64); assert.ok(missed.order.slice(64).includes(missed.missed[0]));
let reviews=record({},'memory',4,false,0); assert.equal(choose(reviews,'memory',0,fullMemoryDeck.length,60000),4);
const values=new Map(); const store={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
const lock=async(_key,job)=>job(); const first=snapshot('account',store,lock), stale=snapshot('account',store,lock);
assert.equal(await first.write('saved'),'saved'); assert.equal(await stale.write('old'),'conflict');
console.log('verified '+fullMemoryDeck.length+' unique legal positions; '+[...distribution].map(([n,c])=>n+':'+c).join(', '));
