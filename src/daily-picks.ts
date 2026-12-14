import type { ArchivedGame } from './game-archive.js';

function localDay(d: Date) {
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
export function yesterday(now = new Date()) {
  return localDay(new Date(now.getFullYear(),now.getMonth(),now.getDate()-1,12));
}
export function dailyPicks(games: ArchivedGame[], day: string) {
  const rank = {win:3,draw:2,loss:1,unknown:0};
  const seen = new Set<string>();
  return games.filter(g=>{
    if (!g.id || !g.pgn || g.source==='demo' || !rank[g.result] || g.playerColorKnown===false ||
        !['white','black'].includes(g.playerColor) || seen.has(g.id)) return false;
    const time = Date.parse(g.playedAt || '');
    if ((Number.isFinite(time) ? localDay(new Date(time)) : g.date)!==day) return false;
    seen.add(g.id);
    return true;
  }).sort((a,b)=>rank[b.result]-rank[a.result] || (b.opponentRating||0)-(a.opponentRating||0)).slice(0,3);
}
