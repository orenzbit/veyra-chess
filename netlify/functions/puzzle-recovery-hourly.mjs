import {createHmac} from 'node:crypto';
export const config={schedule:'*/10 * * * *'};
export default async function recover() {
  const secret=process.env.PUZZLES_JOB_SECRET;
  if(!secret || !/^(true|1|on)$/i.test(process.env.PUZZLES_SERVER_ENABLED||'') || !process.env.PUZZLES_ALLOWLIST)return new Response(null,{status:204});
  const stamp=String(Date.now());
  const signature=createHmac('sha256',secret).update('puzzle-recovery:'+stamp).digest('hex');
  const reply=await fetch(new URL('/.netlify/functions/puzzle-recovery-background',process.env.URL),{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'x-puzzle-timestamp':stamp,'x-puzzle-signature':signature}});
  if(!reply.ok)throw Error('Puzzle recovery worker could not start');
  return new Response(null,{status:204});
}
