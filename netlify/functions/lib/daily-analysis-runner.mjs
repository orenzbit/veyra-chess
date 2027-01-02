import {createHmac,timingSafeEqual} from 'node:crypto';
import {supabaseRequest} from '../_lib.mjs';
import {dueDays, reviewDay} from './daily-analysis.mjs';
import {readLinkedArchive} from './daily-analysis-archive.mjs';

const rpc = (name,body) => supabaseRequest('rpc/'+name,{
  method:'POST',body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(12000)
});
const store = (op,args={}) => rpc('daily_analysis_store',{op,args});
// A separate, trusted archive provider must implement this contract. Missing snapshots
// throw or return complete:false. Never infer an empty day from a failed import.

export function scheduled(env) {
  return env.DAILY_ANALYSIS_ENABLED==='true' && env.DAILY_ANALYSIS_JOB_SECRET?.trim().length>=32;
}
export const sign = (secret,stamp) => createHmac('sha256',secret).update('daily-analysis:v1:'+stamp).digest('hex');
export function authorized(event,env,now) {
  const stamp=event.headers?.['x-daily-stamp'] || '';
  const sig=event.headers?.['x-daily-signature'] || '';
  if(!scheduled(env) || event.httpMethod!=='POST' || !/^\d{13}$/.test(stamp) ||
      Math.abs(now-Number(stamp))>120000 || !/^[a-f0-9]{64}$/.test(sig)) return false;
  return timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(sign(env.DAILY_ANALYSIS_JOB_SECRET,stamp),'hex'));
}

function leaseFor(db,plan,day,deadline,clock) {
  return async (job,work)=>{
    const {owner,zone,at,cursor}=plan;
    const lease=await db('claim',{owner,zone,at,cursor,day,job});
    if(!lease) return null;
    const call=async (op,data={})=>{
      if(op==='read' && clock()>=deadline) throw Error('Time budget exhausted');
      const value=await db(op,{owner,job,lease,...data});
      if(op!=='read' && value!==true) throw Error('Write refused');
      return value;
    };
    try {
      return await work({
        read:async key => (await call('read',{key})) ?? undefined,
        save:(key,value)=>call('save',{key,value}),
        publish:(key,report)=>call('publish',{key,report})
      });
    } finally {
      await call('release');
    }
  };
}

// Run one day per owner per tick, oldest first. Persisted cursors survive missed
// ticks. The store throttles same-day rechecks; no HTTP request can supply owners.
export async function runDaily({env=process.env,db=store,readArchive,analyze,clock=Date.now}={}) {
  if(!scheduled(env)) return {disabled:true};
  const start=clock(), deadline=start+10*60*1000;
  const counts={published:0,skipped:0,busy:0,failed:0,deferred:0};
  const source=readArchive || (args=>readLinkedArchive({...args,db:supabaseRequest}));
  const plans=await db('poll',{});
  if(!Array.isArray(plans)) throw Error('Daily scheduler unavailable');
  for(const plan of plans){
    if(clock()>=deadline){counts.deferred++;continue;}
    try {
      if(plan?.enabled!==true || !plan.first || !plan.cursor){counts.skipped++;continue;}
      const [day]=dueDays({...plan,now:new Date(start)});
      if(!day || day<plan.first || (day<plan.cursor && plan.replayHeld===true)){counts.skipped++;continue;}
      const result=await reviewDay({owner:plan.owner,zone:plan.zone,day,readArchive:source,analyze,
        withLease:leaseFor(db,plan,day,deadline,clock)});
      if(result.status==='busy') counts.busy++;
      else counts.published++;
    } catch {
      // No upstream response, PGN or account identifier enters a platform log.
      counts.failed++;
    }
  }
  return counts;
}
