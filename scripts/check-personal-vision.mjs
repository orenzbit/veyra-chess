import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';
import {personalCards,validateCard,recordPersonal,choosePersonal,summary} from '../dist/src/personal-vision.js';
const pgn='1. e4 e5 2. Nf3 Nc6',chess=new Chess();chess.loadPgn(pgn);
const hist=chess.history({verbose:true});
const moves=[{index:0,bestUci:'d2d4',classification:'inaccuracy'},{index:1,bestUci:'c7c5',classification:'mistake'},{index:2,bestUci:'f1c4',classification:'blunder'}];
const local={owner:'a',games:[{pgn,moves,playerColor:'white'}]};
const remote={ownerId:'a',enabled:true,ok:true,latestReport:{sources:{key:{playerColor:'black'}},games:[['key',[{fen:hist[1].before,playedUci:'e7e5',suggested:'c7c5'}]]]}};
const cards=personalCards(Chess,'a',local,remote);
test('own decisions only, severe mistakes first, alternative distinct from error',()=>{
  assert.deepEqual(cards.map(x=>[x.played,x.rank]),[['g1f3',4],['e2e4',1],['e7e5',0]]);
  assert.deepEqual(personalCards(Chess,'a',{...local,games:[{pgn,moves,playerColor:'black'}]},null).map(x=>x.played),['e7e5']);
});
test('missing, guest, mismatched accounts and opt-out',()=>{
  for(const id of [null,'guest','b'])assert.deepEqual(personalCards(Chess,id,local,remote),[]);
  assert.deepEqual(personalCards(Chess,'a',null,{...remote,enabled:false}),[]);
  assert.equal(personalCards(Chess,'a',local,null).length,2);
});
test('corrupt data does not create an exercise',()=>{
  for(const change of [{side:'black'},{played:'a1h8'},{suggested:'xxxx'},{fen:'bad'},{played:cards[0].suggested}])
    assert.equal(validateCard(Chess,{...cards[0],...change}),null);
  assert.deepEqual(personalCards(Chess,'a',{owner:'a',games:[null,{pgn:'bad',moves,playerColor:'white'}]},null),[]);
});
test('duplicates use one slot and keep local priority',()=>{
  assert.equal(personalCards(Chess,'a',{owner:'a',games:[...local.games,...local.games]},remote).length,3);
});
test('review due date and recall independent of calculation',()=>{
  const h=recordPersonal({},'memory',cards[0],false,100);
  assert.equal(choosePersonal(cards,h,'memory',101),cards[1]);
  assert.equal(choosePersonal(cards,h,'calc',101),cards[0]);
  assert.equal(choosePersonal(cards,h,'memory',60101),cards[0]);
  const updated=recordPersonal(h,'memory',cards[0],true,60102);
  assert.equal(choosePersonal(cards,updated,'memory',60103),cards[1]);
  assert.deepEqual(summary(JSON.stringify({exact:1,tests:2,personalHistory:updated})),{exact:1,tests:2,personal:1,repeat:0});
  assert.equal(summary('invalid'),null);
});
