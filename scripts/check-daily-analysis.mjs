import test from 'node:test';
import assert from 'node:assert/strict';
import {dueDays,reviewDay} from '../netlify/functions/lib/daily-analysis.mjs';

const zone = 'Asia/Jerusalem', day = '2026-03-27';
const game = {source:'lichess',id:'a',playedAt:day+'T10:00:00Z',playerColor:'white',pgn:'1. e4 e5'};
function harness(games) {
  const saved = new Map(), reports = new Map(), active = new Set();
  let runs = 0;
  const opts = {owner:'alice',zone,day,
    readArchive:async ({owner}) => ({owner,complete:true,games}),
    analyze:async () => [++runs],
    withLease: async (job, work) => {
      if (active.has(job)) return null;
      active.add(job);
      try {
        return await work({read:k=>saved.get(k),save:(k,v)=>saved.set(k,v),
          publish:(key,value)=>reports.set(key,value)});
      } finally { active.delete(job); }
    }};
  return {opts,saved,reports,runs:()=>runs};
}
test('local clock, backfill and invalid settings',()=>{
  const plan = {zone,at:'06:00',now:new Date('2026-03-28T02:59:59Z')};
  assert.deepEqual(dueDays(plan),[]);
  plan.now = new Date('2026-03-28T03:00:00Z');
  assert.deepEqual(dueDays(plan),[day]);
  assert.deepEqual(dueDays({...plan,cursor:'2026-03-25'}),['2026-03-25','2026-03-26',day]);
  assert.throws(()=>dueDays({...plan,at:'24:00'}));
  assert.throws(()=>dueDays({...plan,cursor:'2026-02-30'}));
  assert.throws(()=>dueDays({...plan,zone:'invalid'}));
});
for (const [date,start,end] of [[day,'2026-03-26T22:00Z','2026-03-27T21:00Z'],
  ['2026-10-25','2026-10-24T21:00Z','2026-10-25T22:00Z']]) {
  test('local midnight inclusive/exclusive '+date, async()=>{
    const games = [Date.parse(start)-1,Date.parse(start),Date.parse(end)-1,Date.parse(end)]
      .map((t,id)=>({...game,id:String(id),playedAt:new Date(t).toISOString(),pgn:game.pgn+' {'+id+'}'}));
    const h=harness(games), seen=[];
    await reviewDay({...h.opts,day:date,analyze:g=>{seen.push(g.id);return [];}});
    assert.deepEqual(seen,['1','2']);
  });
}
test('concurrency, duplicate import, late arrival and separate owner',async()=>{
  const games = [game,game,{...game,source:'pgn',approved:true}];
  const h=harness(games);
  const responses=await Promise.all([reviewDay(h.opts),reviewDay(h.opts)]);
  assert.equal(responses[1].status,'busy');
  await reviewDay(h.opts);
  assert.equal(h.runs(),1);
  assert.equal(h.reports.size,1);
  games.push({...game,id:'b',pgn:'1. d4 d5'});
  assert.equal((await reviewDay(h.opts)).count,2);
  assert.equal(h.runs(),2);
  await reviewDay({...h.opts,owner:'bob'});
  assert.equal(h.runs(),4);
});
test('failed game resumes from independent checkpoints', async()=>{
  const h=harness([game,{...game,id:'b',pgn:'1. c4'}]);
  await assert.rejects(reviewDay({...h.opts,analyze:g=>{
    if(g.id==='b') throw Error('interrupted');
    return [];
  }}),/interrupted/);
  assert.equal(h.saved.size,1);
  assert.equal(h.reports.size,0);
  await reviewDay(h.opts);
  assert.equal(h.runs(),1);
});
test('empty, incomplete, unapproved, missing date and wrong owner',async()=>{
  const h=harness([]);
  for (const value of [{owner:'bob',complete:true,games:[]},{owner:'alice',complete:false,games:[]}]) {
    await assert.rejects(reviewDay({...h.opts,readArchive:()=>value}));
  }
  assert.equal(h.reports.size,0);
  assert.equal((await reviewDay(h.opts)).status,'empty');
  assert.equal((await reviewDay(harness([{...game,source:'pgn'},{...game,playedAt:day}]).opts)).status,'ineligible');
  await assert.rejects(reviewDay(harness([{...game,owner:'bob'}]).opts));
});
test('real local Chessy WASM, both sides, no raw PGN persisted',async()=>{
  for(const [playerColor,played] of [['white','e2e4'],['black','e7e5']]){
    const h=harness([{...game,playerColor}]);
    await reviewDay({...h.opts,analyze:undefined});
    const [decision]=h.saved.values().next().value;
    assert.equal(decision.played,played);
    assert.match(decision.suggested,/^[a-h][1-8][a-h][1-8]$/);
    assert.ok(Number.isFinite(decision.whiteCp));
    assert.ok(!JSON.stringify([...h.reports]).includes(game.pgn));
  }
});
