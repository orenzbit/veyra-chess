import { DAY, histories, forecast } from './rating-trend.js';
import { Owl } from './owl.js';
const h=React.createElement;
export function Drawer({en,go,learn,page}:any){
  const dialog=React.useRef(null);
  const t=(he,enText)=>en?enText:he;
  const icon=h('svg',{width:22,height:22,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.6},
    h('rect',{x:2,y:4,width:20,height:16,rx:3}),h('path',{d:'M9 4v16'}));
  const groups=[
    [t('ניתוח','Review'),['archive','ארכיון','Archive'],['review','לוח וניתוח','Board & review'],['dna','סקירת DNA','Chess DNA'],['analyze-yourself','נתח את זה בעצמך','Analyze it yourself']],
    [t('משחק','Play'),['bots','בוטים','Bots'],['legends','אגדות','Legends'],['blindfold','ראיית וריאנטים','Visualisation'],['clock','שעון','Clock']],
    [t('אימון','Train'),['puzzles','פאזלים','Puzzles'],['courses','קורסים','Courses'],['openings','פתיחות','Openings'],['adaptive','Adaptive','Adaptive'],...(learn?[['learn','למידה','Learn']]:[])],
    [t('התקדמות','Progress'),['daily-streak','רצף יומי','Daily streak'],['stats','סטטיסטיקות','Statistics']],
    [t('כלים והגדרות','Tools & settings'),['windows','Windows','Windows'],['account','חשבון','Account']]
  ];
  const item=([key,he,eng])=>h('button',{key,'aria-current':key===page?'page':undefined,'data-menu-page':key,
    onClick:()=>{dialog.current.close();go(key)}},t(he,eng));
  const label=t('תפריט','Menu');
  return h(React.Fragment,null,h('button',{className:'vc-toggle','aria-label':label,'aria-haspopup':'dialog',onClick:()=>dialog.current.showModal()},icon),
    h('dialog',{ref:dialog,className:'vc-menu',dir:en?'ltr':'rtl','aria-label':label,onClick:e=>{if(e.target===dialog.current)dialog.current.close()}},
      h('nav',null,h('button',{'aria-label':t('סגירה','Close'),onClick:()=>dialog.current.close()},icon),
      item(['home','בית','Home']),...groups.map(([title,...items])=>h('details',{key:title,open:items.some(i=>i[0]===page)||title===groups[0][0]},
        h('summary',null,title),...items.map(item))))));
}
function read(key){
  try{return JSON.parse(localStorage.getItem(key)||'null')||{}}catch{return {}}
}
function Goal({points,id,en}:any){
  const t=(he,eng)=>en?eng:he;
  const [record,set]=React.useState(()=>read(id));
  const [edit,toggle]=React.useState(false);
  const [error,warn]=React.useState(false);
  const goal=Number(record.goal)||0, current=points[points.length-1].rating;
  const due=!record.next||Date.now()>=record.next;
  function save(value,days){
    const data={goal:value,next:Date.now()+days*DAY};
    try{localStorage.setItem(id,JSON.stringify(data));warn(false)}catch{warn(true)}
    set(data);toggle(false);
  }
  const ratings=points.map(p=>p.rating);
  const min=Math.min(...ratings,goal||current)-10,max=Math.max(...ratings,goal||current)+10;
  const y=r=>12+116*(max-r)/(max-min);
  const x=p=>points.length===1?300:12+576*(p.time-points[0].time)/(points[points.length-1].time-points[0].time);
  const days=forecast(points,goal);
  const date=p=>new Date(p.time).toLocaleDateString(en?'en-US':'he-IL',{day:'numeric',month:'short'});
  const delta=current-ratings[0];
  return h('div',null,
    h('div',{className:'vc-values'},h('strong',null,current),h('b',{dir:'ltr'},(delta>0?'+':'')+delta),
      goal>0&&h('span',null,t('יעד ','Goal ')+goal+' · '+Math.max(0,goal-current)+t(' נקודות ליעד',' to go'))),
    h('svg',{viewBox:'0 0 600 140',className:'vc-chart',role:'img','aria-label':t('דירוג לפי יום משחק','Daily rating')},
      ...[12,70,128].map(v=>h('path',{key:v,d:'M0 '+v+'h600',stroke:'#3b3228'})),
      goal>0&&h('path',{d:'M0 '+y(goal)+'h600',stroke:'#a9cd74',strokeDasharray:'6 4',strokeWidth:2}),
      h('polyline',{fill:'none',stroke:'#ffa24e',strokeWidth:3,points:points.map(p=>x(p)+','+y(p.rating)).join(' ')}),
      ...points.map(p=>h('circle',{key:p.time,cx:x(p),cy:y(p.rating),r:4,fill:'#ffb467'},h('title',null,date(p)+' · '+p.rating)))),
    h('div',{className:'vc-axis',dir:'ltr'},h('span',null,date(points[0])+' · '+ratings[0]),h('span',null,date(points[points.length-1])+' · '+current)),
    goal>0&&h('p',null,days===0?t('הגעת ליעד!','Goal reached!'):days===null?t('לתחזית דרושים לפחות 5 ימי משחק לאורך שבועיים, נתונים עדכניים ומגמת עלייה.','Estimate needs five playing days over two weeks, recent data and an upward trend.'):
      days>365?t('בקצב הנוכחי ההערכה היא מעל שנה.','Over a year at this pace.'):t('אם הקצב יישמר, ההערכה היא כ־','At this pace, roughly ')+days+t(' ימים ליעד.',' days to goal.')),
    edit||due?h('form',{onSubmit:e=>{e.preventDefault();save(Number(e.currentTarget.elements.rating.value),30)}},
      h('label',null,t('לאיזה דירוג נגיע יחד?','What rating should we aim for?'),h('input',{name:'rating',type:'number',required:true,min:1,max:4000,defaultValue:goal||'',placeholder:String(current+100)})),
      h('button',{className:'vc-save'},t('שמירת יעד','Save goal')),
      h('button',{type:'button',onClick:()=>due?save(goal,7):toggle(false)},due?t('בעוד שבוע','In a week'):t('ביטול','Cancel'))):
      h('button',{onClick:()=>toggle(true)},t('עריכת יעד','Edit goal')),
    error&&h('p',{role:'alert'},t('השמירה במכשיר נכשלה','Could not save on device')));
}
export function Progress({games,provider,name,owner,en,archive}:any){
  const series=histories(games,provider,name);
  const id=JSON.stringify(['veyra.goal.v1',owner,provider,name.toLowerCase()]);
  const [choice,choose]=React.useState(()=>read(id).mode);
  const mode=series.has(choice)?choice:[...series.keys()][0];
  return h('section',{className:'yd vc-progress'},
    h('div',{className:'vc-title'},h(Owl,{kind:'best'}),h('h2',null,en?'Your rating goal':'הדרך ליעד שלך'),
    mode&&h('select',{'aria-label':en?'Time class':'קצב משחק',value:mode,onChange:e=>{choose(e.target.value);try{localStorage.setItem(id,JSON.stringify({mode:e.target.value}))}catch{}}},
    ...[...series.keys()].map(m=>h('option',{key:m,value:m},m)))),
    mode?h(React.Fragment,null,h('small',null,name+' · '+(provider==='chesscom'?'Chess.com':'Lichess')+(en?' · Last 90 days in archive':' · עד 90 ימים מהארכיון')),
      h(Goal,{points:series.get(mode),id:id+mode,key:id+mode,en})):
      h('button',{onClick:archive},en?'Load rated games from archive':'טען משחקים עם דירוג מהארכיון'));
}
