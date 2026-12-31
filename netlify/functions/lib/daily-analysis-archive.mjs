// Server-side read-only adapters for linked public game archives. Provider hosts and
// URL shapes are fixed here; account state can supply only a validated username.
const safeName = value => /^[A-Za-z0-9_-]{1,100}$/.test(String(value || '')) ? String(value) : null;
const calendar = zone => new Intl.DateTimeFormat('en-CA', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function localParts(ms, zone) {
  const p=Object.fromEntries(calendar(zone).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));
  return {day:`${p.year}-${p.month}-${p.day}`,clock:`${p.hour}:${p.minute}:${p.second}`};
}
function dayBounds(day, zone) {
  if(!/^\d{4}-\d\d-\d\d$/.test(day)) throw Error('Invalid day');
  const guess=Date.parse(day+'T00:00:00Z'); if(!Number.isFinite(guess)) throw Error('Invalid day');
  const find=(target,base=guess)=>{
    let lo=base-16*3600000, hi=base+40*3600000;
    for(let i=0;i<48;i++){const mid=Math.floor((lo+hi)/2), p=localParts(mid,zone); if(p.day<target || (p.day===target&&p.clock<'00:00:00')) lo=mid+1; else hi=mid;}
    return lo;
  };
  const start=find(day);
  const nextDay=new Date(guess+86400000).toISOString().slice(0,10);
  return [start,find(nextDay,start)];
}
async function fetchText(url, headers, fetcher) {
  const parsed=new URL(url);
  if(parsed.protocol!=='https:' || !['api.chess.com','lichess.org'].includes(parsed.hostname) || parsed.port || parsed.username || parsed.password) throw Error('Unsafe provider URL');
  const response=await fetcher(parsed.href,{method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!response.ok) throw Error('Provider unavailable');
  return response;
}
function gameId(provider, game) {
  const raw=provider==='chesscom'?game.url:game.id;
  if(typeof raw!=='string' || !/^[A-Za-z0-9_-]{3,120}$/.test(provider==='chesscom'?raw.split('/').filter(Boolean).pop():raw)) return null;
  return provider==='chesscom'?raw.split('/').filter(Boolean).pop():raw;
}
function ownerGame(provider, account, game) {
  const pgn=typeof game.pgn==='string'?game.pgn:'';
  const white=provider==='chesscom'?game.white?.username:(pgn.match(/^\[White "([^"]+)"\]/m)||[])[1];
  const black=provider==='chesscom'?game.black?.username:(pgn.match(/^\[Black "([^"]+)"\]/m)||[])[1];
  const playerColor=String(white||'').toLowerCase()===account.toLowerCase()?'white':String(black||'').toLowerCase()===account.toLowerCase()?'black':null;
  const id=gameId(provider,game), when=provider==='chesscom'?Number(game.end_time)*1000:Number(game.createdAt);
  if(!id || !playerColor || !Number.isFinite(when) || typeof game.pgn!=='string' || !game.pgn.trim()) return null;
  return {source:provider,id,playedAt:new Date(when).toISOString(),playerColor,pgn,sourceUrl:provider==='chesscom'?`https://www.chess.com/game/${game.url.includes('/daily/')?'daily':'live'}/${id}`:`https://lichess.org/${id}`};
}
export async function readLinkedArchive({owner,day,zone,db,fetcher=fetch}) {
  const rows=await db('user_app_state?select=data&user_id=eq.'+encodeURIComponent(owner)+'&limit=1');
  const data=Array.isArray(rows)?rows[0]?.data:null;
  const users=data?.usernames||{}, archive=data?.archive;
  const linked=[];
  for(const provider of ['chesscom','lichess']) {
    const candidate=provider==='chesscom'?users.chesscom:users.lichess;
    const configured=archive?.provider===provider?archive.username:null;
    const account=safeName(configured||candidate);
    if(account) linked.push({provider,account});
  }
  if(!linked.length) return {owner,complete:false,games:[]};
  const [since,until]=dayBounds(day,zone), games=[];
  for(const {provider,account} of linked) {
    if(provider==='chesscom') {
      // A single local calendar day can straddle two UTC archive months.
      const months=new Set([since,until-1].map(ms=>new Date(ms).toISOString().slice(0,7).replace('-','/')));
      const index=await fetchText(`https://api.chess.com/pub/player/${encodeURIComponent(account)}/games/archives`,{'user-agent':'VeyraChessDailyReview/1.0'},fetcher);
      const archives=await index.json(); if(!Array.isArray(archives?.archives))throw Error('Incomplete archive');
      const available=new Set(archives.archives.map(url=>String(url).toLowerCase()));
      for(const month of months){
      if(!available.has(`https://api.chess.com/pub/player/${account.toLowerCase()}/games/${month}`))continue;
      const response=await fetchText(`https://api.chess.com/pub/player/${encodeURIComponent(account)}/games/${month}`,{'user-agent':'VeyraChessDailyReview/1.0'},fetcher);
      const body=await response.json(); if(!Array.isArray(body?.games)) throw Error('Incomplete archive');
      for(const raw of body.games){
        if(raw.rules&&raw.rules!=='chess')continue;
        const when=Number(raw.end_time)*1000;
        if(!Number.isFinite(when))throw Error('Invalid game time');
        if(when<since||when>=until)continue;
        const game=ownerGame(provider,account,raw);
        if(!game)throw Error('Incomplete game');
        games.push(game);
      }
      }
    } else {
      let cursor=until, complete=false;
      for(let page=0;page<24;page++){
        const url=`https://lichess.org/api/games/user/${encodeURIComponent(account)}?since=${since}&until=${cursor}&max=300&pgnInJson=true&moves=true&clocks=false&evals=false&opening=false&accuracy=false`;
        const response=await fetchText(url,{accept:'application/x-ndjson'},fetcher), text=await response.text();
        const rows=[];
        if(text.trim()) for(const line of text.trim().split(/\r?\n/)){try{rows.push(JSON.parse(line))}catch{throw Error('Incomplete archive')}}
        for(const raw of rows){
          if(raw.variant&&raw.variant!=='standard')continue;
          const game=ownerGame(provider,account,raw);
          if(!game)throw Error('Incomplete game');
          if(Date.parse(game.playedAt)>=since&&Date.parse(game.playedAt)<until)games.push(game);
        }
        if(rows.length<300){complete=true;break;}
        const timestamps=rows.map(row=>Number(row.createdAt)).filter(Number.isFinite);
        const oldest=Math.min(...timestamps); if(!Number.isFinite(oldest)||oldest>=cursor)throw Error('Incomplete archive');
        cursor=oldest;
      }
      if(!complete)throw Error('Archive page limit exceeded');
    }
  }
  return {owner,complete:true,games};
}
