import {familyName as hebrewFamily,variantName as hebrewVariant} from './study-text.js';

import {units} from './study-flow.js';
const {createElement:h,useState,useEffect,useRef,useMemo}=React;
const pageSize=7;
const aliases:Record<string,string[]>={
  najdorf:['נאידורף','ניידורף','najdorf'], dragon:['דרקון','dragon'],
  sicilian:['סיציליאנית','sicilian'], french:['צרפתית','french'],
  italian:['איטלקית','italian'], spanish:['ספרדית','ruy lopez','ruylopez'],
  caro:['קארו','caro-kann','carokann'], london:['לונדון','london'],
  vienna:['וינה','vienna'], benoni:['בנוני','benoni'],
};
const normalize=(value:any)=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f\u2066-\u2069]/g,'')
 .toLowerCase().replace(/defence/g,'defense').replace(/\b\d+\.+/g,' ').replace(/[־–—.,:()-]/g,' ').replace(/\s+/g,' ').trim();
// Use the original catalog text in the UI. Translations are search aliases only.
export function studyName(item:{name:string}){
 return h('bdi',{dir:'ltr',lang:'en',className:'st-name'},item.name);
}
// A short SAN ending distinguishes branches even when their traditional names coincide.
function ending(line:any){
 const plies=line.moves.length;
 const first=Math.max(0,plies-3);
 return line.moves.slice(first).map(([san],i)=>{
   const n=i+first,number=Math.floor(n/2)+1;
   return (n%2===0?number+'.':i===0?number+'…':'')+san;
 }).join(' ');
}
const indexes=new WeakMap<any[],any[]>();
function indexOfCatalog(data:any[]){
 if(!indexes.has(data)){
   const entries=[];
   for(const op of data){
     const family=[hebrewFamily(op),op.name,op.id].map(normalize);
     entries.push({kind:'family',op,names:family,text:family.join(' ')});
     for(const line of units(op)){
       const names=[line.name,hebrewVariant(op,line),...(line.studyAliases||[])].map(normalize);
       const san=normalize(line.moves.map(m=>m[0]).join(' '));
       entries.push({kind:'variation',op,line,names,san,text:[...family,...names,line.eco,san].join(' ')});
     }
   }
   indexes.set(data,entries);
 }
 return indexes.get(data);
}
function results(data:any[],browse:any,q:string){
 if(!q)return browse?units(browse).map(line=>({op:browse,line})):data.map(op=>({kind:'family',op}));
 const words=Object.values(aliases).find(list=>list.some(x=>normalize(x)===q))?.map(normalize)||[q];
 const ranked=[[],[],[],[],[]];
 for(const item of indexOfCatalog(data)){
   if(browse && (item.op!==browse||!item.line))continue;
   const rank=item.names.includes(q)||item.san===q?(item.line?1:0):
     words.some(w=>item.text.includes(w))?(!item.line?2:item.line.studySource==='practice'?4:3):-1;
   if(rank>=0)ranked[rank].push(item);
 }
 return ranked.flat();
}

/** Native dialog picker for opening families and exact study variations. */
export function StudyPicker({data:catalog,chapters=[],inDepth=false,pick,exit}:any){
  const ref=useRef(null),[q,search]=useState(''),[offset,page]=useState(0),[browse,setBrowse]=useState(null as any);
  useEffect(()=>{ref.current.showModal();return ()=>ref.current?.close()},[]);
  const [mine,toggle]=useState(false),[deep,setDeep]=useState(inDepth);
  const data=deep?chapters:catalog;
  const personal=useMemo(()=>data.filter(o=>o.personal),[data]);
  const query=normalize(q.trim());
  const items=useMemo(()=>results(mine?personal:data,browse,query),[data,personal,mine,browse,query]);
  const pageItems=items.slice(offset,offset+pageSize);
  const close=()=>{setBrowse(null);exit()};
  return h('dialog',{ref,className:'st-picker',onCancel:(e:any)=>{e.preventDefault();close()},'aria-label':'בחירת פתיחה'},
    h('div',{className:'st-row'},h('h2',null,browse?studyName(browse):'בחירת פתיחה'),
      browse&&h('button',{type:'button',onClick:()=>{setBrowse(null);search('');page(0)},'aria-label':'חזרה לכל הפתיחות'},'← לכל הפתיחות'),
      h('button',{type:'button',onClick:close},'סגירה')),
    !browse&&(!!personal.length||!!chapters.length)&&h('div',{className:'st-row st-filters'},
      !!chapters.length&&h('button',{type:'button','data-pick-depth':true,'aria-pressed':deep,
        onClick:()=>{setDeep(!deep);toggle(false);page(0)}},deep?'חזרה לקווי הפתיחה':'תרגילי המשך'),
      !!personal.length&&h('span',{className:'st-origin'},h('button',{type:'button','aria-pressed':mine,onClick:()=>{toggle(!mine);page(0);search('')}},
        mine?'כל הפתיחות':'מהמשחקים שלי · '+personal.length))),
    h('input',{placeholder:browse?'חיפוש ביחידות הפתיחה':'שם, קוד פתיחה או רצף מסעים',type:'search','aria-label':'חיפוש פתיחה',value:q,onChange:(e:any)=>{search(e.target.value);page(0)}}),
    !items.length&&h('p',null,'לא נמצאה פתיחה מתאימה.'),
    ...pageItems.map((item:any,index:number)=>{
      const op=item.op,line=item.line,key=(item.kind||'line')+':'+op.id+':'+(line?.id||index);
      const extra=line?.studySource;
      const label=extra==='depth'?'Chessy':extra==='practice'?'תרגול':extra==='authored'?'קו נוסף':extra==='trap'?'מלכודת':null;
      return item.kind==='family'?h('div',{className:'st-option',key,onClick:()=>pick(op)},
        h('button',{type:'button',className:'st-option-main',onClick:(e:any)=>{e.stopPropagation();pick(op)},'data-study-family':op.id},
          studyName(op),h('small',null,op.personal&&(op.personal.provider==='lichess'?'Lichess · ':'Chess.com · '),op.color==='w'?'לבן':'שחור')),
        h('button',{type:'button',className:'st-option-browse',onClick:(e:any)=>{e.stopPropagation();setBrowse(op);search('');page(0)},'aria-label':'עיון בכל היחידות של '+op.name,title:'עיון בכל היחידות'},op.lines.length===1?'יחידה אחת':op.lines.length+' יחידות')):
        h('button',{type:'button',className:'st-option st-option-line',key,onClick:()=>pick(op,line),'data-study-variation':line.id},
          h('span',null,studyName(line),h('small',null,!browse&&studyName(op),!browse&&(line.eco||label)&&' · ',[line.eco,label].filter(Boolean).join(' · '))),h('bdi',{className:'st-san',dir:'ltr'},ending(line)))
    }),
    h('div',{className:'st-row'},items.length>0&&h('small',null,(offset+1)+'–'+(offset+pageItems.length)+' מתוך '+items.length),offset>0&&h('button',{type:'button',onClick:()=>page(Math.max(0,offset-pageSize))},'הקודם'),
      offset+pageSize<items.length&&h('button',{type:'button',onClick:()=>page(offset+pageSize)},browse?'עוד יחידות':'עוד פתיחות')));
}
