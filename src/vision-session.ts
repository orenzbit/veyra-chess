// SPDX-License-Identifier: MIT
// One snapshot per account. Serialize commits even when the UI advances rapidly.
type Store = Pick<Storage, 'getItem' | 'setItem'>;
type Exclusive = (key:string, job:()=>void)=>Promise<void>;
export function snapshot(key:string, store:Store, lock:Exclusive) {
  let version=store.getItem(key);
  let tail=Promise.resolve();
  let failure:'conflict'|'unavailable'|undefined;
  let epoch=0;
  return {
    initial:version,
    cancel(){ epoch++; },
    write(value:string) {
      const ticket=epoch;
      const task=tail.then(async()=>{
        if(ticket!==epoch) return 'cancelled';
        if(failure) return failure;
        try {
          await lock(key,()=>{
            if(ticket!==epoch) return;
            if(store.getItem(key)!==version) { failure='conflict'; return; }
            store.setItem(key,value);
            version=value;
          });
        } catch { failure='unavailable'; }
        return ticket===epoch ? failure || 'saved' : 'cancelled';
      });
      tail=task.then(()=>{});
      return task;
    }
  };
}

export type Reviews=Record<string,{level:number,due:number,last:number}>;
type Deck='memory'|'idea'|'calc';
const minutes=[1,10,1440,4320,10080];
export function record(cards:Reviews,deck:Deck,index:number,exact:boolean,now:number):Reviews {
  const id=deck+index;
  const level=exact?Math.min(4,(cards[id]?.level||0)+1):0;
  return {...cards,[id]:{level,due:now+minutes[level]*60000,last:now}};
}
// Keep manual practice available between due dates. Rotate ties in deck order.
export function choose(cards:Reviews,deck:Deck,current:number,count:number,now:number) {
  if(count<2) return 0;
  let best=Infinity, pick=(current+1)%count;
  for(let step=1;step<count;step++){
    const i=(current+step)%count;
    const card=cards[deck+i];
    // Due mistakes get a bounded advantage. Older cards eventually overtake them.
    const rank=!card ? now : card.due<=now ? card.due-(card.level===0?60000:0) : card.due;
    if(rank<best){best=rank;pick=i;}
  }
  return pick;
}
