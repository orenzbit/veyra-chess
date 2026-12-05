import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
const base='http://127.0.0.1:4192';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','4192','--strictPort'],{stdio:'inherit'});
let browser;
try {
  let ready=false;
  for(let i=0;i<60;i++){try{ready=(await fetch(base)).ok}catch{} if(ready)break;await delay(250)}
  assert.ok(ready);
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[], calls=[];
  const conn={id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',displayName:'Fixture',baseUrl:'https://provider.example.invalid/v1',modelId:'fixture-model',status:'connected',adapterId:'openai-compatible-chat-completions'};
  let settings={selectedConnectionId:conn.id,coachBehavior:'both',memoryMode:'hybrid',providerSelection:'manual',providerConsent:true,shareChessContext:true,defaultOutputTokens:600,dailyRequestLimit:50,maxParallelRequests:2};
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('tabia_onboarding_seen','1'));
  await page.route('**/api/**',async route=>{
    const req=route.request(), url=new URL(req.url()), action=url.searchParams.get('action');let json={ok:true};
    if(url.pathname==='/api/auth'&&action==='status')json={ok:true,configured:true,data:{configured:true}};
    if(url.pathname==='/api/auth'&&action==='session')json={ok:true,authenticated:true,user:{id:'fixture-user',email:'fixture@example.invalid'}};
    if(url.pathname==='/api/ai-connections'){
      if(action==='list')json={ok:true,connections:[conn]};
      if(action==='settings'){if(req.method()==='POST')settings={...settings,...req.postDataJSON()};json={ok:true,settings};}
    }
    if(url.pathname==='/api/ai-coach'){
      if(action==='memory')json={ok:true,notes:''};
      if(action==='conversations')json={ok:true,conversations:[]};
      if(action==='chat'){calls.push(req.postDataJSON());json={ok:true,answer:'Fixture coach answer',conversationId:null,memorySaved:false};}
    }
    await route.fulfill({status:200,json});
  });
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.locator('[data-home-destination="ai-coach"]').first().click();
  await page.locator('.ai-coach-chat-panel').waitFor();
  const composer=page.locator('.ai-chat-composer textarea'), submit=page.locator('.ai-chat-composer button[type=submit]');
  await composer.fill('Explain a fork');
  assert.equal(await submit.isEnabled(),true);
  await page.locator('.ai-coach-page select').first().selectOption('private_only');
  assert.equal(await submit.isDisabled(),true);
  await composer.press('Enter');assert.equal(calls.length,0);
  await page.getByRole('button',{name:'שמור הגדרות',exact:true}).click();
  await page.waitForFunction(()=>!document.querySelector('.ai-chat-composer button[type=submit]').disabled);
  await submit.click();await page.getByText('Fixture coach answer',{exact:true}).waitFor();
  assert.equal(calls.length,1);assert.equal(calls[0].expectedSettings.memoryMode,'private_only');
  assert.equal(calls[0].expectedSettings.connectionId,conn.id);assert.equal(Object.hasOwn(calls[0],'conversationId'),false);
  await page.locator('.ai-coach-page input[type=checkbox]').nth(1).uncheck();
  await composer.fill('Another question');assert.equal(await submit.isDisabled(),true);
  await composer.press('Enter');assert.equal(calls.length,1);
  await page.locator('.ai-coach-page input[type=checkbox]').nth(1).check();
  await submit.click();
  await page.waitForFunction(()=>document.querySelectorAll('.ai-chat-message.assistant').length===2);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1].privateHistory.map(x=>x.role),['user','assistant']);
  assert.equal(calls[1].privateHistory[0].content,'Explain a fork');
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'coach mobile layout');
  assert.deepEqual(errors,[]);
  console.log('PASS: coach UI saved privacy, keyboard guard, private request contract, mobile layout (mock API)');
} finally {if(browser)await browser.close();server.kill()}
