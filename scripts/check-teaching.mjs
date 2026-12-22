import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Chess} from '../rules-src/chess-compat.mjs';
import {selectDialogueBubble,createDialogueTracker} from '../dist/src/bot-dialogue.js';
import {chooseBotMoveTimed} from '../dist/src/bot-engine.js';
const ids='tal karpov polgarj marshall kasparov capablanca anand morphy fischer anderssen nakamura carlsen'.split(' ');
for(const type of ['game_start','check'])test('different editorial questions with mute and rotation at '+type,()=>{
 const event={type,actor:'player',ply:4,priority:90};
 const he=new Set(),en=new Set();
 for(const id of ids){
  const run=(muted=false,t=createDialogueTracker())=>selectDialogueBubble({id},event,t,muted);
  const {bubble,tracker}=run();
  assert.equal(run(true).bubble,null);
  assert.notEqual(run(false,tracker).bubble.lineId,bubble.lineId);
  assert.ok(bubble.he.endsWith('?')&&bubble.en.endsWith('?'));
  he.add(bubble.he);en.add(bubble.en);
 }
 assert.equal(he.size,12);assert.equal(en.size,12);
});
test('enhanced search plays mate despite competing captures and style bonuses',()=>{
 for(const style of ['attacking','tactical','positional','defensive','endgame']){
  const c=new Chess('6k1/5ppp/8/8/8/8/3n4/R3K3 w - - 0 1');
  assert.ok(c.moves().includes('Ra8#'));
  const r=chooseBotMoveTimed(c,{style,elo:2200},Chess,{enhancedStrength:true});
  assert.ok(c.move(r.move));
  assert.ok(c.isCheckmate());
 }
});
