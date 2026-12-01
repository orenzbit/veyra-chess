import { createHmac, timingSafeEqual } from 'node:crypto';
import { runHostedMonth } from './lib/private-monthly-job.mjs';

export async function handler(event) {
  const stamp = event.headers?.['x-monthly-timestamp'] || '';
  const signature = event.headers?.['x-monthly-signature'] || '';
  const secret = process.env.OREN_MONTHLY_JOB_SECRET;
  if (event.httpMethod !== 'POST' || !secret || !/^\d{13}$/.test(stamp) ||
      Math.abs(Date.now()-Number(stamp))>120000 || !/^[0-9a-f]{64}$/.test(signature)) return {statusCode:404,body:''};
  const expected = createHmac('sha256',secret).update('private-monthly:'+stamp).digest();
  if (!timingSafeEqual(expected,Buffer.from(signature,'hex'))) return {statusCode:404,body:''};
  await runHostedMonth();
  return {statusCode:200,body:''};
}
