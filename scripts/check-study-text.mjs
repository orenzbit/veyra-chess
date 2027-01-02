import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {Chess} from '../public/vendor/veyra-rules/chess-compat.js';
import {familyName,variantName,idea,cue,pieceCue} from '../src/study-text.ts';
const repertoire=JSON.parse(readFileSync('public/data/repertoire.json'));
const names=new Set();
let lines=0;
function check(s){
  assert.match(s,/[א-ת]/);
  assert.doesNotMatch(s,/[a-zA-Z]|�/);
}
for(const op of repertoire){
  check(familyName(op));
  names.add(familyName(op));
  const variants=new Set();
  for(const line of op.lines){
    const name=variantName(op,line);
    check(name);
    assert(!variants.has(name),name);
    variants.add(name);
    check(idea(op,line));
    lines++;
  }
}
assert.equal(names.size,repertoire.length);
const board=new Chess();
for(const [uci,part] of [['e2e4','רגלי'],['e7e5','רגלי'],['g1f3','פרש'],['b8c6','פרש'],['f1c4','רץ'],['g8f6','פרש'],['e1g1','מלך']]){
  const position=board.fen();
  check(cue(Chess,position,uci));
  const hint=pieceCue(Chess,position,uci);
  assert.ok(hint.includes(part),hint);
  check(hint);
  board.move({from:uci.slice(0,2),to:uci.slice(2)});
}
for(const bad of ['e1e8','x','']) for(const fn of [cue,pieceCue]) check(fn(Chess,board.fen(),bad));
console.log('PASS',names.size,lines);
