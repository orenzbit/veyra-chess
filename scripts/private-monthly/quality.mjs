import { Chess } from '../../public/vendor/veyra-rules/chess-compat.js';
import { adaptiveMoveDistribution, positionKeyFromFen, buildVersionedPlayerBot } from '../../dist/src/past-you-bot.js';

export function baseline() {
  const snap = buildVersionedPlayerBot([], { id:'oren-private-baseline', name:'אורן — בסיס', version:'baseline', eraTag:'current', explicitHoldoutGames:[], ChessCtor:Chess });
  snap.styleProfile = { games:0, capturesPer100:18, checksPer100:4, castleRate:0.4, exchangeRate:5, averagePlies:50 };
  return snap;
}
export function train(games, month, halfLifeDays, onProgress) {
  const gameCount = games.length;
  if (gameCount === 0) throw new Error('אין משחקים לאימון');
  const snapshot = baseline();
  const label = new Intl.DateTimeFormat('he-IL',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
  Object.assign(snapshot,{id:'oren-private-'+month,slug:'oren-private-'+month,name:'אורן — '+label,version:month,era:label,halfLifeDays,
    selectorVersion:'weighted-style-v1', sourceLabelHe:'נבנה מ־'+games.length+' משחקי אימון', dateRange:new Date(games[0].time).toISOString().slice(0,10)+' – '+new Date(games.at(-1).time).toISOString().slice(0,10)});
  const counts = {moves:0,captures:0,checks:0,castles:0,exchanges:0,plies:0};
  const book = new Map();
  const latest = games.at(-1).time;
  for (const [index,game] of games.entries()) {
    if (index%64===0 && game.decisions.length) onProgress?.(game.decisions[0]);
    const weight = Math.pow(0.5,(latest-game.time)/(86400000*halfLifeDays));
    counts.plies += game.plies;
    for (const row of game.decisions) {
      counts.moves++;
      if (row.capture) counts.captures++;
      if (/[+#]/.test(row.san)) counts.checks++;
      if (row.san.startsWith('O-O')) counts.castles++;
      const key = positionKeyFromFen(row.fen);
      if (!book.has(key)) book.set(key,new Map());
      const entries = book.get(key);
      const e = entries.get(row.uci) || {uci:row.uci,san:row.san,count:0,weight:0};
      e.count++; e.weight += weight; entries.set(row.uci,e);
    }
  }
  if (counts.moves === 0) throw new Error('אין מהלכים לאימון');
  for (const [key, entries] of book) snapshot.positionBook[key] = [...entries.values()].sort((a,b)=>b.weight-a.weight || a.uci.localeCompare(b.uci));
  snapshot.styleProfile.games = gameCount;
  snapshot.styleProfile.capturesPer100 = 100*counts.captures/counts.moves;
  snapshot.styleProfile.checksPer100 = 100*counts.checks/counts.moves;
  snapshot.styleProfile.castleRate = counts.castles / gameCount;
  snapshot.styleProfile.averagePlies = counts.plies / gameCount;
  return snapshot;
}

function predict(snapshot, fen, cache) {
  const key = positionKeyFromFen(fen);
  if (cache.has(key)) return cache.get(key);
  const weights = adaptiveMoveDistribution(fen,snapshot,Chess);
  const total = weights.reduce((sum,e)=>sum+e.weight,0);
  const prediction = weights.map(e=>({uci:e.move.lan,p:e.weight/total})).sort((a,b)=>b.p-a.p || a.uci.localeCompare(b.uci));
  cache.set(key,prediction);
  return prediction;
}
export function compare(active, candidate, games) {
  const cacheA = new Map(), cacheB = new Map();
  const groups = Object.fromEntries(['all','opening','middle','end','novel'].map(key=>[key,{n:0,active:0,candidate:0}]));
  const totals = {a1:0,a3:0,b1:0,b3:0};
  const paired = [];
  for (const game of games) {
    let delta = 0;
    for (const row of game.decisions) {
      const a = predict(active,row.fen,cacheA), b = predict(candidate,row.fen,cacheB);
      const ia = a.findIndex(e=>e.uci===row.uci), ib = b.findIndex(e=>e.uci===row.uci);
      const pa = a[ia]?.p || 0, pb = b[ib]?.p || 0;
      totals.a1 += Number(ia===0); totals.a3 += Number(ia>=0 && ia<3);
      totals.b1 += Number(ib===0); totals.b3 += Number(ib>=0 && ib<3);
      delta += pb-pa;
      const buckets = [groups.all,groups[row.phase]];
      if (!candidate.positionBook[positionKeyFromFen(row.fen)]) buckets.push(groups.novel);
      for (const bucket of buckets) { bucket.n++; bucket.active+=pa; bucket.candidate+=pb; }
    }
    paired.push({delta,n:game.decisions.length});
  }
  const n = groups.all.n;
  const reasons=[];
  if (games.length<50 || n<500) reasons.push('אין מספיק משחקי ולידציה או החלטות');
  for (const [key,group] of Object.entries(groups)) {
    group.active=100*group.active/(group.n||1);
    group.candidate=100*group.candidate/(group.n||1);
    if (key==='all') continue;
    if (group.n<(key==='novel'?100:75)) reasons.push('חסר כיסוי: '+key);
    if (group.candidate-group.active < -2-1e-9) reasons.push('ירידה בקבוצת עמדות: '+key);
  }
  if (groups.all.candidate-groups.all.active < 1-1e-9) reasons.push('השיפור הממוצע קטן מנקודת אחוז');
  if (totals.b1<totals.a1 || totals.b3<totals.a3) reasons.push('ירידה ב־Top-1 או ב־Top-3');
  let seed=168;
  const deltas=[];
  for(let j=0;j<1000 && paired.length;j++){
    let sum=0, count=0;
    for(let i=0;i<paired.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const pick=paired[Math.floor(seed/4294967296*paired.length)];
      sum+=pick.delta; count+=pick.n;
    }
    deltas.push(100*sum/count);
  }
  deltas.sort((a,b)=>a-b);
  const ci=[deltas[24]??null,deltas[974]??null];
  if (!(ci[0]>0)) reasons.push('הגבול התחתון של רווח הסמך אינו חיובי');
  return {approved:!reasons.length,reasons,games:games.length,groups,totals,ci};
}
