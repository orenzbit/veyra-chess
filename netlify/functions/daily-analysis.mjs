import {clientIp,json,rateLimit,sameOrigin,strictSameOrigin} from './_lib.mjs';
import {liveSession} from './auth.mjs';

const NO_STORE={'cache-control':'no-store'};
const requests=new Map();
function validZone(zone){try{new Intl.DateTimeFormat('en',{timeZone:zone});return typeof zone==='string'&&zone.length<=80?zone:null}catch{return null}}
function localDay(now,zone){const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now)).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`}
export function createHandler(deps={}){
  const session=deps.currentSession||liveSession, env=deps.env||process.env, now=deps.now||Date.now;
  const userRpc=deps.userRpc||(async (authSession,body)=>{
    const base=String(env.SUPABASE_URL||'').replace(/\/$/,'');
    const anon=String(env.SUPABASE_ANON_KEY||'').trim();
    if(!base||!anon||!authSession?.access_token)throw Error('Unavailable');
    const response=await fetch(base+'/rest/v1/rpc/daily_analysis_user',{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),headers:{apikey:anon,Authorization:'Bearer '+authSession.access_token,'content-type':'application/json'},body:JSON.stringify(body)});
    if(!response.ok)throw Error('Unavailable');
    return response.json();
  });
  const fail=(status,error)=>json(status,{ok:false,error},NO_STORE);
  return async event=>{
    try{
      if(!sameOrigin(event))return fail(403,'forbidden');
      if(event.httpMethod!=='GET'&&event.httpMethod!=='POST')return fail(405,'method_not_allowed');
      if(event.httpMethod==='POST'&&!strictSameOrigin(event))return fail(403,'forbidden');
      if(event.httpMethod==='POST'&&Buffer.byteLength(String(event.body||''),'utf8')>4096)return fail(413,'too_large');
      if(env.DAILY_ANALYSIS_ENABLED!=='true')return fail(503,'DISABLED');
      const user=await session(event);if(!user?.user_id)return fail(401,'UNAUTHENTICATED');
      if(!rateLimit(requests,clientIp(event)+'|'+user.user_id,30,60000)||!rateLimit(requests,'user|'+user.user_id,60,60000))return fail(429,'rate_limited');
      const action=String(event.queryStringParameters?.action||'state');
      if(event.httpMethod==='GET'&&action!=='state')return fail(400,'bad_request');
      if(event.httpMethod==='POST'&&action!=='settings')return fail(400,'bad_request');
      let result;
      if(event.httpMethod==='POST'){
        let body;try{body=JSON.parse(event.body||'{}')}catch{return fail(400,'bad_request')}
        if(typeof body.enabled!=='boolean')return fail(400,'bad_request');
        if(body.enabled){const zone=validZone(body.timezoneId), at=String(body.atTime||'');if(!zone||!/^([01]\d|2[0-3]):[0-5]\d$/.test(at))return fail(400,'bad_request');
          result=await userRpc(user,{p_action:'settings',p_zone:zone,p_at:at,p_first_day:localDay(now(),zone)});
        }else result=await userRpc(user,{p_action:'cancel'});
      }else result=await userRpc(user,{p_action:'state'});
      return json(200,{ok:true,...result,ownerId:user.user_id},NO_STORE);
    }catch{console.error('daily-analysis settings unavailable');return fail(503,'daily_analysis_unavailable')}
  };
}
export const handler=createHandler();
