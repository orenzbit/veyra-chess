// A local hourly worker. Collection from the public Chess.com API is opt-in.
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { seedHostedMonth } from '../netlify/functions/lib/private-monthly-job.mjs';
import { collect } from './private-monthly/collect.mjs';
import { importSource } from './private-monthly/games.mjs';
import { openPrivateStore, tick } from './private-monthly/store.mjs';

const { values } = parseArgs({
  options: {
    db: { type: 'string' },
    source: { type: 'string' },
    now: { type: 'string' },
    from: { type: 'string' },
    collect: { type: 'boolean' },
    'seed-site': { type: 'boolean' },
    hourly: { type: 'boolean' },
  },
});
if (values.hourly && values.now) throw Error('--now runs one simulated tick');
if (values['seed-site'] && (values.hourly || values.collect || values.now || !values.db)) {
  throw Error('--seed-site requires an existing --db and runs once');
}
const db = openPrivateStore(resolve(values.db || 'artifacts/private-monthly/owner.sqlite'));
try {
  do {
    try {
      if (values['seed-site']) {
        await seedHostedMonth(db);
      } else {
        const now = values.now || new Date();
        if (values.collect) await collect(db, now);
        const imported = importSource(db, resolve(values.source || '.'));
        console.log(JSON.stringify({ imported }));
        for (const run of tick(db, { now, start: values.from })) {
          // Keep private positions in the owner's database.
          const { example, ...detail } = run.detail;
          console.log(JSON.stringify({ month: run.month, status: run.status, ...detail }));
          if (run.status === 'failed' && !values.hourly) process.exitCode = 1;
        }
      }
    } catch (error) {
      if (!values.hourly) throw error;
      console.error('בניית הבוט נכשלה', error.message);
    }
    if (values.hourly) await delay(3600000);
  } while (values.hourly);
} finally {
  db.close();
}
