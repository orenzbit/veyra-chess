import assert from 'node:assert/strict'
import {Chess} from '../rules-src/chess-compat.mjs'
import {reviewMarks} from '../src/review-controls.ts'
const game=new Chess()
for(const san of ['e4','e5','Bc4','Nc6','Qh5','Nf6'])game.move(san)
const roles=(mode,reply='h5f7',best='g7g6',line=null,step=0,own=false)=>reviewMarks(Chess,'g8f6',best,reply,game.fen(),mode,line,step,own).map(a=>a.role)
assert.deepEqual(roles('normal'),['played'])
assert.deepEqual(roles('normal',null,'g8f6'),['best'])
assert.deepEqual(roles('best'),['best'])
assert.deepEqual(roles('threat'),['played','threat'])
assert.deepEqual(roles('threat','a2a3'),['played'])
assert.deepEqual(roles('threat','h5h1'),['played'])
const line={mover:'b',steps:[{color:'b',uci:'g8f6'},{color:'w',uci:'h5f7'}]}
assert.deepEqual(roles('normal',null,'g7g6',line,0,true),['played'])
assert.deepEqual(roles('normal',null,'g7g6',line,1,true),['played','threat'])
assert.deepEqual(roles('normal',null,'g7g6',line,2,true),[])
console.log('PASS 9 review color checks')
