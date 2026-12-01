import { fetchArchiveList, requestWithRetry, monthArchiveUrl, parseMonth } from '../fetch-oren-month.mjs';
import { stableCourseGameId } from '../../dist/src/course-game-identity.js';
import { importBatch, israelMonth, nextMonth } from './games.mjs';

// Refresh open/recent UTC archives and discover missed archives after downtime.
// URLs are reconstructed from a validated month and the single configured account.
export async function collect(db,now,deps={}) {
  const archives=await fetchArchiveList(deps);
  if (!archives) throw Error('לא נמצא ארכיון לחשבון אורן');
  const current=new Date(now).toISOString().slice(0,7);
  let loadedHistorical=0;
  for(const url of [...new Set(archives)].sort()){
    const match=/^https:\/\/api\.chess\.com\/pub\/player\/orenzbit\/games\/(\d{4})\/(\d{2})$/.exec(url);
    if(!match) continue;
    const month=match[1]+'-'+match[2];
    if(month>current) continue;
    if(nextMonth(month)<current && db.prepare('SELECT 1 FROM fetched WHERE month=?').get(month)) continue;
    const historical=nextMonth(month)<current;
    if(historical && loadedHistorical >= (deps.maxHistorical ?? Infinity)) return {pending:true};
    if(historical) loadedHistorical++;
    const response=await requestWithRetry(monthArchiveUrl(parseMonth(month)),deps);
    if(!response.ok) throw Error('קריאת חודש '+month+' נכשלה ('+response.status+')');
    const {games}=await response.json();
    if(!Array.isArray(games)) throw Error('תשובת ארכיון לא תקינה');
    const pgn=[], metadata=new Map();
    for(const game of games){
      if(game.rules!=='chess' || !game.pgn || !(game.end_time*1000<=new Date(now).getTime())) continue;
      pgn.push(game.pgn);
      const side=[game.white,game.black].find(s=>s?.username?.toLowerCase()==='orenzbit');
      if(game.rated===true && Number.isFinite(side?.rating) && typeof game.time_class==='string'){
        metadata.set(stableCourseGameId({pgn:game.pgn}),{speed:game.time_class,value:side.rating,month:israelMonth(game.end_time*1000)});
      }
    }
    if(pgn.length) importBatch(db,pgn.join('\n\n'),metadata);
    if(nextMonth(month)<current) db.prepare('INSERT OR IGNORE INTO fetched VALUES (?)').run(month);
  }
  return {pending:false};
}
