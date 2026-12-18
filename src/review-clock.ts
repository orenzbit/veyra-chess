// Keep gaps and skip side variations. Only attach clocks to confirmed main-line moves.
export function reviewClocks(pgn:string,history:any[],seconds:(s:string)=>number|null){
 const clocks=Array<string>(history.length).fill('');
 let depth=0,ply=-1,attached=false;
 const body=pgn.replace(/^\s*\[\w+\s+"[^\n]*"\s*\]\s*$/gm,'');
 for(const [token] of body.matchAll(/\{[^}]*\}|;[^\n]*|[()]|[^\s{}();]+/g)){
   if(token==='('){depth++;continue;}
   if(token===')'){depth=Math.max(0,depth-1);continue;}
   if(depth)continue;
   if(/^[{;]/.test(token)){
     const value=token.match(/\[%clk\s+(\d+(?::\d{1,2}){1,2}(?:\.\d+)?)\s*\]/i)?.[1];
     if(attached&&value&&seconds(value)!=null)clocks[ply]=value;
     continue;
   }
   const clean=(s:string)=>s.replace(/^\d+\.+/,'').replace(/\$\d+|[!?+#]/g,'').replace(/0/g,'O');
   const san=clean(token);
   if(!san||san==='...')continue;
   attached=!!history[ply+1]&&san===clean(history[ply+1].san);
   if(attached)ply++;
 }
 return {times:clocks,customStart:/^\s*\[(?:FEN\s+"[^"]+"|SetUp\s+"1")\s*\]/im.test(pgn)};
}
export function clockNote(clocks:string[],i:number,headers:any,mine:boolean|undefined,seconds:(s:string)=>number|null,customStart=false){
 const left=seconds(clocks[i]);
 if(left==null)return '';
 const tc=/^(\d+)(?:\+(\d+))?$/.exec(headers.TimeControl||'');
 const prev=i>=2?seconds(clocks[i-2]):tc&&!customStart&&!headers.FEN?Number(tc[1]):null;
 const used=tc&&prev!=null?prev+Number(tc[2]||0)-left:null;
 const who=mine===undefined?'לשחקן':mine?'לך':'ליריב';
 const tip=mine&&left>0&&left<=10?' בלחץ זמן כדאי לבדוק קודם שחים ואיומים מיידיים.':'';
 return 'אחרי המסע נשארו '+who+' '+clocks[i]+'.'+(used!=null&&used>=0?' זמן חשיבה משוער כ־'+Number(used.toFixed(2))+' שניות.':'')+tip;
}

// A clock belongs to its player. Missing samples stay unknown until the next recorded reading.
export function replayClock(times:string[],history:any[],at:number,side:string,tc:string,custom:boolean){
 for(let i=at;i>=0;i--)if(history[i]?.color===side)return times[i]||'';
 if(custom||!/^\d+(?:\+\d+)?$/.test(tc))return '';
 const n=Number(tc.split('+')[0]);
 return n>0&&Number.isSafeInteger(n)?Math.floor(n/60)+':'+String(n%60).padStart(2,'0'):'';
}

function gameKey(link:string){
 return /^https:\/\/(?:www\.)?chess\.com\/(?:game\/|analysis\/game\/)?(live|daily)\/(\d+)(?:[/?#]|$)/i.exec(link||'')?.slice(1).join('/');
}

export async function recoverClocks(archive:any,h:any,moves:any[],times:string[],parse:any,seconds:any,signal:AbortSignal){
 const key=gameKey(archive?.url)||gameKey(h.Link)||gameKey(h.Site);
 const month=/^(\d{4})[.-](0[1-9]|1[012])[.-]/.exec(archive?.date||h.EndDate||h.UTCDate||h.Date||'');
 if(!key||!month||!moves.length||!times.some(t=>!t)||![h.White,h.Black].every(n=>typeof n==='string'&&/^[\w-]{2,50}$/.test(n)))return null;
 const url='https://api.chess.com/pub/player/'+h.White.toLowerCase()+'/games/'+month[1]+'/'+month[2];
 const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
 if(!res.ok)return null;
 const data=await res.json();
 const match=Array.isArray(data.games)&&data.games.find(g=>gameKey(g.url)===key);
 if(!match?.pgn||signal.aborted)return null;
 const {c,hist}=parse(match.pgn),remote=c.getHeaders();
 if(['White','Black'].some(k=>remote[k]?.toLowerCase()!==h[k].toLowerCase())||hist.length!==moves.length||
    hist.some((m,i)=>m.before!==moves[i].before||m.san!==moves[i].san))return null;
 const fresh=reviewClocks(match.pgn,hist,seconds).times;
 return times.map((t,i)=>t||fresh[i]||'');
}

// Timing hints are presentation only. A fast move is not proof of a player's reasoning.
export function timeHint(times:string[],i:number,tc:string,custom:boolean,grade:string,seconds:any){
 const left=seconds(times[i]);
 if(left==null||left<=0||grade==='book')return '';
 if(left<=10)return 'נשארו לך עשר שניות או פחות. בדוק קודם שחים ואיומים מיידיים.';
 const control=/^(\d+)(?:\+(\d+))?$/.exec(tc);
 if(!control)return '';
 const prev=i>=2?seconds(times[i-2]):custom?null:Number(control[1]);
 if(prev==null||prev<=0)return '';
 const spent=prev+Number(control[2]||0)-left;
 if(spent<0)return '';
 if(spent<=2&&left>=60&&['mistake','miss','blunder','inaccuracy'].includes(grade))
   return 'שיחקת מהר ונשארה לך לפחות דקה. לפני מסע כזה, עצור ובדוק מה התגובה החזקה ביותר של היריב.';
 if(spent>=30&&spent>=prev*0.35&&left<=60)
   return 'הקדשת למסע הזה חלק גדול מהזמן שנותר. נסה לשמור זמן גם לתגובה הבאה.';
 return '';
}
