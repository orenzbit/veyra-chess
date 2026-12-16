import type { ArchivedGame } from './game-archive.js';
export const DAY=86400000;
export function histories(games:ArchivedGame[],provider:string,name:string,now=Date.now()){
  const groups=new Map<string,Map<number,{time:number,rating:number}>>();
  for(const g of games){
    const time=Date.parse(g.playedAt||g.date), rating=g.userRating;
    const mode=g.timeClass?.toLowerCase();
    if(!name||g.source!==provider||provider==='demo'||!rating||rating<=0||!Number.isFinite(rating)||
      !mode||mode==='unknown'||g.playerColorKnown===false||!Number.isFinite(time)||time>now||now-time>90*DAY)continue;
    const player=g.pgn?.match(g.playerColor==='white'?/^\[White "([^"]+)"\]/im:/^\[Black "([^"]+)"\]/im)?.[1];
    if(!player||player.toLowerCase()!==name.toLowerCase())continue;
    if(!groups.has(mode))groups.set(mode,new Map());
    const day=Math.floor(time/DAY), days=groups.get(mode)!;
    if((days.get(day)?.time??0)<time)days.set(day,{time,rating});
  }
  return new Map([...groups].map(([key,days])=>[key,[...days.values()].sort((a,b)=>a.time-b.time)] as const));
}
export function forecast(points:{time:number,rating:number}[],goal:number,now=Date.now()){
  const last=points[points.length-1];
  if(!last||!goal)return null;
  if(last.rating>=goal)return 0;
  if(points.length<5||last.time-points[0].time<14*DAY||now-last.time>14*DAY)return null;
  // Median pairwise slope reduces the influence of one exceptional session.
  const rates=points.flatMap((p,i)=>points.slice(i+1).map(q=>(q.rating-p.rating)*DAY/(q.time-p.time))).sort((a,b)=>a-b);
  const mid=Math.floor(rates.length/2);
  const rate=(rates[mid]+rates[rates.length-1-mid])/2;
  return rate>0?Math.ceil((goal-last.rating)/rate):null;
}
