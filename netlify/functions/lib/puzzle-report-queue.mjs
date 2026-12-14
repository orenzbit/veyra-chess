// The confirmed DNA report is the durable source of truth; one retained job receipt per report.
import {store} from './puzzle-store.mjs';
import {loadDnaReportManifest,SourceError} from './puzzle-sources.mjs';
import {DAILY_GAMES_CAP} from './puzzle-config.mjs';
export function atDailyCap(state,nowMs) {
  return state?.counters?.dayKey===new Date(nowMs).toISOString().slice(0,10) && (state.counters.gamesAnalyzedToday||0)>=DAILY_GAMES_CAP;
}
export async function ensureQueuedReport(db,userId,nowMs,state=null) {
  const active=await store.activeJob(db,userId);
  if(active)return active;
  const waiting=await store.waitingJob(db,userId);
  if(!waiting || atDailyCap(state||await store.getState(db,userId),nowMs))return waiting;
  return await store.promoteWaiting(db,userId,waiting.id) || await store.activeJob(db,userId) || waiting;
}
export async function queueSavedReport(db,userId,reportId,nowMs) {
  const existing=await store.reportJob(db,userId,reportId);
  if(existing && !['failed','cancelled'].includes(existing.status)) {
    if(existing.status==='waiting')await ensureQueuedReport(db,userId,nowMs);
    return await store.reportJob(db,userId,reportId);
  }
  const manifest=await loadDnaReportManifest(db,userId,reportId);
  if(!manifest.entries.length)throw new SourceError('no_dna_games','empty report');
  const params={source:'dna-report',reportId,limit:manifest.entries.length};
  if(existing) {
    // Retain logged games, but allow an explicit retry of a failed/cancelled report.
    const rows=await db('puzzle_jobs?user_id=eq.'+encodeURIComponent(userId)+'&id=eq.'+encodeURIComponent(existing.id)+'&status=in.(failed,cancelled)',
      {method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({status:'waiting',params,error:null,lease_until:null,progress:{...(existing.progress||{}),gamesTotal:params.limit,gamesDone:Math.min(existing.progress?.gamesDone||0,params.limit)}})});
    if(!rows?.length)return await store.reportJob(db,userId,reportId);
  } else await store.createReportJob(db,userId,params);
  await ensureQueuedReport(db,userId,nowMs);
  return await store.reportJob(db,userId,reportId);
}
export async function recoverSavedReport(db,userId,nowMs) {
  const state=await store.getState(db,userId);
  if(atDailyCap(state,nowMs))return null;
  const job=await ensureQueuedReport(db,userId,nowMs,state);
  if(job)return job;
  const rows=await db('rpc/puzzle_pending_report',{method:'POST',body:JSON.stringify({p_owner:userId})});
  const reportId=rows?.[0]?.report_id;
  if(!reportId)return null;
  try {return await queueSavedReport(db,userId,reportId,nowMs);}
  catch(e) {
    if(!(e instanceof SourceError))throw e;
    // A malformed old report must not block all subsequent valid reports.
    await store.createReportJob(db,userId,{source:'dna-report',reportId,limit:0},'failed',e.code);
    return null;
  }
}
