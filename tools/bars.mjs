/**
 * Prove the daily songs.
 *
 *   node tools/bars.mjs                 every bar on its own, at every tempo
 *   node tools/bars.mjs --days 1-400    whole days, exactly as they are dealt
 *   node tools/bars.mjs --days 1-400 --write
 *                                       and find another deal for any that fail
 *
 * Bars meet on flat ground, so a bar that can be finished can be finished
 * anywhere. The days are checked all the same: walkers wander.
 */
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { BARS } from '../docs/src/levels/bars.js';
import { WORLDS, stand } from '../docs/src/levels/index.js';
import { compose, dailySong } from '../docs/src/levels/daily.js';
import { FIXED } from '../docs/src/levels/fixed.js';
import { solve, replay } from './solver.mjs';

const attempt = (level, grace) => {
  for (const [greed, budget, hold] of [[3, 30000, 14], [5, 40000, 14], [3, 60000, 8]]) {
    const res = solve(level, { greed, budget, hold, wantGrace: grace });
    if (res.ok && replay(level, res.inputs).s.won) return { ok: true, time: res.time, human: hold === 14 };
    if (!res.ok) attempt.stuck = res.stuckAt;
  }
  return { ok: false, stuck: attempt.stuck };
};

if (!isMainThread) {
  parentPort.on('message', (job) => {
    const t0 = Date.now();
    if (job.bar != null) {
      const data = { id: `bar`, title: '', world: 0, bpm: job.bpm, ...compose([BARS[job.bar]]) };
      const level = stand(data);
      const res = attempt(level, level.graces.length > 0);
      parentPort.postMessage({ ...job, ...res, ms: Date.now() - t0 });
    } else {
      let take = job.take, res;
      do { res = attempt(stand(dailySong(job.day, take)), false); } while ((!res.ok || !res.human) && job.retry && ++take < job.take + 8);
      parentPort.postMessage({ ...job, ...res, take, ms: Date.now() - t0 });
    }
  });
} else {
  const args = process.argv.slice(2);
  const range = args.includes('--days') && args[args.indexOf('--days') + 1].split('-').map(Number);
  const write = args.includes('--write');
  const jobs = [];
  if (range) for (let day = range[0]; day <= range[1]; day++) jobs.push({ day, take: FIXED[day] || 0, retry: write });
  else for (const bpm of new Set(WORLDS.map((w) => w.bpm))) BARS.forEach((_, bar) => jobs.push({ bar, bpm }));
  const total = jobs.length;
  let failed = 0, slow = 0, times = [];
  const fixed = { ...FIXED };
  await new Promise((done) => {
    let live = 0;
    for (let i = 0; i < Math.min(cpus().length, total); i++) {
      const w = new Worker(new URL(import.meta.url));
      live++;
      const next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { w.terminate(); if (--live === 0) done(); } };
      w.on('message', (r) => {
        const tag = r.bar != null ? `${BARS[r.bar].name} at ${r.bpm}` : `day ${r.day} (${dailySong(r.day, r.take).bars.join(', ')})`;
        if (!r.ok) { failed++; console.log(`  FAIL ${tag} ${JSON.stringify(r.stuck)}  ${r.ms} ms`); }
        else {
          times.push(r.time);
          if (!r.human) { slow++; console.log(`  tight ${tag}: needs fast fingers`); }
          if (r.day && r.take) { fixed[r.day] = r.take; if (r.take !== (FIXED[r.day] || 0)) console.log(`  redealt ${tag}`); }
        }
        next();
      });
      next();
    }
  });
  if (write) writeFileSync(new URL('../docs/src/levels/fixed.js', import.meta.url), `// Written by tools/bars.mjs: days whose first deal could not be finished, and\n// which deal to use instead.\nexport const FIXED = ${JSON.stringify(fixed)};\n`);
  times.sort((a, b) => a - b);
  console.log(`${total - failed} of ${total} ${range ? 'days' : 'bars'} proven, ${slow} tight; quickest ${times[0]?.toFixed(1)} s, longest ${times.at(-1)?.toFixed(1)} s`);
  process.exit(failed ? 1 : 0);
}
