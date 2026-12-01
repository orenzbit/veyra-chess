import { createHmac } from 'node:crypto';

export const config = { schedule: '5 * * * *' };

export default async function hourly() {
  const secret = process.env.OREN_MONTHLY_JOB_SECRET;
  if (!secret || !process.env.OREN_MONTHLY_OWNER_ID) return new Response(null, { status: 204 });
  const stamp = String(Date.now());
  const signature = createHmac('sha256',secret).update('private-monthly:'+stamp).digest('hex');
  const endpoint = new URL('/.netlify/functions/private-monthly-build-background',process.env.URL);
  const reply = await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{'x-monthly-timestamp':stamp,'x-monthly-signature':signature}});
  if (!reply.ok) throw Error('Monthly worker could not start');
  return new Response(null,{status:204});
}
