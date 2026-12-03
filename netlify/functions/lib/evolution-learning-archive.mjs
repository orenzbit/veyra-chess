// Private append-only learning archive; separate from the bounded working snapshot.
import { supabaseRequest } from '../_lib.mjs';
export const ARCHIVE_TABLE = 'user_evolution_learning_games';
const PAGE_SIZE = 20;
const validFingerprint = value => typeof value === 'string' && value.length > 0 && value.length <= 256 && !/[\u0000-\u001f]/.test(value);
const scoped = userId => ARCHIVE_TABLE + '?user_id=eq.' + encodeURIComponent(userId);
const validGame = g => g && typeof g === 'object' && validFingerprint(g.fingerprint) && typeof g.pgn === 'string' && g.pgn.trim().length > 10 && ['white','black'].includes(g.playerColor);
export async function appendLearningGames(userId, games, db = supabaseRequest) {
  if (!Array.isArray(games) || games.length < 1 || games.length > PAGE_SIZE || !games.every(validGame)) throw new TypeError('invalid_learning_games');
  const rows = [...new Map(games.map(game=>[game.fingerprint,{user_id:userId,fingerprint:game.fingerprint,game_json:game}])).values()];
  await db(ARCHIVE_TABLE+'?on_conflict=user_id,fingerprint',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify(rows)});
  return rows.length;
}
export async function readLearningPage(userId, after, db = supabaseRequest) {
  if (after && !validFingerprint(after)) throw new TypeError('invalid_cursor');
  const query = scoped(userId)+'&select=fingerprint,game_json&order=fingerprint.asc&limit='+PAGE_SIZE+
    (after?'&fingerprint=gt.'+encodeURIComponent(after):'');
  const rows = await db(query);
  if (!Array.isArray(rows)) throw Error('archive_read_failed');
  return {games:rows.map(r=>r.game_json),next:rows.length===PAGE_SIZE?rows.at(-1).fingerprint:null};
}
export async function readLearningGamesByRefs(userId, refs, db = supabaseRequest) {
  if (!Array.isArray(refs) || refs.length < 1 || refs.length > 60 || !refs.every(validFingerprint)) throw new TypeError('invalid_learning_refs');
  const found = await lookupLearningRefs(userId, refs, true, db, false);
  return refs.map(ref => found.get(ref) || null);
}
async function lookupLearningRefs(userId,refs,includeGame,db,requireAll=true) {
  if (refs.length>60 || !refs.every(validFingerprint) || new Set(refs).size!==refs.length) throw new TypeError('invalid_learning_refs');
  const found=new Map();
  for(let i=0;i<refs.length;i+=PAGE_SIZE){
    const keys=refs.slice(i,i+PAGE_SIZE);
    // PostgREST in() quoted literals, escaped before URL encoding.
    const list='('+keys.map(k=>'"'+k.replaceAll('\\','\\\\').replaceAll('"','\\"')+'"').join(',')+')';
    const fields=includeGame?'fingerprint,game_json':'fingerprint';
    const rows=await db(scoped(userId)+'&select='+fields+'&fingerprint=in.'+encodeURIComponent(list)+'&limit='+keys.length);
    for(const row of rows||[])found.set(row.fingerprint,row.game_json || true);
  }
  if(requireAll && refs.some(k=>!found.has(k)))throw Error('learning_archive_incomplete');
  return found;
}
export async function assertLearningRefs(userId,refs,db=supabaseRequest) {
  await lookupLearningRefs(userId,refs,false,db);
}
export async function hydrateLearningState(userId,state,db=supabaseRequest) {
  if(!state || !Array.isArray(state.learningGameRefs))return state;
  const refs=state.learningGameRefs;
  const found=await lookupLearningRefs(userId,refs,true,db);
  const learnedGames=refs.map(k=>{
    const g=found.get(k);
    // Preserve the existing compact recent-game view; full analysis stays in the archive.
    if (!validGame(g)) throw Error('invalid_archived_game');
    return {id:g.id,fingerprint:g.fingerprint,pgn:g.pgn,date:g.date,playedAt:g.playedAt,playerColor:g.playerColor,result:g.result,userRating:g.userRating??null,timeClass:g.timeClass,source:g.source,analysis:g.analysis?{summary:g.analysis.summary}:undefined};
  });
  const personalBot={...state.personalBot};
  if(state.activeCandidateAlias===true)personalBot.candidate=personalBot.active;
  if(state.blockedCandidateAlias===true)personalBot.candidate=personalBot.blockedCandidate;
  return {...state,learnedGames,personalBot};
}
