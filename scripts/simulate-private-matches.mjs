import fs from 'node:fs';
import path from 'node:path';
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';
import { chooseAdaptiveBotMove } from '../dist/src/past-you-bot.js';
const dir = process.env.VEYRA_SIMULATION_DIR || 'artifacts/private-bot';
const versions = JSON.parse(fs.readFileSync(path.join(dir,'private-snapshots.json'),'utf8'));
const earlier=versions[0], later=versions.at(-1);
const openings=[[],['e4','e5'],['d4','d5'],['Nf3','Nf6']];
const outcomes={wins:0,losses:0,draws:0,unfinished:0}, positions=[];
for(const [i,opening] of openings.entries()){
 for(const laterWhite of [true,false]){
  const board=new Chess();let seed=168+i;
  const rng=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  opening.forEach(m=>board.move(m));let plies=0;
  while(plies<120 && !board.isGameOver()){
   const bot=(board.turn()==='w')===laterWhite?later:earlier;
   const move=chooseAdaptiveBotMove(board.fen(),bot,Chess,rng);
   if(!move)throw Error('missing legal reply');board.move(move);plies++;
  }
  if(board.isCheckmate())outcomes[(board.turn()==='b')===laterWhite?'wins':'losses']++;
  else if(board.isGameOver())outcomes.draws++;else outcomes.unfinished++;
  positions.push(plies);
 }
}
const result={earlier:earlier.version,later:later.version,games:positions.length,cap:120,outcomes,plies:positions};
console.log(JSON.stringify(result));fs.writeFileSync(path.join(dir,'match-results.json'),JSON.stringify(result));
