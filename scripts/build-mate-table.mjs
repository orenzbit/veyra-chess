// Exact DTM by attractor layers for KQK and KRK, normalized to the strong side.
// No castling, pawns or prior repetition. Capturing the heavy piece draws.
// 0 in the attack table means no forced mate within five moves (or invalid).
import {writeFileSync} from 'node:fs';
const squares=Array.from({length:64},(_,i)=>i);
const near=(a,b)=>Math.max(Math.abs(a%8-b%8),Math.abs((a>>3)-(b>>3)))<=1;
const king=squares.map(s=>squares.filter(t=>s!==t&&near(s,t)));
const key=(a,p,b)=>(a<<12)|(p<<6)|b;
for(const queen of [true,false]){
 const rays=squares.map(p=>squares.map(a=>squares.filter(t=>{
   if(t===p||t===a)return false;
   const dx=t%8-p%8,dy=(t>>3)-(p>>3);
   if(dx&&dy&&(!queen||Math.abs(dx)!==Math.abs(dy)))return false;
   const step=Math.sign(dx)+8*Math.sign(dy);
   for(let s=p+step;s!==t;s+=step)if(s===a)return false;
   return true;
 })));
 const attack=new Uint8Array(64**3);
 const defense=new Uint8Array(attack.length); // 1 = mated, 2 = mated on next attack, etc.
 const positions=[];
 for(const a of squares)for(const p of squares)for(const b of squares){
   if(a===p||b===p||near(a,b))continue;
   const i=key(a,p,b),check=rays[p][a].includes(b);
   const escapes=king[b].filter(t=>!near(a,t)&&!rays[p][a].includes(t));
   if(!escapes.length&&check)defense[i]=1;
   positions.push({a,p,b,i,check,escapes});
 }
 for(let n=1;n<=5;n++){
   for(const {a,p,b,i,check} of positions){
     if(attack[i]||check)continue;
     if(king[a].some(t=>t!==p&&!near(t,b)&&defense[key(t,p,b)])||
        rays[p][a].some(t=>defense[key(a,t,b)]))attack[i]=n;
   }
   for(const {a,p,b,i,escapes} of positions){
     if(!defense[i]&&escapes.length&&escapes.every(t=>t!==p&&attack[key(a,p,t)]))defense[i]=n+1;
   }
 }
 const piece=queen?'q':'r';
 console.log(piece,[1,2,3,4,5].map(n=>attack.filter(v=>v===n).length));
 writeFileSync('public/data/mate-'+piece+'.bin',attack);
}
