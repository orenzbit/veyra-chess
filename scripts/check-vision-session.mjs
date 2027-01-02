import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshot,record,choose} from '../dist/src/vision-session.js';
const lock=async(_,job)=>job();
function setup(){
 const data=new Map();
 const store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 return {data,store,tab:(key='a')=>snapshot(key,store,lock)};
}
test('stale tabs cannot overwrite a newer save',async()=>{
 const {tab}=setup(),a=tab(),b=tab();
 await a.write('fresh');
 assert.equal(await b.write('old'),'conflict');
 assert.equal(await b.write('older'),'conflict');
 assert.equal(tab().initial,'fresh');
});
test('ordered writes and isolated owners',async()=>{
 const {tab}=setup(),a=tab();
 await Promise.all([a.write('1'),a.write('2'),tab('b').write('3')]);
 assert.equal(tab().initial,'2');assert.equal(tab('b').initial,'3');
});
test('unmount while waiting for the lock cancels commit',async()=>{
 const {store,tab}=setup();
 let release;
 const a=snapshot('a',store,(_,job)=>new Promise(done=>{release=()=>{job();done()}}));
 const p=a.write('late');await Promise.resolve();a.cancel();release();
 assert.equal(await p,'cancelled');assert.equal(tab().initial,null);
});
test('quota leaves previous data intact',async()=>{
 const {store,tab}=setup();await tab().write('valid');
 store.setItem=()=>{throw Error('quota')};
 assert.equal(await tab().write('lost'),'unavailable');assert.equal(tab().initial,'valid');
});
test('spaced practice prioritizes due errors without immediate repetition',()=>{
 let cards=record({},'idea',1,false,0);
 assert.equal(choose(cards,'idea',0,4,100),2);
 assert.equal(choose(cards,'idea',0,4,60000),1);
 assert.equal(choose(cards,'idea',1,4,60000),2);
 assert.equal(choose(cards,'calc',2,4,60000),3);
});
test('mastery loss only resets the missed card',()=>{
 let cards={};
 for(let i=0;i<6;i++)for(const j of [0,1])cards=record(cards,'memory',j,true,i);
 cards=record(cards,'memory',0,false,10);
 assert.equal(cards.memory0.level,0);assert.equal(cards.memory1.level,4);
 assert.equal(cards.memory1.due,604800005);
});
