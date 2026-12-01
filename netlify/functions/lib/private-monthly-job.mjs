import { createHash, randomUUID } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { supabaseRequest } from '../_lib.mjs';
import { openPrivateStore, tickWithSiteProgress } from '../../../scripts/private-monthly/store.mjs';
import { collect } from '../../../scripts/private-monthly/collect.mjs';
import { siteOwnerId, syncMonthlyProgress, syncMonthlyRuns } from '../../../scripts/private-monthly/site-sync.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');

export async function runHostedMonth({now=new Date(),fetchImpl=fetch}={}) {
  const owner = siteOwnerId(), lease = randomUUID();
  const rpc = (name, params={}) => supabaseRequest('rpc/'+name,{
    method:'POST',body:JSON.stringify({p_owner:owner,p_lease:lease,...params}),
  });
  const previous = await rpc('claim_private_month_job');
  if (!previous) return {busy:true};
  let dir, db, failure=null, progress=null, lastSample=0;
  try {
    dir = mkdtempSync(join(tmpdir(),'veyra-oren-'));
    const file = join(dir,'training.sqlite');
    if (previous.checkpoint) {
      const packed=Buffer.from(previous.checkpoint,'base64');
      if (sha(packed)!==previous.sha) throw Error('Invalid training checkpoint');
      writeFileSync(file,gunzipSync(packed),{mode:0o600});
    }
    db=openPrivateStore(file);
    // Replay committed results first if the previous invocation lost its publication reply.
    await syncMonthlyRuns(db,owner);
    const imported=await collect(db,now,{maxHistorical:1,fetchImpl:(url,init)=>
      fetchImpl(url,{...init,signal:AbortSignal.timeout(20000)})});
    const runs=imported.pending ? [] : await tickWithSiteProgress(db,{
      now,start:process.env.OREN_MONTHLY_START_MONTH || undefined,maxMonths:1,
      onProgress(month,row) {
        if (progress || Date.now()-lastSample<10000) return;
        lastSample=Date.now();
        progress=syncMonthlyProgress(owner,{month,fen:row.fen,san:row.san,phase:row.phase})
          .catch(()=>{}).finally(()=>{progress=null;});
      },
    },sample=>syncMonthlyProgress(owner,sample));
    // Snapshot WAL pages before returning temporary storage to the platform.
    db.close(); db=null;
    const packed=gzipSync(readFileSync(file));
    await rpc('save_private_month_job',{p_checkpoint:packed.toString('base64'),p_sha:sha(packed)});
    db=openPrivateStore(file);
    await syncMonthlyRuns(db,owner);
    return {busy:false,backfill:imported.pending,months:runs.map(({month,status})=>({month,status}))};
  } catch(error) {
    failure='העדכון השעתי נכשל. ניסיון נוסף יתבצע בבדיקה הבאה.';
    throw error;
  } finally {
    db?.close();
    if (dir) rmSync(dir,{recursive:true,force:true});
    await progress;
    await rpc('finish_private_month_job',{p_error:failure});
  }
}

// An owner-authorized bootstrap can transfer a verified local history to an empty site worker.
// VACUUM INTO includes committed WAL pages and never alters the source database.
export async function seedHostedMonth(source) {
  if (!source.prepare('SELECT 1 AS present FROM versions LIMIT 1').get()) throw Error('No approved local version to seed');
  const owner=siteOwnerId(), lease=randomUUID();
  const rpc=(name,params={})=>supabaseRequest('rpc/'+name,{
    method:'POST',body:JSON.stringify({p_owner:owner,p_lease:lease,...params}),
  });
  const state=await rpc('claim_private_month_job');
  if(!state) throw Error('Monthly worker is busy');
  const dir=mkdtempSync(join(tmpdir(),'veyra-seed-'));
  let backup=null;
  try {
    const file=join(dir,'seed.sqlite');
    source.prepare('VACUUM INTO ?').run(file);
    backup=openPrivateStore(file);
    backup.exec("DELETE FROM settings WHERE key LIKE 'site-sync-v1/%'");
    backup.close();backup=null;
    const packed=gzipSync(readFileSync(file));
    // Never replace a worker that already has its own history.
    if(state.checkpoint && state.sha!==sha(packed)) throw Error('Site already has an initialized checkpoint');
    if(!state.checkpoint) await rpc('save_private_month_job',{p_checkpoint:packed.toString('base64'),p_sha:sha(packed)});
    backup=openPrivateStore(file);
    await syncMonthlyRuns(backup,owner);
  } finally {
    backup?.close();
    rmSync(dir,{recursive:true,force:true});
    await rpc('finish_private_month_job',{p_error:null});
  }
}
