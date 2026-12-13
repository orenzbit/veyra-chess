import assert from 'node:assert/strict'
import {mood} from '../src/owl.ts'
const expected={book:'book',good:'good',great:'great',excellent:'excellent',best:'nod',brilliant:'proud',miss:'miss',blunder:'blunder',inaccuracy:'inaccuracy',mistake:'mistake',forced:'forced',win:'win',loss:'loss',unknown:'calm'}
for(const [kind,state] of Object.entries(expected)){
 assert.equal(mood(kind,false,false),state)
 assert.equal(mood(kind,true,true),'thinking')
 assert.equal(mood(kind,false,true),'guide')
}
console.log('42 owl state checks passed')
