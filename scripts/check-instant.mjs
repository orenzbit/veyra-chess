import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../rules-src/chess-compat.mjs';
import { instantDrills } from '../src/mistake-review.ts';
import { moveComparison } from '../src/coach-explain.ts';
const c = new Chess();
const history = ['f3','e5','g4'].map(m => c.move(m));
const row = { index: 2, classification:'blunder', bestUci:'e2e4', afterBestUci:'d8h4', whiteChanceBefore:40, whiteChanceAfter:0 };
const analysis = {history, moves:[row]};
const drills = (side, h=history) => instantDrills(Chess,h,analysis,side,'2026-01-01');
test('temporary drill retains its own analysis without mutating the game',()=>{
 const before = structuredClone(analysis);
 const [d] = drills('white');
 assert.equal(d.played,'g2g4');
 assert.equal(d.result,row);
 assert.deepEqual(structuredClone(analysis),before);
});
test('exclude opponent and stale games',()=>{
 assert.deepEqual(drills('black'),[]);
 assert.deepEqual(drills('white',history.slice()),[]);
});
test('mate reply is explained, and the same queen move remains legal',()=>{
 const d=moveComparison(Chess,drills('white')[0].fen,'g2g4',row);
 assert.equal(d.reply.san,'Qh4#');
 assert.match(d.counter.join(' '),/מט/);
 assert.equal(d.avoidsReply,false);
 assert.ok(d.escapes.includes("g3"));
});
test('black perspective and illegal reply',()=>{
 const d=moveComparison(Chess,history[0].after || new Chess().fen().replace(' w ',' b '),'e7e5',{...row,bestUci:'e7e5',afterBestUci:'e7e6'});
 assert.deepEqual(d.chances,[60,100]);
 assert.equal(d.reply,undefined);
 assert.ok(d.same);
});
test('reject invalid alternative',()=>assert.equal(moveComparison(Chess,c.fen(),'d8h4',{bestUci:'a1a8'}),null));
test('review has one drill launcher and one breakdown', async () => {
 const { readFile } = await import('node:fs/promises');
 const source = await readFile(new URL('../src/main.ts',import.meta.url),'utf8');
 assert.equal(source.match(/setPracticing\(true\)/g)?.length,1);
 assert.equal(source.match(/h\(MoveDetails,/g)?.length,1);
});
