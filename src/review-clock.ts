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
