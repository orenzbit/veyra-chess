// Local account-scoped training. Never persist names, game IDs or PGNs in vision state.
export type PersonalCard={fen:string,played:string,suggested:string,side:'white'|'black',rank:number};
export type PersonalHistory=Record<string,{last:number,due:number,good:number,tries:number}>;
const move=/^[a-h][1-8][a-h][1-8][qrbn]?$/;
const grades=new Map([['blunder',4],['mistake',3],['miss',2],['inaccuracy',1]]);
const list=(v:any,n:number)=>Array.isArray(v)?v.slice(0,n):[];
const position=(c:PersonalCard)=>c.fen.split(' ').slice(0,4).join(' ');
export function validateCard(Chess:any,c:any):PersonalCard|null{
  if(!c||!['white','black'].includes(c.side)||typeof c.fen!=='string'||c.fen.length>110||
    !Number.isInteger(c.rank)||c.rank<0||c.rank>4||!move.test(c.played)||!move.test(c.suggested)||
    typeof c.played!=='string'||typeof c.suggested!=='string'||c.played===c.suggested)return null;
  try{
    const game=new Chess(c.fen);
    if(game.fen()!==c.fen||game.turn()!==c.side[0]||game.isGameOver())return null;
    const legal=game.moves({verbose:true}).map((m:any)=>m.from+m.to+(m.promotion||''));
    if(!legal.includes(c.played)||!legal.includes(c.suggested))return null;
    return {fen:c.fen,played:c.played,suggested:c.suggested,side:c.side,rank:c.rank};
  }catch{return null}
}
export function personalCards(Chess:any,user:string,local:any,remote:any):PersonalCard[]{
  if(!user||user==='guest')return [];
  const candidates:PersonalCard[]=[];
  if(local?.owner===user)for(const game of list(local.games,12)){
    if(!game||game.source==='demo'||!['white','black'].includes(game.playerColor)||
      game.playerColorKnown===false||typeof game.pgn!=='string'||game.pgn.length>32000)continue;
    const rows=list(game.moves,500).filter(r=>grades.has(r?.classification)&&Number.isInteger(r?.index));
    if(!rows.length)continue;
    try{
      const chess=new Chess();
      chess.loadPgn(game.pgn);
      const history=chess.history({verbose:true});
      for(const row of rows){
        const m=history[row.index];
        if(m?.color!==game.playerColor[0])continue;
        candidates.push({fen:m.before,played:m.from+m.to+(m.promotion||''),suggested:row.bestUci,
          side:game.playerColor,rank:grades.get(row.classification)!});
      }
    }catch{continue}
  }
  const report=remote?.ok===true&&remote.enabled===true&&remote.ownerId===user?remote.latestReport:null;
  for(const item of list(report?.games,24)){
    if(!Array.isArray(item)||typeof item[0]!=='string')continue;
    const side=report.sources?.[item[0]]?.playerColor;
    if(!['white','black'].includes(side))continue;
    for(const d of list(item[1],150)){
      if(d&&d.playedUci!==d.suggested)candidates.push({fen:d.fen,played:d.playedUci,suggested:d.suggested,side,rank:0});
    }
  }
  const seen=new Set<string>(),result:PersonalCard[]=[];
  for(const raw of candidates.sort((a,b)=>b.rank-a.rank).slice(0,96)){
    const c=validateCard(Chess,raw);
    if(c&&!seen.has(position(c))){seen.add(position(c));result.push(c)}
    if(result.length===24)break;
  }
  return result;
}
type Mode='memory'|'calc';
const id=(mode:Mode,c:PersonalCard)=>mode+' '+position(c);
export function choosePersonal(cards:PersonalCard[],history:PersonalHistory,mode:Mode,now:number){
  const priority=(c:PersonalCard)=>{
    const saved=history[id(mode,c)];
    return !saved?now:saved.due;
  };
  return [...cards].sort((a,b)=>priority(a)-priority(b)||b.rank-a.rank)[0];
}
export function recordPersonal(history:PersonalHistory,mode:Mode,c:PersonalCard,ok:boolean,now:number):PersonalHistory{
  const key=id(mode,c),prev=history[key];
  const good=ok?Math.min(4,(prev?.good||0)+1):0;
  const entry={last:now,due:now+[1,10,1440,4320,10080][good]*60000,good,tries:(prev?.tries||0)+1};
  return Object.fromEntries(Object.entries({...history,[key]:entry}).sort((a,b)=>b[1].last-a[1].last).slice(0,100));
}
export function summary(raw:string|null){
  try{
    const s=JSON.parse(raw||'null');
    if(!s||!Number.isInteger(s.tests)||s.tests<=0||!Number.isInteger(s.exact)||s.exact<0||s.exact>s.tests)return null;
    const items=Object.values(s.personalHistory||{}) as any[];
    return {tests:s.tests,exact:s.exact,personal:items.length,repeat:items.filter(i=>i?.good===0).length};
  }catch{return null}
}
