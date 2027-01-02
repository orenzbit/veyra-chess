import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes} from 'node:crypto';
import gate from '../netlify/edge-functions/gate.ts';
import {dispatchDaily} from '../netlify/functions/daily-analysis-scheduled.mjs';
import {authorized} from '../netlify/functions/lib/daily-analysis-runner.mjs';

test('scheduled request reaches both checks, invalid or disabled requests stay out',async()=>{
 const env={DAILY_ANALYSIS_ENABLED:'true',DAILY_ANALYSIS_JOB_SECRET:randomBytes(32).toString('hex'),URL:'https://example.invalid'};
 const ctx={next:()=>new Response(null,{status:202})};
 globalThis.Deno={env:{get:k=>env[k]}};
 const now=Date.now();
 let seen=0;
 const run=async(url,init)=>{
   seen++;
   const route=(extra={},method='POST')=>gate(new Request(url,{method,headers:{...init.headers,...extra}}),ctx);
   assert.equal(authorized({httpMethod:'POST',headers:init.headers},env,now),true);
   assert.equal((await route({},'GET')).status,404);
   assert.equal((await route({'x-daily-signature':'missing'})).status,404);
   assert.equal((await route({'x-daily-stamp':String(now-180000)})).status,404);
   env.DAILY_ANALYSIS_ENABLED='false';
   assert.equal((await route()).status,404);
   env.DAILY_ANALYSIS_ENABLED='true';
   const res=await route();
   assert.equal(res.status,202);
   return res;
 };
 try{
   assert.equal((await dispatchDaily(env,run,now)).status,204);
   assert.equal(seen,1);
 }finally{delete globalThis.Deno}
});
