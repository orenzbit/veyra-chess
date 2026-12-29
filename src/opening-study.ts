import {depthChapters,focusStart,depthIdea} from './study-depth.js';
import {StudyBoard,motionMs,reducedMotion} from './study-board.js';
import {idea, cue, pieceCue} from './study-text.js';
import {initial,restore,advance,help,decisions,units,streak,type Run} from './study-flow.js';
import {StudyPicker,studyName} from './study-picker.js';
import {studyCatalog} from './study-catalog.js';
import {studyEco} from './study-eco.js';
import {withPersonalCourses} from './personal-opening-study.js';
import {HISTORICAL_BOT_EXPERTS} from './opening-bot-map.js';
import {Owl} from './owl.js';

const {createElement:h,useState,useMemo,useEffect,useRef}=React;
const phases={learn:'למידה',ready:'למידה',practice:'תרגול',hard:'המסעים הקשים ביותר',recall:'שחזור',done:'סיום'};
const prompts={learn:'שחקו לפי החץ הירוק.',ready:'',practice:'עכשיו תרגלו בלי עזרה.',hard:'חוזרים רק למסעים שדרשו עזרה.',recall:'שחזרו את הווריאנט מההתחלה.',done:''};
function read(key:string){try{return localStorage.getItem(key)}catch{return null}}
const btn=(label:any,onClick:any,cls='',props={})=>h('button',{type:'button',className:cls,onClick,...props},label);
const bar=(value:number,max:number)=>h('progress',{max,value,'aria-label':'התקדמות'});
const owl=(kind='guide')=>h('div',{className:'st-owl',inert:''},h(Owl,{kind,lang:'he'}));
function readExtras(key:string){
 try{
   const record=JSON.parse(read(key)||'{}');
   return Object.fromEntries(Object.entries(record).filter(([,v])=>typeof v==='number' && v>0 && v<=Date.now()));
 }catch{return {}}
}

export function OpeningStudy(props:any){
 const [depth,setDepth]=useState(null),[rows,setRows]=useState(null),[retry,reload]=useState(0);
 useEffect(()=>{
   const ctrl=new AbortController();
   let active=true;
   const timer=setTimeout(()=>ctrl.abort(),6000);
   const extensions=fetch('/data/study-depth.json',{signal:ctrl.signal})
     .then(res=>{if(!res.ok)throw Error();return res.json()})
     .then(json=>{if(active)setDepth(json||{})})
     .catch(()=>{if(active)setDepth({})});
   const eco=fetch('/data/study-eco.json',{signal:ctrl.signal}).then(res=>{
     if(!res.ok)throw Error();
     return res.json();
   }).then(json=>{
     if(!Array.isArray(json)||!json.length||!json.every(r=>r && typeof r.name==='string' && typeof r.eco==='string' && Array.isArray(r.moves) && r.moves.length && r.moves.every(m=>typeof m==='string' && m)))throw Error();
     if(active)setRows(json);
   }).catch(()=>{if(active)setRows([])});
   Promise.all([eco,extensions]).finally(()=>clearTimeout(timer));
   return ()=>{active=false;clearTimeout(timer);ctrl.abort()};
 },[retry]);
 const base=useMemo(()=>rows && studyEco(studyCatalog(props.data),rows),[props.data,rows]);
 const data=useMemo(()=>base && withPersonalCourses(base,props.personal),[base,props.personal]);
 const chapters=useMemo(()=>data&&depthChapters(data,depth),[data,depth]);
 if(!data||depth===null)return h('div',{className:'st-app',dir:'rtl',role:'status'},'טוענים את מסלולי הפתיחות…');
 return h(StudySession,{...props,data,chapters,original:props.data,retry:!rows.length||chapters.filter(c=>!c.personal).length<base.length?
   ()=>{setRows(null);setDepth(null);reload(retry+1)}:null});
}

function StudySession({data,chapters,original,retry,owner,Chess,done,complete,exit,library,requested,onOpened,bots,onStartBotPractice}:any){
 const root='veyra.study.v1/'+encodeURIComponent(owner)+'/';
 const [selected,select]=useState(()=>{
   if(requested&&data.some(o=>o.id===requested.course))return requested.course;
   const savedCourse=read(root+'course');
   if(savedCourse)return savedCourse;
   // Continue a previously studied repertoire when first switching to guided study.
   const latest=Object.keys(done).sort((a,b)=>done[b]-done[a])[0]?.split('/')[0];
   return latest&&original.some(o=>o.id===latest)?latest:'italian';
 });
 const [extra,saveExtra]=useState(()=>readExtras(root+'extras'));
 const [chosen,setChosen]=useState(()=>requested?.course===selected?requested.unit:read(root+'active/'+selected)),[picker,show]=useState(false);
 useEffect(()=>{if(requested){store(root+'course',selected);onOpened?.()}},[]);
 // A failed extension download should leave the original family accessible.
 // Never overwrite the saved selection while displaying a temporary fallback.
 const op=data.find(o=>o.id===selected)||chapters.find(o=>o.id===selected)||
   data.find(o=>'depth-'+o.id===selected)||data[0];
 const depth=chapters.find(c=>c.depthOf===op.id);
 const parent=data.find(c=>c.id===op.depthOf);
 const libraryCourse=original.find(o=>o.id===(op.depthOf||op.id));
 const lines=useMemo(()=>units(op),[op]);
 const finished=(l:any)=>!!(l.studySource?extra:done)[op.id+'/'+l.id];
 const current=lines.findIndex(l=>!finished(l));
 const chosenIndex=chosen?lines.findIndex(l=>l.id===chosen):-1;
 const index=chosenIndex>=0?chosenIndex:current<0?0:current;
 const line=lines[index],key=root+op.id+'/'+line.id+'/'+line.moves.map(m=>m[0]).join('.');
 const steps=useMemo(()=>{
   try{return decisions(Chess,op,line)}
   catch(e){if(!op.personal&&!op.depthOf)throw e;return []}
 },[op,line]);
 const [run,setRun]=useState(null as Run|null);
 const [busy,lock]=useState(null),[flash,signal]=useState(false),[bad,warn]=useState(false);
 const [reveal,showFix]=useState(false);
 const phase=run?.phase,card=!run||phase==='ready'||phase==='done';
 const focus=focusStart(line),offset=phase==='learn'||phase==='practice'?focus:0;
 const step=steps[run?.index??focus],black=(line.studyColor||op.color)==='b';
 const saved=restore(read(key),steps.length);
 const count=lines.filter(finished).length;
 const width=5,first=Math.floor(index/width)*width;
 const [map,setMap]=useState(null);
 const start=map??first;
 const dates=[...Object.values(done),...Object.values(extra)] as number[];
 const days=streak(dates);
 function store(k:string,v:string|null){
   try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch{warn(true)}
 }
 function commit(s:Run){
   setRun(s);
   if(s.phase==='done'){
     store(key,null);store(root+'active/'+op.id,null);
     if(!line.studySource)complete(original.find(o=>o.id===op.id),line);
     else {
       const updated={...extra,...readExtras(root+'extras'),[op.id+'/'+line.id]:Date.now()};
       saveExtra(updated);store(root+'extras',JSON.stringify(updated));
     }
   }
   else store(key,JSON.stringify(s));
 }
 function open(i:number|null,course=op){
   window.scrollTo(0,0);
   const id=i===null?read(root+'active/'+course.id):units(course)[i]?.id;
   setChosen(id);setRun(null);lock(null);setMap(null);signal(false);showFix(false);
 }
 useEffect(()=>{
   if(!run?.wrong)return;
   const timer=setTimeout(()=>showFix(true),800);
   return ()=>clearTimeout(timer);
 },[run]);
 useEffect(()=>{
   if(!busy)return;
   const t=setTimeout(()=>{
     if(!busy.reply&&step.reply&&phase!=='hard'){lock({reply:true,ms:motionMs.reply});return}
     lock(null);showFix(false);
     const next=advance(run,steps.length,focus);
     signal(next.phase!==phase || phase==='hard');
     commit(next);
   },reducedMotion()?0:busy.ms+18);
   return ()=>clearTimeout(t);
 },[busy]);
 function move(uci:string,drop?:number[]){
   if(card||busy)return false;
   signal(false);
   if(uci!==step.uci){showFix(false);commit(help(run,uci));return false}
   lock({reply:false,drop,ms:drop?motionMs.drop:motionMs.tap});
   return true;
 }
 function choose(course:any,l?:any){
   store(root+'course',course.id);select(course.id);
   open(l?units(course).indexOf(l):null,course);show(false);
 }
 if(steps.length<=focus)return h('main',{className:'st-app',dir:'rtl'},h('p',null,'הקו השמור אינו תקין.'),btn('לפתיחות',()=>choose(parent||data[0])));
 const record=line.personal||op.personal;
 const expert=record?.mentor&&HISTORICAL_BOT_EXPERTS[record.mentor.id];
 const canTrain=expert&&bots?.some(b=>b.id===expert.botId);
 const related=op.personal&&data.find(o=>o.id===op.family);
 function begin(){
   window.scrollTo(0,0);
   setChosen(line.id);store(root+'active/'+op.id,line.id);setMap(null);signal(true);
   commit(saved||initial(focus));
 }
 const fen=busy?(busy.reply?step.reply.after:step.after):step.fen;
 const arrow=card||busy?'':run.wrong?(reveal?step.uci:''):phase==='learn'||run.hint===3?step.uci:'';
 const promotion=({n:'פרש',q:'מלכה',b:'רץ',r:'צריח'} as Record<string,string>)[step.uci[4]];
 const message=card||busy?'':arrow&&promotion?'הכתירו את הרגלי ל'+promotion+'.':run.wrong?cue(Chess,step.fen,step.uci):run.hint===1?cue(Chess,step.fen,step.uci):
   run.hint===2?pieceCue(Chess,step.fen,step.uci):run.hint===3?'שחקו לפי החץ.':flash?prompts[phase]:'';
 const hintAvailable=!card&&!busy&&!run.wrong&&phase!=='learn'&&run.hint<3;
 const title=studyName(line);
 const unit=(op.depthOf?'המשך · Chessy · ':line.studySource==='practice'?'תרגיל המשך · ':line.studySource==='trap'?'מלכודת · ':'')+'יחידה '+(index+1)+' מתוך '+lines.length;
 const nextIndex=lines.findIndex((l,i)=>i>index&&!finished(l));
 const next=nextIndex<0?current:nextIndex;
 const intro=run?null:op.depthOf?depthIdea(Chess,steps[focus]):record&&!record.anchors.length?'שחזרו את המסעים מהמשחק שלכם. שם הפתיחה הגיע מהאתר בלבד.':idea(op,line);
 const overlay=!run?[title,intro,saved?'המשך':count===lines.length?'אימון חוזר':count?'המשך':'התחל אימון',begin]:
   phase==='ready'?['המסלול ברור','עכשיו תרגלו בלי עזרה.','הבנתי',()=>{signal(true);commit(advance(run,steps.length,focus))}]:
   phase==='done'?[count===lines.length?(op.depthOf?'השלמת את תרגילי ההמשך!':'השלמת את הפתיחה!'):'היחידה הושלמה!',count+' מתוך '+lines.length+' יחידות הושלמו',
     next>=0?'הבא':depth?'לתרגילי ההמשך':'בחירת פתיחה נוספת',()=>{
       if(next>=0)open(next);
       else if(depth)choose(depth);
       else {open(null);show(true)}
     }]:null;
 return h('main',{className:'st-app',dir:'rtl',lang:'he','data-study':phase||'intro','data-study-id':op.id,'data-study-line':line.id,'data-study-source':line.studySource||'repertoire'},
  h('header',{className:'st-head'},
   btn(run?'→  למפת הקורס':'→  חזרה',run?()=>open(index):exit,'st-quiet',{disabled:!!busy,'aria-label':run?'למפת הקורס':'חזרה'}),
   run?h('strong',null,studyName(op)):btn(h(React.Fragment,null,studyName(op),'  ⌄'),()=>show(true),'st-family'),
   h('span',{className:'st-days'},days===1?'יום רצוף אחד':days+' ימי רצף')),
  h('div',{className:'st-layout'},
   h('section',{className:'st-stage'},
    run&&!card&&h('div',{className:'st-strip'},
      h('div',{className:'st-row'},h('strong',null,phases[phase]),h('span',null,phase==='hard'?'נותרו '+run.hard.length:('מסע '+(run.index-offset+1)+' מתוך '+(steps.length-offset)))),
      bar(phase==='hard'?steps.length-run.hard.length:run.index-offset,steps.length-offset)),
    h('div',{className:'st-square'},
     h(StudyBoard,{Chess,fen,black,onMove:move,disabled:card||!!busy,arrow,wrong:!busy&&!reveal?run?.wrong:'',last:'',animate:busy&&{...busy,uci:busy.reply?step.reply.uci:step.uci}}),
     overlay&&h('div',{className:'st-shade'},
       h('section',{className:'st-card'+(!run&&line.name.length>45?' st-long-title':''),role:'status'},
         owl(phase==='done'?'brilliant':'guide'),
         h('small',null,phase==='done'?'✦  '+(Math.max(0,100-run.cost))+' נקודות  ✦':unit),
         h('h1',null,overlay[0]),h('p',null,overlay[1]),
         phase==='done'&&bar(count,lines.length),
         btn(overlay[2],overlay[3],'st-primary',{'data-study-go':true})))),
    !card&&h('div',{className:'st-foot'},
      h('div',{className:'st-msg','aria-live':'polite'},message&&owl(),message),
      hintAvailable&&btn('רמז '+(run.hint+1)+' · −1',()=>commit(help(run)),'st-hint',{'data-study-hint':true})),
    !card&&h('div',{className:'st-row st-meta'},h('span',null,unit),h('span',null,black?'משחקים בשחור':'משחקים בלבן'),h('span',null,Math.max(0,100-run.cost),' נקודות'))),
   !run&&h('aside',{className:'st-map'},
     h('small',null,'מסלול פתיחות   /   '+(black?'שחור':'לבן')),
     h('h2',null,studyName(op)),
     record&&h('div',{className:'st-from-game'},
       h('span',null,record.provider==='lichess'?'Lichess':'Chess.com',' · ',
         !record.anchors.length?'השם מהאתר בלבד. מתרגלים את המסעים שנבדקו במשחק.':
         record.transposed?'אותה עמדה בסדר מסעים אחר':'הפתיחה זוהתה גם בספרייה'),
       canTrain?btn(h(React.Fragment,null,'תרגול מול ',h('bdi',{dir:'ltr'},expert.botName),' ←'),
         ()=>onStartBotPractice({botId:expert.botId,opening:op,line,playerSide:black?'black':'white',minutes:10}),
         'st-mentor',{'data-study-mentor':expert.botId}):h('small',null,'עדיין אין התאמה מבוססת לבוט.'),
       canTrain&&h('small',null,record.mentor.plies?'ברפרטואר הבוט נמצאה התאמה אחרי '+record.mentor.plies+' חצאי מסעים.':'הבוט מתמחה במשפחת הפתיחה.')),

     h('div',{className:'st-row'},h('strong',null,'יעד · '+Math.min(width,lines.length-start)+' יחידות'),h('span',null,lines.slice(start,start+width).filter(finished).length+' הושלמו')),
     bar(lines.slice(start,start+width).filter(finished).length,Math.min(width,lines.length-start)),
     h('ol',{className:'open-list','aria-label':'יחידות הפתיחה'},...lines.slice(start,start+width).map((l,i)=>{
       const n=i+start,locked=current>=0&&n>current&&n!==index;
       return h('li',{key:l.id},btn(h(React.Fragment,null,h('b',null,finished(l)?'✓':n+1),h('span',null,studyName(l)),
         h('small',null,n===index?'כעת':finished(l)?'הושלם':locked?'בהמשך':'הבא')),()=>open(n),'st-node',
         {disabled:locked&&!finished(l),'aria-current':n===index?'step':undefined}));
     })),
     h('div',{className:'st-row'},btn('→',()=>setMap(start-width),'',{'aria-label':'הקבוצה הקודמת',disabled:start===0}),
      h('span',null,count+' מתוך '+lines.length+' יחידות בקורס'),btn('←',()=>setMap(start+width),'',{'aria-label':'הקבוצה הבאה',disabled:start+width>=lines.length})),
     depth&&btn('תרגילי המשך עם Chessy · '+depth.lines.length,()=>choose(depth),'st-depth',{'data-study-depth':true}),
     parent&&btn('חזרה לקווי הפתיחה',()=>choose(parent),'st-depth',{'data-study-parent':true}),
     related&&btn(h(React.Fragment,null,'לכל יחידות ',studyName(related)),()=>choose(related),'st-library'),
     retry&&btn('חלק מהפתיחות לא נטענו · נסו שוב',retry,'st-library'),
     btn(libraryCourse?h(React.Fragment,null,'תרגול חופשי בספרייה · ',studyName(libraryCourse)):'ספריית הקווים והתרגול החופשי',
       ()=>library(libraryCourse?.id,line.studyBase||line.id),'st-library open-item'))),
  bad&&h('div',{role:'alert'},'השמירה המקומית אינה זמינה כרגע.'),
  picker&&h(StudyPicker,{data,chapters,inDepth:!!op.depthOf,exit:()=>show(false),pick:choose}));
}
