import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { supabaseRequest } from '../../netlify/functions/_lib.mjs';

export function siteOwnerId() {
  const owner = process.env.OREN_MONTHLY_OWNER_ID;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(owner || '')) {
    throw Error('OREN_MONTHLY_OWNER_ID must identify the private account');
  }
  return owner;
}

export async function syncMonthlyRuns(db, owner = siteOwnerId()) {
  const site = process.env.SUPABASE_URL;
  if (!site) throw Error('Missing site storage URL');
  const runs = db.prepare('SELECT month,status,detail FROM runs ORDER BY month').all();
  const written = [];
  for (const run of runs) {
    const key = ['site-sync-v1', site, owner, run.month].join('/');
    const version = db.prepare('SELECT digest FROM versions WHERE month=?').get(run.month);
    const digest = version?.digest || null;
    const marked = createHash('sha256').update(JSON.stringify([run.status, run.detail, digest])).digest('hex');
    if (db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value === marked) continue;
    let packed = null;
    if (run.status === 'approved') {
      const model = db.prepare('SELECT model FROM versions WHERE month=?').get(run.month)?.model;
      if (!model || createHash('sha256').update(model).digest('hex') !== digest) throw Error('Invalid archived model');
      packed = gzipSync(model).toString('base64');
    }
    await supabaseRequest('rpc/publish_private_month', { method: 'POST', body: JSON.stringify({
      p_owner: owner, p_month: run.month, p_status: run.status, p_detail: JSON.parse(run.detail),
      p_model: packed, p_digest: run.status === 'approved' ? digest : null,
    }) });
    db.prepare('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)').run(key, marked);
    written.push(run.month);
  }
  return written;
}

export function syncMonthlyProgress(owner, sample) {
  return supabaseRequest('rpc/set_private_month_progress', { method: 'POST', body: JSON.stringify({
    p_owner: owner, p_at: new Date().toISOString(), p_sample: sample,
  }) });
}
