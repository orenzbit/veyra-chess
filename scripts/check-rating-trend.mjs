import assert from 'node:assert/strict';
import { DAY, forecast, histories } from '../dist/src/rating-trend.js';
const now=Date.UTC(2026,11,1);
const games=Array.from({length:6},(_,i)=>({
  source:'chesscom',timeClass:'rapid',userRating:500+i*10,playerColor:'white',
  pgn:'[White "Test"]',playedAt:new Date(now-(5-i)*4*DAY).toISOString()
}));
const first=games[0];
const data=histories([...games,{...first,timeClass:'bullet'}, {...first,source:'demo'},
  {...first,source:'lichess'}, {...first,pgn:'[White "Other"]'}, {...first,userRating:null},
  {...first,playedAt:new Date(now-120*DAY).toISOString()}],'chesscom','test',now);
const trend=data.get('rapid');
assert.equal(trend.length,6);
assert.equal(data.get('bullet').length,1);
assert.equal(histories(games,'chesscom','someone',now).size,0);
assert.equal(forecast(trend,600,now),20);
assert.equal(forecast(trend,550,now),0);
assert.equal(forecast(trend.slice(2),600,now),null);
assert.equal(forecast(trend,600,now+15*DAY),null);
assert.equal(forecast(trend.map(p=>({...p,rating:500})),600,now),null);
assert.equal(forecast(trend.map(p=>({...p,rating:1000-p.rating})),600,now),null);
assert.equal(forecast(trend.map((p,i)=>i===2?{...p,rating:900}:p),600,now),20);
console.log('10 trend checks passed');
