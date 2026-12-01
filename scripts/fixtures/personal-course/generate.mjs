import {analyzeCourseGame} from '../../../dist/src/course-game-analysis.js';
import {courseGameSplit} from '../../../dist/src/course-game-identity.js';
import {recordCourseScan,createEmptyEvolutionState} from '../../../dist/src/evolution-store.js';
import {buildPersonalizedBotCourses} from '../../../dist/src/bot-courses.js';
import { Chess } from '../../../public/vendor/veyra-rules/chess-compat.js';
import { createEngine } from '../../../scripts/review-benchmark.mjs';
import { analyzeGameMoves, computeReviewSummary } from '../../../dist/src/review-metrics.js';
import { normalizePgnForDnaFingerprint } from '../../../dist/src/chess-dna.js';
import { createHash } from 'node:crypto';
import { mkdir,writeFile,readFile } from 'node:fs/promises';
const root = process.cwd();
const out = process.env.VEYRA_SIMULATION_DIR || 'artifacts/personal-course';
await mkdir(out,{recursive:true});
const engine = await createEngine(root);
const openingLines = new Set(JSON.parse(await readFile(root+'/public/data/openings.json','utf8')).map(x=>x.m));
let seq=0;
const analyzePosition=(fen,afterFen,mover,cachedBefore,alternatives)=>engine({id:String(++seq),fen,afterFen,mover,cachedBefore,alternatives});
const lines=[
 '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. h3 axb5 5. d3 Nf6 6. O-O d6 7. c3 Be7',
 '1. e4 e5 2. Bc4 Nf6 3. Nc3 d5 4. h3 dxc4 5. Nf3 Nc6 6. O-O Be7 7. d3 O-O',
 '1. d4 d5 2. Bf4 Nf6 3. Nc3 Nh5 4. h3 Nxf4 5. e3 Ng6 6. Nf3 c6 7. Bd3 e6',
 '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6',
 '1. e4 e5 2. Bc4 Nf6 3. Nc3 d5 4. exd5 Nxd5 5. Nxd5 Be6 6. Ne3 Bxc4 7. Nxc4 Nc6',
 '1. d4 d5 2. Nf3 Nf6 3. Bf4 e6 4. e3 Bd6 5. Bxd6 Qxd6 6. Bd3 O-O 7. O-O c5'
];
const corpus=[];
for(const moves of lines){
 const board=new Chess();
 if(board.loadPgn(moves)===false)throw Error('invalid fixture');
 const history=board.history({verbose:true});
 if(history.length!==14) throw Error('short fixture '+history.length);
 const rows=await analyzeGameMoves(history,{Chess,analyzePosition,openingLines});
 corpus.push({moves,analysis:{moves:rows,summary:computeReviewSummary(rows)}});
}
const create=(i,when,line)=>{
 const iso=when.toISOString();const date=iso.slice(0,10);const dateTag=date.replaceAll('-','.');
 const url='https://www.chess.com/game/live/'+(10000000+i);
 const pgn='[Event "Local acceptance"]\n[Site "'+url+'"]\n[Link "'+url+'"]\n[UTCDate "'+dateTag+'"]\n[UTCTime "'+iso.slice(11,19)+'"]\n[Date "'+dateTag+'"]\n[White "localcourse"]\n[Black "fixture'+i+'"]\n[Result "0-1"]\n[TimeControl "180+0"]\n[Termination "localcourse resigned"]\n\n'+line.moves+' 0-1';
 const fp=createHash('sha256').update(normalizePgnForDnaFingerprint(pgn)).digest('hex');
 const raw={url,pgn,end_time:when.getTime()/1000,time_class:'blitz',time_control:'180+0',white:{username:'localcourse',rating:1400},black:{username:'fixture'+i,rating:1410}};
 return {raw,fp,cache:{date,timeClass:'blitz',playerColor:'white',source:'chesscom',analysis:line.analysis}};
};
const games=Array.from({length:40},(_,i)=>create(i,new Date(Date.UTC(2026,9,1,10+i)),corpus[i%6]));
const later=Array.from({length:24},(_,i)=>create(100+i,new Date(Date.UTC(2026,11,1,12+i)),corpus[3+i%3]));
const base={games,later};
console.log('engine-reviewed variations',corpus.length,'positions',seq,'archive records',games.length,'follow-up records',later.length);
const convert=r=>({...r.cache,pgn:r.raw.pgn,playedAt:new Date(r.raw.end_time*1000).toISOString()});
const state=recordCourseScan(createEmptyEvolutionState('test'),base.games.map(convert),Chess);
const tag=buildPersonalizedBotCourses({evolutionState:state,ChessCtor:Chess})[0].lessons[0].weaknessTag;
const sources=base.games.slice(0,6).map(r=>({r,e:analyzeCourseGame(convert(r),Chess)}));
const clean=sources.find(x=>x.e.opportunities.includes(tag)&&!x.e.errors.includes(tag)),error=sources.find(x=>x.e.errors.includes(tag));
if(!clean||!error)throw Error('fixture cohort lacks contrasting observations');
for(const [name,total,errors] of [['better',10,1],['worse',10,8],['pending',2,0]]){
 const later=[];for(let id=20000000;later.length<total;id++){
 const sample=later.length<errors?error:clean;
 const r=structuredClone(sample.r);
 const time=new Date(Date.UTC(2026,11,2,0,later.length));
 r.raw.url='https://www.chess.com/game/live/'+id;
 r.raw.pgn=r.raw.pgn.replaceAll(sample.r.raw.url,r.raw.url).replace(/\[(Date|UTCDate) "[^"]+"\]/g,'[$1 "2026.12.02"]').replace(/\[UTCTime "[^"]+"\]/,'[UTCTime "'+time.toISOString().slice(11,19)+'"]');
 r.raw.end_time=time.getTime()/1000;r.cache.date='2026-12-02';
 if(courseGameSplit(convert(r))!=='train')continue;
 r.fp=createHash('sha256').update(normalizePgnForDnaFingerprint(r.raw.pgn)).digest('hex');later.push(r);
 }
 await writeFile(out+'/'+name+'.json',JSON.stringify({games:base.games,later}));
}
console.log('Three distinct course scenarios ready');
