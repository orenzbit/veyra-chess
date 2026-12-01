import { json, supabaseRequest } from './_lib.mjs';
import { liveSession } from './auth.mjs';

const headers = { 'cache-control': 'private, no-store', vary: 'Cookie' };

export async function handler(event) {
  if (event.httpMethod !== 'GET') return json(405, { error: 'method_not_allowed' }, { ...headers, allow: 'GET' });
  const owner = process.env.OREN_MONTHLY_OWNER_ID;
  const session = await liveSession(event);
  if (!owner || session?.user_id !== owner) return json(404, { error: 'not_found' }, headers);
  const month = event.queryStringParameters?.month;
  if (month != null && month !== 'active' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return json(400, { error: 'invalid_month' }, headers);
  }
  try {
    const name = month ? 'read_private_month' : 'private_month_index';
    const params = month ? { p_owner: owner, p_month: month } : { p_owner: owner };
    const data = await supabaseRequest('rpc/' + name, { method: 'POST', body: JSON.stringify(params) });
    if (!data) return json(404, { error: 'not_found' }, headers);
    if (!month) return json(200, data, headers);
    return {
      statusCode: 200, isBase64Encoded: true, body: data.gzip,
      headers: { ...headers, 'content-type': 'application/json', 'content-encoding': 'gzip' },
    };
  } catch {
    return json(503, { error: 'storage_unavailable' }, headers);
  }
}
