import { createHash } from 'node:crypto';
import { mkdirSync,renameSync,writeFileSync,rmSync,readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { israelMonth, nextMonth } from './games.mjs';
import { weaknessMilestone } from './milestones.mjs';
import { baseline, compare, train } from './quality.mjs';

export function openPrivateStore(file) {
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  // Netlify's CommonJS bundler strips the mandatory node: prefix from static SQLite imports.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=60000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS mate_games(id TEXT PRIMARY KEY,opportunity INTEGER NOT NULL,error INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS speeds(id TEXT PRIMARY KEY,speed TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ratings(id TEXT PRIMARY KEY,month TEXT NOT NULL,speed TEXT NOT NULL,value INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS fetched(month TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS imports(hash TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, split TEXT NOT NULL, month TEXT NOT NULL, time INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS runs(month TEXT PRIMARY KEY, status TEXT NOT NULL, detail TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS versions(month TEXT PRIMARY KEY, model TEXT NOT NULL, digest TEXT NOT NULL, training TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  return db;
}
function specialMonth(db,month) {
  const previous = new Date(month+'-01T12:00:00Z');
  previous.setUTCMonth(previous.getUTCMonth()-1);
  const prior = previous.toISOString().slice(0,7);
  const query=db.prepare("SELECT r.value FROM ratings r JOIN games g ON r.id=g.id WHERE g.split='train' AND r.month=? AND r.speed=? ORDER BY r.value");
  const median=rows=>(rows[(rows.length-1)>>1].value+rows[rows.length>>1].value)/2;
  for (const speed of ['blitz','rapid','bullet','classical']) {
    const a=query.all(prior,speed), b=query.all(month,speed);
    if(a.length<20 || b.length<20) continue;
    const gain=median(b)-median(a);
    if(gain>=100) return {speed,gain,before:a.length,after:b.length};
  }
  return weaknessMilestone(db,prior,month);
}
export function readArchive(db,month) {
  const row = db.prepare('SELECT model,digest FROM versions WHERE month=?').get(month);
  if (!row) return null;
  if (createHash('sha256').update(row.model).digest('hex')!==row.digest) throw Error('פגם בקובץ הגרסה');
  return JSON.parse(row.model);
}
function showProgress(db,month,row) {
  const file=db.location()+'.progress';
  writeFileSync(file+'.next',JSON.stringify({pid:process.pid,month,updated:Date.now(),fen:row.fen,san:row.san,phase:row.phase}),{mode:0o600});
  renameSync(file+'.next',file);
}
export function readProgress(file) {
  try {
    const row=JSON.parse(readFileSync(file+'.progress','utf8'));
    if (Date.now()-row.updated>600000) return null;
    process.kill(row.pid,0);
    return {month:row.month,fen:row.fen,san:row.san,phase:row.phase};
  } catch {return null;}
}
export function buildMonth({month,training,validation,active,onProgress}) {
  // Permanent calibration subgroup. A game cannot later move from calibration to the promotion gate.
  const calibration = [], gate = [];
  for (const game of validation) {
    const bucket = createHash('sha256').update('monthly-calibration-v1:'+game.id).digest()[0];
    (bucket<51 ? calibration : gate).push(game);
  }
  const long = train(training,month,90,onProgress);
  let candidate = long;
  if (calibration.length) {
    const short = train(training,month,30,onProgress);
    const tuning=compare(long,short,calibration).groups.all;
    if (tuning.candidate>tuning.active) candidate=short;
  }
  const report = compare(active || baseline(),candidate,gate);
  const n = report.groups.all.n;
  Object.assign(candidate.holdout,{trainingGames:training.length,holdoutGames:gate.length,positionsTested:n,
    top1Hits:report.totals.b1,top3Hits:report.totals.b3,top1Accuracy:100*report.totals.b1/(n||1),top3Accuracy:100*report.totals.b3/(n||1)});
  const example=training.at(-1).decisions[0];
  return {candidate,report,detail:{halfLifeDays:candidate.halfLifeDays,calibrationGames:calibration.length,example:{fen:example.fen,san:example.san,phase:example.phase}}};
}
// Each completed month is committed separately. A competing tick re-reads the cursor under the write lock.
function* monthlyBuilds(db,{now=new Date(),start,build=buildMonth,beforeCommit,maxMonths=Infinity,onProgress}={}) {
  if (start && !/^\d{4}-(0[1-9]|1[0-2])$/.test(start)) throw Error('invalid start month');
  const current=israelMonth(now), results=[];
  const save=db.prepare('INSERT OR REPLACE INTO runs VALUES (?,?,?)');
  while (results.length<maxMonths) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const first=db.prepare("SELECT value FROM settings WHERE key='start'").get()?.value ||
        start || db.prepare('SELECT min(month) AS first FROM games').get().first;
      if (first) db.prepare("INSERT OR IGNORE INTO settings VALUES ('start',?)").run(first);
      const last=db.prepare("SELECT max(month) AS month FROM runs WHERE status!='failed'").get().month;
      const month=last ? nextMonth(last) : first;
      if (!month || month>=current) { db.exec('COMMIT'); break; }
      const latest=db.prepare('SELECT month,training FROM versions ORDER BY month DESC LIMIT 1').get();
      const used=new Set(latest ? JSON.parse(latest.training) : []);
      const rows=db.prepare('SELECT id,time,split,data FROM games WHERE month<=? ORDER BY time,id').all(month);
      const training=[],validation=[];
      for (const row of rows) (row.split==='train'?training:validation).push({id:row.id,time:row.time,...JSON.parse(row.data)});
      const fresh=training.filter(g=>!used.has(g.id)).length;
      let status='insufficient',detail={newGames:fresh,training:training.length,validation:validation.length};
      if (fresh>=20) {
        db.exec('SAVEPOINT publish');
        try {
          const firstDecision=training[0]?.decisions[0];
          if (firstDecision) yield {month,fen:firstDecision.fen,san:firstDecision.san,phase:firstDecision.phase};
          const result=build({month,training,validation,active:latest?readArchive(db,latest.month):null,onProgress:row=>{showProgress(db,month,row);onProgress?.(month,row);}});
          Object.assign(detail,result.detail,{report:result.report});
          status=result.report.approved?'approved':'rejected';
          if (status==='approved') {
            detail.special=specialMonth(db,month);
            const model=JSON.stringify(result.candidate);
            const digest=createHash('sha256').update(model).digest('hex');
            db.prepare('INSERT INTO versions VALUES (?,?,?,?)').run(month,model,digest,JSON.stringify(training.map(g=>g.id)));
            beforeCommit?.();
          }
          db.exec('RELEASE publish');
        } catch (error) {
          db.exec('ROLLBACK TO publish; RELEASE publish');
          status='failed'; detail={newGames:fresh,message:'בניית הבוט נכשלה',reason:error.message};
        } finally { rmSync(db.location()+'.progress',{force:true}); }
      } else detail.message='נדרשים עוד '+(20-fresh)+' משחקי אימון';
      save.run(month,status,JSON.stringify(detail));
      db.exec('COMMIT');
      results.push({month,status,detail});
      if (status==='failed') break;
    } catch(error) {db.exec('ROLLBACK');throw error;}
  }
  return results;
}

export function tick(db,options) {
  const months=monthlyBuilds(db,options);
  let step=months.next();
  while (!step.done) step=months.next();
  return step.value;
}

export async function tickWithSiteProgress(db,options,publish) {
  const months=monthlyBuilds(db,options);
  let step=months.next();
  while (!step.done) {
    // Make the real training position visible before CPU-bound analysis starts.
    // An unavailable progress display must not invalidate an otherwise sound candidate.
    await publish(step.value).catch(()=>{});
    step=months.next();
  }
  return step.value;
}
