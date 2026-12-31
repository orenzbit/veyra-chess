import {scheduled,sign} from './lib/daily-analysis-runner.mjs';

export const config={schedule:'*/5 * * * *'};
export async function dispatchDaily(env,request,now){
  if(!scheduled(env)) return new Response(null,{status:204});
  const url=new URL('/.netlify/functions/daily-analysis-background',env.URL);
  if(url.protocol!=='https:') throw Error('Invalid daily worker URL');
  const stamp=String(now);
  const reply=await request(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:{'x-daily-stamp':stamp,'x-daily-signature':sign(env.DAILY_ANALYSIS_JOB_SECRET,stamp)}});
  if(!reply.ok) throw Error('Daily worker unavailable');
  return new Response(null,{status:204});
}
export default async function scheduleDaily(){
  return dispatchDaily(process.env,fetch,Date.now());
}
