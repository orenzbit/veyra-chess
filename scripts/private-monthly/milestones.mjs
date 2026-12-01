import { Chess } from '../../public/vendor/veyra-rules/chess-compat.js';
import { positionKeyFromFen } from '../../dist/src/past-you-bot.js';

// Fixed before comparing months: given a legal mate in one, did the player miss it?
// Stop after the first miss. Each game contributes at most one opportunity and one error.
export function mateOpportunity(decisions, cache) {
  let opportunity=false;
  for (const row of decisions) {
    if (row.san.endsWith('#')) { opportunity=true;continue; }
    const key=positionKeyFromFen(row.fen);
    if (!cache.has(key)) {
      const available=new Chess(row.fen).moves({verbose:true}).some(m=>m.san.endsWith('#'));
      cache.set(key,available);
    }
    if (cache.get(key)) return {opportunity:true,error:true};
  }
  return {opportunity,error:false};
}

export function weaknessMilestone(db,prior,month) {
  const cached=db.prepare('SELECT opportunity,error FROM mate_games WHERE id=?');
  const save=db.prepare('INSERT INTO mate_games VALUES (?,?,?)');
  const list=db.prepare("SELECT g.id,g.data FROM games g JOIN speeds s ON s.id=g.id WHERE g.month=? AND s.speed=? AND g.split='train' ORDER BY g.id");
  const positions=new Map();
  function tally(rows) {
    const count={opportunities:0,errors:0};
    for(const row of rows) {
      let game=cached.get(row.id);
      if(!game) {
        game=mateOpportunity(JSON.parse(row.data).decisions,positions);
        save.run(row.id,Number(game.opportunity),Number(game.error));
      }
      count.opportunities+=Number(game.opportunity);
      count.errors+=Number(game.error);
    }
    return count;
  }
  for(const speed of ['blitz','rapid','bullet','classical']) {
    const current=list.all(month,speed), previous=list.all(prior,speed);
    if(Math.min(current.length,previous.length)<20) continue;
    const a=tally(previous),b=tally(current);
    if(Math.min(a.opportunities,b.opportunities)<20) continue;
    const drop=100*(a.errors/a.opportunities-b.errors/b.opportunities);
    if(drop>=15-1e-9) return {kind:'missed-mate-in-one',speed,drop,before:a,after:b};
  }
  return null;
}
