// SPDX-License-Identifier: MIT
import {HISTORICAL_BOT_EXPERTS as experts} from './opening-bot-map.js';
import {mainline,openingSample,type GameSample,type Side} from './personal-opening-source.js';
import type {ArchiveProvider} from './game-archive.js';

type Label = {san:string,name:string,eco?:string,family?:string};
type Graph = {version:number,positions:string[],edges:Record<string,number>[],lines:Label[]};
type Sample = {moves:string,games:number,eco?:string};
type Bot = {id:string,openingsAsWhite?:Sample[],openingsAsBlack?:Sample[]};
export type PersonalOpening = {
  provider:ArchiveProvider, color:Side, name:string, eco:string, moves:string[],
  // Empty anchors mean the label is from the provider alone.
  anchors:string[], family:string, transposed:boolean, mentor?:{id:string,plies:number}
};

const norm=(s:string)=>s.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f'’]/g,'')
  .replace(/defence/g,'defense').replace(/\bvariation\b/g,'').replace(/[^a-z0-9]/g,'');
// Slugs differ from the CC0 titles. An alias alone is never sufficient:
// we must also reach the named position in the legal game.
const aliases=new Map([
  ['kingspawnopening','kingspawngame'],['queenspawnopening','queenspawngame'],
  ['kingspawnopeningkingsknight','kingsknightopening'],['alekhinesdefense','alekhinedefense'],
  ['italiangameknightattack','italiangametwoknightsdefenseknightattack']
]);
function providerTitle(name:string,moves:string[]) {
  const suffix=/ (\d+)(\.{3}|\.)[a-hKQRBNO]/.exec(name);
  const base=norm(suffix?name.slice(0,suffix.index):name);
  let required=0;
  if(suffix){
    const start=2*(Number(suffix[1])-1)+(suffix[2]==='...'?1:0);
    const tail=name.slice(suffix.index).trim().replace(/\d+\.(?:\.\.)?/g,'').split(/\s+/);
    required=start+tail.length;
    if(start<0||tail.some((san,i)=>san!==moves[start+i]))return {title:norm(name),required:0};
  }
  return {title:aliases.get(base)||base,required};
}
const position=(chess:any):string=>chess.fen().split(' ').slice(0,4).join(' ');

export function createOpeningDetector(graph:Graph,bots:Bot[],Chess:any) {
  if(graph?.version!==1 || graph.positions.length!==graph.edges.length ||
    !graph.lines.length || graph.positions[0]!==position(new Chess()))throw Error('Invalid opening index');
  const positions=new Map(graph.positions.map((fen,id)=>[fen,id]));
  const labels=new Map<number,Label[]>(), families=new Map<string,string>(), depths=new Map<string,number>();
  function follow(sans:string[]) {
    let at=0;
    return sans.map(san=>at=graph.edges[at]?.[san]);
  }
  for(const line of graph.lines) {
    const sans=line.san.split(' '), at=follow(sans).pop();
    if(at===undefined)throw Error('Incomplete opening index');
    if(!labels.has(at))labels.set(at,[]);
    labels.get(at).push(line);
    for(const key of [norm(line.name),line.eco].filter(Boolean))
      depths.set(key,Math.max(depths.get(key)||0,sans.length));
    if(line.family)families.set(norm(line.name.split(':')[0]),line.family);
  }

  // Use documented games from the side the opponent will actually play.
  const masters=bots.filter(b=>Object.hasOwnProperty.call(experts,b.id));
  const books=masters.flatMap(b=>(['w','b'] as Side[]).flatMap(side=>
    (side==='w'?b.openingsAsWhite||[]:b.openingsAsBlack||[]).filter(l=>l.games>0&&typeof l.moves==='string').map(l=>{
      const moves=mainline(l.moves);
      return {id:b.id,side,moves,nodes:follow(moves),eco:l.eco,games:l.games};
    })));
  function recommend(color:Side,moves:string[],nodes:number[],family:string,eco:string) {
    let best:{id:string,plies:number,exact:boolean,games:number};
    for(const book of books) {
      if(book.side===color)continue;
      let plies=0,same=true;
      for(let i=0;i<Math.min(moves.length,book.moves.length);i++) {
        same=same&&book.moves[i]===moves[i];
        if(same||(nodes[i]!==undefined&&book.nodes[i]===nodes[i]))plies=i+1;
      }
      if(plies<4)continue;
      const exact=!!eco&&book.eco===eco;
      if(!best||plies>best.plies||(plies===best.plies&&(exact!==best.exact?exact:book.games>best.games)))
        best={id:book.id,plies,exact,games:book.games};
    }
    if(best)return {id:best.id,plies:best.plies};
    const expert=family&&masters.find(b=>experts[b.id].openings.includes(family));
    return expert?{id:expert.id,plies:0}:undefined;
  }

  return function detect(game:GameSample):PersonalOpening|null {
    const sample=openingSample(game);
    if(!sample)return null;
    const {provider,color,eco,name}=sample;
    const {title,required}=providerTitle(name,sample.moves);
    if(name&&!title)return null;
    const limit=Math.max(12,required,(depths.get(title||eco)||0)+2);
    const moves:string[]=[],nodes:number[]=[],seen=new Set([0]);
    let at=0,chess:any,matched:Label,anchors:string[]=[],transposed=false,through=0;
    const own=color==='w'?1:2;
    for(const san of sample.moves.slice(0,limit)) {
      const known=graph.edges[at]?.[san];
      if(known!==undefined) {
        at=known;
        chess=undefined;
      } else {
        if(matched&&moves.length>=own)break;
        // Replay an unindexed gap only. Rejoin by legal rights as well as piece placement.
        try {
          if(!chess)chess=new Chess(graph.positions[at]+' 0 1');
          if(chess.move(san)?.san!==san)break;
          at=positions.get(position(chess));
        } catch {break;}
      }
      if(at!==undefined) {
        if(seen.has(at))break;
        seen.add(at);
        through=moves.length+1;
      }
      nodes.push(at);
      moves.push(san);
      const options=labels.get(at);
      if(!options)continue;
      const hits=options.filter(l=>title?norm(l.name)===title:l.eco===eco);
      if(!hits.length)continue;
      const played=moves.join(' ');
      matched=hits.find(l=>l.san===played)||hits[0];
      transposed=!hits.some(l=>l.san===played);
      anchors=[...new Set(options.map(l=>l.san))];
    }
    // A move suffix in the provider name must itself be part of the indexed route.
    if(required && matched){
      const last=nodes[required-1];
      if(last===undefined){matched=undefined;anchors=[];transposed=false;}
      else if(required>matched.san.split(' ').length)anchors=[moves.slice(0,required).join(' ')];
    }
    const actual=moves.slice(0,matched?Math.max(own,through):12);
    if(actual.length<own)return null;
    const family=matched?matched.family||families.get(norm(matched.name.split(':')[0]))||'':'';
    const code=eco||matched?.eco||'';
    return {provider,color,name:required?name:matched?.name||name||'ECO '+eco,eco:code,moves:actual,anchors,family,
      transposed,mentor:recommend(color,actual,nodes,family,code)};
  };
}
