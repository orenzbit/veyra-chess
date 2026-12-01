import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readArchive,readProgress } from './store.mjs';

export function privateMonthlyPreview(file) {
  const db=new DatabaseSync(file,{readOnly:true});
  const token=()=>randomBytes(32).toString('hex');
  let ticket=token(), session=null;
  return {
    entry:'/private-monthly/'+ticket,
    enter(path,res) {
      if (!ticket || path!=='/private-monthly/'+ticket) return false;
      ticket=null; session=token();
      res.writeHead(303,{location:'/', 'cache-control':'no-store','referrer-policy':'no-referrer','set-cookie':'veyra_private_preview='+session+'; HttpOnly; SameSite=Strict; Path=/'});
      res.end(); return true;
    },
    owner(req) {return Boolean(session && req.headers.cookie?.split(/;\s*/).includes('veyra_private_preview='+session));},
    logout() {session=null;},
    read(month) {
      if(month==='active') month=db.prepare('SELECT max(month) AS month FROM versions').get().month || 'none';
      if(month) return readArchive(db,month);
      const versions=db.prepare('SELECT month FROM versions ORDER BY month DESC').all();
      const latest=db.prepare('SELECT month,status,detail FROM runs ORDER BY month DESC LIMIT 1').get();
      const specials=db.prepare("SELECT month,detail FROM runs WHERE status='approved' ORDER BY month DESC").all()
        .map(r=>({month:r.month,reason:JSON.parse(r.detail).special})).filter(r=>r.reason);
      const lastBuild=db.prepare("SELECT month,detail FROM runs WHERE status IN ('approved','rejected') ORDER BY month DESC LIMIT 1").get();
      const trainingExample=lastBuild && JSON.parse(lastBuild.detail).example;
      return {example:trainingExample?{month:lastBuild.month,...trainingExample}:null,live:readProgress(file),versions:versions.map(r=>r.month),specials,latest:latest && {...latest,detail:JSON.parse(latest.detail)}};
    },
  };
}
