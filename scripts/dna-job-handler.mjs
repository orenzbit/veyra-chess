import {createHash,createPublicKey,verify} from 'node:crypto';
import {json,supabaseRequest} from '../netlify/functions/_lib.mjs';
import {handler as dna} from '../netlify/functions/chess-dna.mjs';

const issuer='https://token.actions.githubusercontent.com';
const audience='https://bwondddbpifqxadzzchq.supabase.co/functions/v1/chess-dna-job';
const repo='orenzbit/veyra-chess';
const ref='refs/heads/main';
const ownerDigest='1d9c561897bc39f97830ce01be606cd25e51eccc2d60c3167df36393cff9a95d';
let cachedKeys;
async function keys(){
  if(cachedKeys?.until>Date.now())return cachedKeys.keys;
  const response=await fetch(issuer+'/.well-known/jwks',{redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error('Signing keys unavailable');
  const {keys}=await response.json();
  cachedKeys={keys,until:Date.now()+300000};
  return keys;
}
export async function verifiedJob(token,readKeys=keys){
  try{
    if(!token || token.length>12000)return false;
    const parts=token.split('.');
    if(parts.length!==3)return false;
    const decode=s=>JSON.parse(Buffer.from(s,'base64url').toString());
    const header=decode(parts[0]), c=decode(parts[1]);
    const now=Date.now()/1000;
    if(header.alg!=='RS256'||!header.kid||c.iss!==issuer||c.aud!==audience||
      c.repository!==repo||String(c.repository_id)!=='1413059363'||c.repository_visibility!=='public'||
      c.ref!==ref||c.workflow_ref!==repo+'/.github/workflows/background-analysis.yml@'+ref||
      !['repo:'+repo+':ref:'+ref,'repo:orenzbit@215128614/veyra-chess@1413059363:ref:'+ref].includes(c.sub)||!['push','workflow_dispatch','schedule'].includes(c.event_name)||
      !Number.isFinite(c.exp)||!Number.isFinite(c.iat)||c.exp<=now||c.iat>now+30||
      c.iat<now-330||c.nbf>now+30)return false;
    const jwk=(await readKeys()).find(k=>k.kid===header.kid&&k.kty==='RSA');
    return !!jwk && verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),
      createPublicKey({key:jwk,format:'jwk'}),Buffer.from(parts[2],'base64url'));
  }catch{return false;}
}

let owner;
async function pinnedOwner(){
  if(owner)return owner;
  const rows=await supabaseRequest('user_chess_dna_reports?select=user_id&report_json->source->>username=ilike.orenzbit&order=created_at.desc&limit=50');
  owner=rows.find(r=>createHash('sha256').update(r.user_id).digest('hex')===ownerDigest)?.user_id;
  if(!owner)throw Error('Account unavailable');
  return owner;
}

export async function handler(event){
  const token=event.headers?.['x-veyra-job'];
  if(event.httpMethod!=='POST'||!await verifiedJob(token))return json(403,{ok:false,error:'job_identity_invalid'});
  try{
    const {query,body}=JSON.parse(event.body);
    if(body?!['save-game','save-report'].includes(body.action):!['latest','games'].includes(query?.action))
      return json(400,{ok:false});
    const user_id=await pinnedOwner();
    const origin=new URL(audience).origin;
    return await dna({headers:{origin},rawUrl:audience,httpMethod:body?'POST':'GET',
      queryStringParameters:query,body:JSON.stringify(body)},{currentSession:async()=>({user_id})});
  }catch{return json(503,{ok:false,error:'scheduled_storage_unavailable'});}
}
