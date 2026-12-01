import { chooseAdaptiveBotMove, type AdaptiveBotSnapshot } from './past-you-bot.js';

export async function chooseOrenPlusMove(fen:string, snapshot:AdaptiveBotSnapshot, Chess:any,
  analyze:(fen:string,after:string,move:any)=>Promise<any>, rng:()=>number=Math.random) {
  const preferred=chooseAdaptiveBotMove(fen,snapshot,Chess,rng);
  if(!preferred) return null;
  const board=new Chess(fen);
  board.move(preferred);
  try {
    const review=await analyze(fen,board.fen(),preferred);
    if(!['mistake','blunder','miss'].includes(review?.classification)) return preferred;
    const uci=String(review.bestUci||'');
    const better=new Chess(fen).move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci.slice(4)||undefined});
    if(better) return {from:better.from,to:better.to,promotion:better.promotion||undefined,san:better.san,source:'engine'};
  } catch { /* On engine timeout the legal style move still keeps the game playable. */ }
  return preferred;
}
