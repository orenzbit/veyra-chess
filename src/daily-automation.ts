// SPDX-License-Identifier: MIT
const h=React.createElement;
type Config={enabled:boolean,atTime:string,timezoneId:string};
type Decision={ply:number,playedUci:string,suggested:string,fen:string};
type Report={day:string,games:[string,Decision[]][],excluded:number,sources?:Record<string,{sourceUrl?:string}>};
type State=Config&{latestReport:Report|null,firstDay?:string};
const clock=/^([01]\d|2[0-3]):[0-5]\d$/;
const uci=/^[a-h][1-8][a-h][1-8][qrbn]?$/;
function validZone(zone:string){
 try {return !!zone&&zone.length<81&&!!new Intl.DateTimeFormat('en',{timeZone:zone})}catch{return false}
}
function validReport(r:any){
 return r&&/^\d{4}-\d\d-\d\d$/.test(r.day)&&Array.isArray(r.games)&&r.games.every((entry:any)=>
   Array.isArray(entry)&&typeof entry[0]==='string'&&Array.isArray(entry[1])&&entry[1].every((m:any)=>
    Number.isSafeInteger(m?.ply)&&m.ply>0&&uci.test(m.playedUci)&&uci.test(m.suggested)&&typeof m.fen==='string'));
}
export async function dailySettings(settings?:Config,signal?:AbortSignal):Promise<State|null>{
 if(settings?.enabled&&(!clock.test(settings.atTime)||!validZone(settings.timezoneId)))throw Error('Invalid schedule');
 const response=await fetch('/api/daily-analysis?action='+(settings?'settings':'state'),{
   credentials:'same-origin',cache:'no-store',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000),
   ...(settings?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(settings)}:{})
 });
 if(!settings&&response.status===404)return null;
 const s=await response.json();
 if(!settings&&(s?.error==='DISABLED'||response.status===401))return null;
 if(!response.ok||!s?.ok||typeof s.enabled!=='boolean'||(s.enabled&&(!clock.test(s.atTime)||!validZone(s.timezoneId)))||
   (settings&&settings.enabled!==s.enabled))throw Error('Schedule unavailable');
 return {...s,latestReport:validReport(s.latestReport)?s.latestReport:null};
}
function DailyReport({report:r,en,Chess}:{report:Report,en:boolean,Chess:any}){
 const [selected,pick]=React.useState(0);
 const text=(he:string,eng:string)=>en?eng:he;
 const rows=r.games.flatMap(([key,decisions],i)=>{
   const move=decisions.find(m=>m.playedUci!==m.suggested);
   if(!move)return [];
   try{
     const c=new Chess(move.fen);
     const san=(u:string)=>new Chess(move.fen).move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]})?.san;
     const played=san(move.playedUci),other=san(move.suggested);
     if(!played||!other)return [];
     return [{key,i,move,played,other,black:c.turn()==='b'}];
   }catch{return []}
 });
 const item=rows[selected]||rows[0];
 const ref=React.useRef(null);
 React.useEffect(()=>{
   if(!item||!ref.current)return;
   const {Chessboard,COLOR,BORDER_TYPE}=(window as any).ChessBoardLib;
   const board=new Chessboard(ref.current,{position:item.move.fen,orientation:item.black?COLOR.black:COLOR.white,
     responsive:true,assetsUrl:'/vendor/cm-chessboard/',style:{borderType:BORDER_TYPE.none,cssClass:'default',pieces:{file:'pieces/standard.svg'}}});
   return ()=>board.destroy();
 },[item?.key,item?.move.fen]);
 const url=item&&r.sources?.[item.key]?.sourceUrl;
 return h('div',{className:'schedule-report'},h('strong',null,h('bdi',{dir:'ltr'},r.day),' · ',r.games.length===1?text('משחק אחד נותח','One game reviewed'):r.games.length+text(' משחקים שנותחו',' games reviewed')),
   r.excluded>0&&h('small',null,r.excluded,' ',text('משחקים לא נכללו','games excluded')),
   item&&h('div',{className:'schedule-spot'},h('div',{ref,className:'yd-board','aria-label':text('העמדה לפני המסע','Position before the move')}),
    h('div',null,h('p',null,text('משחק ','Game '),item.i+1,' · ',text('מסע ','Move '),Math.ceil(item.move.ply/2)),
      h('p',null,text('שיחקת ','You played '),h('bdi',{dir:'ltr'},item.played),text('. בדקו גם את ','. Consider '),h('bdi',{dir:'ltr'},item.other),'.'),
      rows.length>1&&h('button',{type:'button',onClick:()=>pick((selected+1)%rows.length)},text('העמדה הבאה','Next position')),
      typeof url==='string'&&/^https:\/\/(www\.chess\.com\/game\/(live|daily)|lichess\.org)\/[A-Za-z0-9_-]+$/.test(url)&&
        h('a',{href:url,rel:'noopener noreferrer',target:'_blank'},text('למשחק המקורי','Original game')))));
}
export function DailyAutomation({en,Chess}:any){
 const [state,save]=React.useState(null as State|null);
 const [time,setTime]=React.useState('06:00'),[zone,setZone]=React.useState(()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'Asia/Jerusalem');
 const [busy,setBusy]=React.useState(false),[error,warn]=React.useState(false),[retry,reload]=React.useState(0);
 const t=(he:string,eng:string)=>en?eng:he;
 function accept(s:State|null){
   save(s);if(s?.atTime)setTime(s.atTime);if(s?.timezoneId)setZone(s.timezoneId);
 }
 React.useEffect(()=>{
   const ctrl=new AbortController();warn(false);
   dailySettings(undefined,ctrl.signal).then(s=>{if(!ctrl.signal.aborted)accept(s)})
     .catch(()=>{if(!ctrl.signal.aborted)warn(true)});
   return ()=>ctrl.abort();
 },[retry]);
 async function change(enabled:boolean){
   if(busy)return;
   setBusy(true);warn(false);
   try{accept(await dailySettings({enabled,atTime:time,timezoneId:zone}))}catch{warn(true)}finally{setBusy(false)}
 }
 if(!state&&!error)return null;
 const enabled=state?.enabled;
 const zones=Array.from(new Set([zone,'Asia/Jerusalem','UTC',...((Intl as any).supportedValuesOf?.('timeZone')||[])])) as string[];
 return h('section',{className:'auto-daily',dir:en?'ltr':'rtl'},
   state?.latestReport&&h(DailyReport,{key:state.latestReport.day,report:state.latestReport,en,Chess}),
   state&&h('details',null,h('summary',null,t('ניתוח אוטומטי','Automatic review'),' · ',enabled?
      h('bdi',{dir:'ltr'},state.atTime,' ',state.timezoneId):t('כבוי','Off')),
     h('p',null,t('ננתח בשרת את משחקי היום הקודם בחשבונות המחוברים, גם כשהאתר סגור. התוצאות יישמרו בחשבון שלך.','Review yesterday’s games from linked accounts on the server, even while the site is closed. Results are saved to your account.')),
     h('div',{className:'schedule-options'},
       h('label',null,t('שעה','Time'),h('input',{type:'time',dir:'ltr',value:time,disabled:busy,onChange:(e:any)=>setTime(e.target.value)})),
       h('label',null,t('אזור זמן','Time zone'),h('select',{dir:'ltr',value:zone,disabled:busy,onChange:(e:any)=>setZone(e.target.value)},...zones.map(z=>h('option',{key:z,value:z},z)))),
       h('button',{type:'button',disabled:busy||!clock.test(time)||(enabled&&state.atTime===time&&zone===state.timezoneId),onClick:()=>change(true)},
         enabled?t('שמירת שעה','Save schedule'):t('הפעלת ניתוח יומי','Enable daily review')),
       enabled&&h('button',{type:'button',disabled:busy,onClick:()=>change(false)},t('כיבוי','Turn off'))),
     enabled&&!state.latestReport&&h('small',null,t('עדיין אין דוח. היום הראשון לניתוח הוא ','No report yet. First day to analyse is '),h('bdi',{dir:'ltr'},state.firstDay))),
   error&&h('div',{role:'alert'},t('לא ניתן לאמת את מצב הניתוח כעת.','Unable to confirm review status.'),
     h('button',{type:'button',onClick:()=>reload(retry+1)},t('בדיקה חוזרת','Check again'))));
}
