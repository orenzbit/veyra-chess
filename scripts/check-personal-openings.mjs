// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Chess} from '../public/vendor/veyra-rules/chess-compat.js';
import {createOpeningDetector} from '../dist/src/personal-opening-detect.js';
import {mainline,openingSample} from '../dist/src/personal-opening-source.js';

const json=k=>JSON.parse(readFileSync('dist/data/'+k+'.json','utf8'));
const graph=json('opening-positions'),bots=json('bots/index');
const detect=createOpeningDetector(graph,bots,Chess);
const moves='1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6';
const label='Sicilian Defense: Najdorf Variation';
const game=(pgn='[Opening "'+label+'"]\n[ECO "B90"]\n\n'+moves,extra={})=>
  ({source:'lichess',result:'win',playerColor:'white',playerColorKnown:true,pgn,...extra});

test('Lichess, Chess.com URL and raw ECO URL resolve to a verified variation',()=>{
  const a=detect(game());
  assert.equal(a.name,label);
  assert.equal(a.family,'sicilian');
  assert.ok(a.anchors.includes(mainline(moves).join(' ')));
  assert.ok(a.mentor.plies>=10);
  const url='https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation';
  for(const g of [game('[ECOUrl "'+url+'"]\n\n'+moves,{source:'chesscom'}),game(moves,{source:'chesscom',openingUrl:url})])
    assert.equal(detect(g).name,label);
  assert.equal(detect(game('[Opening "Sicilian Defense"]\n[Variation "Najdorf Variation"]\n'+moves)).name,label);
  assert.equal(detect(game('[ECO "B90"]\n'+moves)).name,label);
});
test('side lines, NAGs and comments cannot change the mainline',()=>{
  assert.deepEqual(mainline('1. e4! $2 (1. d4 (1...Nf6) d5) 1... c5 {[%clk 00:03]} 2.Nf3; ignored\n2...d6 1-0'),['e4','c5','Nf3','d6']);
  const other=detect(game('[Opening "'+label+'"]\n1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 a6 5.Nc3 Nf6'));
  assert.ok(other.transposed&&other.anchors.length);
  assert.equal(other.moves[7],'a6');
});
test('provider-only name never invents continuations or accepts a false ECO match',()=>{
  const record=detect(game('[Opening "Unknown Branch"]\n[ECO "B90"]\n'+moves+' 6.Bh6 Ke7 7.e4'));
  assert.equal(record.name,'Unknown Branch');
  assert.equal(record.anchors.length,0);
  assert.deepEqual(record.moves,mainline(moves).concat('Bh6'));
  const off=detect(game('[Opening "Other"]\n1.a3 h6 2.Ra2 Rh7 3.e4 e5'));
  assert.equal(off.moves.length,6);
  assert.equal(off.mentor,undefined);
});
test('skip invalid games, bad metadata, nonstandard positions and unavailable evidence',()=>{
  for(const extra of [{playerColorKnown:false},{source:'demo'},{result:'unknown'}])assert.equal(detect(game(undefined,extra)),null);
  for(const tag of ['[Variant "Chess960"]','[FEN "x"]','[Result "*"]','[Termination "Aborted"]'])
    assert.equal(detect(game(tag+'\n'+game().pgn)),null);
  for(const tag of ['[Opening "<img src=x>"]','[Opening "bad\u202ecode"]','[ECOUrl "https://chess.com.evil/openings/Test"]',''])
    assert.equal(detect(game(tag+'\n'+moves,{source:'chesscom'})),null);
  assert.equal(detect(game('[Opening "Test"]\n1.e4 e4',{playerColor:'black'})),null);
  assert.equal(createOpeningDetector(graph,[],Chess)(game()).mentor,undefined);
});
test('opponent evidence uses the matching side and favors the deepest reached node',()=>{
  const record=detect(game(undefined,{playerColor:'black'}));
  assert.equal(record.color,'b');
  const pick=createOpeningDetector(graph,[
    {id:'tal',openingsAsBlack:[{moves,games:100}],openingsAsWhite:[{moves:'1.e4 c5 2.Nf3 d6',games:100}]},
    {id:'fischer',openingsAsWhite:[{moves,games:1}]}
  ],Chess);
  assert.equal(pick(game()).mentor.id,'tal');
  assert.equal(pick(game(undefined,{playerColor:'black'})).mentor.id,'fischer');
});

if(process.env.VEYRA_LOCAL_PGNS)test('local historical records, validation only, no saved output',()=>{
  const files=readdirSync('.').filter(n=>/^orenzbit-\d{4}-\d{2}\.pgn$/.test(n)).sort();
  for(const source of ['lichess','chesscom']){
    let total=0,tagged=0,verified=0,only=0,mentor=0,elapsed=0;
    for(const file of source==='lichess'?['data/experiment/100_games.pgn']:files){
      for(const pgn of readFileSync(file,'utf8').split(/(?=^\[Event )/m)){
        if(!pgn.includes('[Event ')|| (source==='lichess'&&!pgn.includes('[Site "https://lichess.org/')))continue;
        total++;
        const g=game(pgn,{source,playerColor:/\[Black "orenzbit"\]/i.test(pgn)?'black':'white'});
        const start=performance.now(),record=detect(g);
        elapsed+=performance.now()-start;
        if(!openingSample(g))continue;
        tagged++;
        if(!record)continue;
        record.anchors.length?verified++:only++;
        if(record.mentor)mentor++;
        assert.deepEqual(record.moves,openingSample(g).moves.slice(0,record.moves.length));
        const c=new Chess();
        for(const m of record.moves)assert.equal(c.move(m).san,m);
      }
    }
    console.log({source,total,tagged,verified,only,mentor,detectorMs:Math.round(elapsed)});
    assert.ok(verified>0 && only+verified===tagged);
  }
});

import {importOpenings,savedOpenings,fromGame,scopeKey,courseId} from '../dist/src/personal-openings.js';
test('new imports only, retry, deduplication and private profile boundaries',async()=>{
  const store=new Map();
  globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  const scope={owner:'a',provider:'lichess',name:'Alice'};
  const g=n=>({...game(),id:'lichess:'+n});
  const calls=[];
  const scan=async games=>{calls.push(games.map(g=>g.id));return games.map(detect)};
  await importOpenings(scope,[g(1),g(2),g(2)],['lichess:1'],scan);
  await importOpenings(scope,[g(1),g(2)],[],scan);
  await importOpenings(scope,[g(3)],[],scan);
  assert.deepEqual(calls,[['lichess:2'],['lichess:3']]);
  const state=savedOpenings({...scope,name:' alice '});
  assert.equal(Object.keys(state.entries).length,1);
  assert.equal(fromGame(state,'lichess:1'),undefined);
  assert.equal(fromGame(state,'lichess:2').name,label);
  for(const change of [{provider:'chesscom'},{owner:'b'},{name:'bob'}])
    assert.deepEqual(savedOpenings({...scope,...change}).entries,{});
  assert.ok(!store.get(scopeKey(scope)).includes('[Opening'));
  await assert.rejects(importOpenings(scope,[g(4)],[],async()=>{throw Error('offline')}));
  await importOpenings(scope,[g(4)],['lichess:4'],scan);
  assert.equal(fromGame(savedOpenings(scope),'lichess:4').name,label);
  let finish;
  const blocked=importOpenings(scope,[g(5)],[],games=>new Promise(resolve=>{finish=()=>resolve(games.map(detect))}));
  await importOpenings(scope,[g(5),g(6)],[],scan);
  assert.deepEqual(calls.at(-1),['lichess:6']);
  finish();await blocked;
  for(const n of [5,6])assert.ok(fromGame(savedOpenings(scope),'lichess:'+n));
  store.set(scopeKey(scope),'not-json');
  assert.deepEqual(savedOpenings(scope).entries,{});
  await assert.rejects(importOpenings(scope,[g(7)],[],scan));
  globalThis.localStorage.setItem=()=>{throw Error('quota')};
  await assert.rejects(importOpenings({...scope,name:'new'},[g(8)],[],scan),/quota/);
});

import {studyCatalog} from '../dist/src/study-catalog.js';
import {studyEco} from '../dist/src/study-eco.js';
import {units,decisions} from '../dist/src/study-flow.js';
import {practiceReply} from '../dist/src/opening-bot-map.js';
import {withPersonalCourses} from '../dist/src/personal-opening-study.js';

test('the personalized course keeps the played route first and includes every indexed continuation',()=>{
  const original=studyEco(studyCatalog(json('repertoire')),json('study-eco'));
  const sample=detect(game(undefined,{playerColor:'black'}));
  const before=JSON.stringify(original);
  const courses=withPersonalCourses(original,[sample,sample]);
  assert.equal(courses.length,original.length+1);
  const course=courses.at(-1);
  assert.equal(course.id,courseId(sample));
  const lines=units(course);
  const san=l=>l.moves.map(([s])=>s).join(' ');
  const expected=new Set(original.flatMap(o=>o.lines).map(san).filter(path=>sample.anchors.some(a=>path===a||path.startsWith(a+' '))));
  assert.ok(expected.size>100);
  assert.equal(lines.length,expected.size);
  assert.deepEqual(new Set(lines.map(san)),expected);
  assert.equal(san(lines[0]),sample.moves.join(' '));
  assert.equal(decisions(Chess,course,lines[0])[0].uci,'c7c5');
  assert.equal(decisions(Chess,course,lines.at(-1))[0].uci,'c7c5');
  assert.equal(JSON.stringify(original),before);
  const other=detect(game('[Opening "Not in Catalog"]\n'+moves));
  assert.equal(withPersonalCourses(original,[other]).at(-1).lines.length,1);
});
test('bot practice is strict on the chosen route only and never mutates the current game',()=>{
  const c=new Chess(), route=mainline(moves);
  for(const san of route){
    const fen=c.fen(), next=practiceReply(c,route,Chess);
    assert.equal(fen,c.fen());
    assert.equal(c.move(next).san,san);
  }
  assert.equal(practiceReply(c,route,Chess),null);
  const other=new Chess();
  other.move('d4');
  assert.equal(practiceReply(other,route,Chess),null);
  assert.equal(practiceReply(other,['d4','d4'],Chess),null);
  assert.equal(practiceReply(other,undefined,Chess),null);
});
test('numbered provider suffixes require both the moves and catalog support',()=>{
  const named=detect(game('[Opening "Kings Pawn Opening 1...e5"]\n1.e4 e5'));
  assert.ok(named.anchors.includes('e4 e5'));
  assert.deepEqual(detect(game('[Opening "Kings Pawn Opening 1...e5"]\n1.e4 c5')).anchors,[]);
  assert.deepEqual(detect(game('[Opening "Kings Pawn Opening 1...e5"]\n1.e4')).anchors,[]);
});
