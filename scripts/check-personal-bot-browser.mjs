// Independent UI acceptance: production build, fresh browser context, restored personal snapshot.
// The API/database transport is simulated; no live credentials or production writes.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {hydrateLearningState} from '../netlify/functions/lib/evolution-learning-archive.mjs';
import {createEmptyEvolutionState,ingestDnaScanIntoEvolutionState,encodeEvolutionStateForSave} from '../dist/src/evolution-store.js';
import {adaptiveMoveDistribution} from '../dist/src/past-you-bot.js';
const {Chess}=createRequire(import.meta.url)('../public/vendor/veyra-rules/chess-compat.js');
const owner='browser-evolution-owner',other='browser-evolution-other';
const lines=['1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 Nf6','1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 Bc5','1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 Be7','1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6','1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 4. e3 O-O','1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6'];
const games=lines.map((pgn,i)=>({id:'browser-game-'+i,fingerprint:'browser-game-'+i,pgn,playerColor:i%2?'black':'white',date:'2026-10-0'+(i+1),timeClass:'rapid'}));
const built=ingestDnaScanIntoEvolutionState(createEmptyEvolutionState(owner),owner,{scanId:'browser-fixture',scanTimestampMs:1000,analyzedGames:games},Chess);
assert.equal(built.status,'updated');
const active=built.state.personalBot.active;
const wire=JSON.parse(JSON.stringify(encodeEvolutionStateForSave({...built.state,learningGameRefs:built.state.learnedGames.map(g=>g.fingerprint)})));
assert.equal(wire.learnedGames.length,0);
const restore=()=>hydrateLearningState(owner,wire,async query=>{
  assert.ok(query.includes('user_id=eq.'+owner));
  const f=new URLSearchParams(query.split('?')[1]).get('fingerprint');
  return games.filter(g=>f.includes('"'+g.fingerprint+'"')).map(g=>({fingerprint:g.fingerprint,game_json:g}));
});
const port=4191,base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'ignore'});
let browser;
const errors=[];
const results=[];
async function contextFor(id){
  const ctx=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
  await ctx.addInitScript(()=>localStorage.setItem('tabia_onboarding_seen','1'));
  await ctx.route('**/api/**',async route=>{
    const u=new URL(route.request().url()),a=u.searchParams.get('action');
    let body={ok:true};
    if(u.pathname==='/api/auth'&&a==='status')body={ok:true,configured:true,data:{configured:true}};
    if(u.pathname==='/api/auth'&&a==='session')body={ok:true,authenticated:true,user:{id,email:id+'@example.invalid'}};
    if(u.pathname==='/api/evolution-state'&&a==='mine')body={ok:true,userId:id,state:id===owner?await restore():null,revision:id===owner?wire.revision:0,isOwner:false};
    await route.fulfill({status:200,json:body});
  });
  return ctx;
}
async function openBots(ctx){
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.locator('[data-home-destination="bots"]').first().click();
  await page.locator('[data-evo-personal-section]').waitFor();
  return page;
}
function possibleFens(fen){
  return adaptiveMoveDistribution(fen,active,Chess).map(({move})=>{
    const b=new Chess(fen);b.move({from:move.from,to:move.to,promotion:move.promotion||undefined});return b.fen();
  });
}
try{
  let ready=false;
  for(let i=0;i<60;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await delay(250);}
  assert.ok(ready);
  browser=await chromium.launch({headless:true});
  await mkdir('artifacts/personal-bot',{recursive:true});
  for(const side of ['black','white']){
    const ctx=await contextFor(owner),page=await openBots(ctx);
    const card=page.locator('[data-personal-active-version="v1"]');
    await card.waitFor();
    await page.locator('.bot-controls select').first().selectOption(side);
    await card.locator('[data-play-current-you]').click();
    const board=page.locator('.botgame-page');
    await board.waitFor();
    assert.equal(await board.getAttribute('data-playing-bot'),active.id);
    const before=new Chess();
    if(side==='white'){
      const square=s=>page.locator('.botgame-page .board [data-square="'+s+'"]').first();
      const a=await square('e2').boundingBox(),b=await square('e4').boundingBox();
      assert.ok(a&&b,'playable squares present');
      await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();
      await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:5});await page.mouse.up();
      before.move('e4');
    }
    const allowed=possibleFens(before.fen());
    assert.ok(allowed.length>0);
    await page.waitForFunction(fens=>fens.includes(document.querySelector('.botgame-page')?.getAttribute('data-playing-fen')),allowed,{timeout:25000});
    const actual=await board.getAttribute('data-playing-fen');
    assert.ok(allowed.includes(actual),'browser move must come from saved personal model, not a generic fallback');
    await page.screenshot({path:'artifacts/personal-bot/'+side+'.png'});
    results.push({side,botId:active.id,legalPersonalMove:true});
    await ctx.close();
  }
  const isolated=await contextFor(other),page=await openBots(isolated);
  assert.equal(await page.locator('[data-personal-active-version]').count(),0,'fresh second account must not see private V1');
  await isolated.close();
  assert.deepEqual(errors,[]);
  await writeFile('artifacts/personal-bot/report.json',JSON.stringify({passed:true,results,accountIsolation:true,transport:'simulated'},null,2));
  console.log('PASS: browser restored private V1, selected exact saved model, played its own legal move on both colors, isolated second account');
}finally{if(browser)await browser.close();server.kill();}
