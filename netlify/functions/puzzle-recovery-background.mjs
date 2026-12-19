import {createHmac,timingSafeEqual} from 'node:crypto';
import {supabaseRequest,json} from './_lib.mjs';
import {puzzlesEnabledFor} from './lib/puzzle-config.mjs';
import {recoverSavedReport} from './lib/puzzle-report-queue.mjs';
import {loadEngine} from './lib/engine-node.mjs';
import {runJob} from './lib/puzzle-jobs.mjs';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function valid(event,env,now) {
  const secret=env.PUZZLES_JOB_SECRET,stamp=event.headers?.['x-puzzle-timestamp']||'',sig=event.headers?.['x-puzzle-signature']||'';
  if(event.httpMethod!=='POST'||!secret||!/^\d{13}$/.test(stamp)||Math.abs(now-Number(stamp))>120000||!(/^[a-f0-9]{64}$/i.test(sig)))return false;
  return timingSafeEqual(createHmac('sha256',secret).update('puzzle-recovery:'+stamp).digest(),Buffer.from(sig,'hex'));
}
export function createHandler(deps={}) {
  const env=deps.env||process.env,db=deps.db||supabaseRequest,now=deps.now||Date.now,engine=deps.loadEngine||loadEngine,run=deps.runJob||runJob;
  return async event=>{
    if(!valid(event,env,now()))return json(404,{ok:false});
    // Recovery deliberately runs only for explicitly configured UUIDs, never a wildcard.
    const owners=[...new Set(String(env.PUZZLES_ALLOWLIST||'').split(',').map(x=>x.trim().toLowerCase()).filter(x=>UUID.test(x)))];
    for(const userId of owners){
      if(!puzzlesEnabledFor(userId,env))continue;
      const job=await recoverSavedReport(db,userId,now());
      if(!job||!['queued','running'].includes(job.status)|| (job.lease_until&&Date.parse(job.lease_until)>=now()))continue;
      const result=await run({db,engine:await engine(),userId,jobId:job.id,now});
      return json(200,{ok:true,outcome:result.outcome});
    }
    return json(200,{ok:true,outcome:'idle'});
  };
}
export const handler=createHandler();
