/**
 * Prove every level can be finished, and record how fast.
 *
 *   node tools/solve.mjs              solve everything, write docs/src/levels/pars.js
 *   node tools/solve.mjs 2-3 4-1      just these, print only
 *   node tools/solve.mjs --graces     also prove every grace note is reachable
 *   node tools/solve.mjs --human      buttons may only change every 0.12 s: no
 *                                     level may depend on machine timing
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { TITLE } from '../docs/src/levels/title.js';
import { parseLevel } from '../docs/src/sim/level.js';
import { encodeInputs } from '../docs/src/sim/replay.js';
import { solve, replay } from './solver.mjs';

if (!isMainThread) {
  parentPort.on('message', ({ index, grace, human }) => {
    const level = index < 0 ? parseLevel(TITLE) : getLevel(index);
    const t0 = Date.now();
    let res = null;
    // Greedy first; slower and more careful if that runs dry.
    const tries = human ? [[3, 60000, 14], [5, 90000, 14], [2, 160000, 14]] : [[3, 60000, 8], [2, 160000, 8], [2.4, 260000, 6]];
    for (const [greed, budget, hold] of tries) {
      res = solve(level, { greed, budget, hold, wantGrace: grace });
      if (res.ok) break;
    }
    if (res.ok) {
      const w = replay(level, res.inputs);
      if (!w.s.won) { res.ok = false; res.replayFailed = true; }
      if (grace && w.s.graces !== (1 << level.graces.length) - 1) { res.ok = false; res.missedGrace = true; }
    }
    const inputs = res.ok ? encodeInputs(res.inputs) : null;
    parentPort.postMessage({ index, grace, ok: res.ok, time: res.time, stuckAt: res.stuckAt, expanded: res.expanded,
      exhausted: res.exhausted, replayFailed: res.replayFailed, missedGrace: res.missedGrace, inputs, ms: Date.now() - t0 });
  });
} else {
  const args = process.argv.slice(2);
  const graces = args.includes('--graces'), human = args.includes('--human');
  const only = args.filter((a) => /^\d-\d$/.test(a));
  const jobs = [];
  LEVELS.forEach((l, index) => {
    if (only.length && !only.includes(l.id)) return;
    jobs.push({ index, grace: false, human });
    if (graces && getLevel(index).graces.length) jobs.push({ index, grace: true });
  });
  if (!only.length) jobs.push({ index: -1, grace: false });
  const metaOf = (i) => (i < 0 ? TITLE : LEVELS[i]);
  const results = [];
  let failed = 0;
  await new Promise((done) => {
    let live = 0;
    for (let i = 0; i < Math.min(cpus().length, jobs.length); i++) {
      const w = new Worker(new URL(import.meta.url));
      live++;
      const next = () => {
        const j = jobs.shift();
        if (!j) { w.terminate(); if (--live === 0) done(); return; }
        w.postMessage(j);
      };
      w.on('message', (r) => {
        const l = metaOf(r.index);
        const tag = `${l.id} ${l.title}${r.grace ? ' +grace' : ''}`.padEnd(32);
        if (r.ok) console.log(`  ok   ${tag} ${r.time.toFixed(2).padStart(6)}s   ${String(r.expanded).padStart(6)} states  ${r.ms} ms`);
        else {
          failed++;
          console.log(`  FAIL ${tag} ${JSON.stringify(r.stuckAt)} ${r.exhausted ? 'search space exhausted' : 'out of budget'}${r.replayFailed ? ' REPLAY DIVERGED' : ''}${r.missedGrace ? ' missed grace' : ''}  ${r.ms} ms`);
        }
        results.push(r);
        next();
      });
      next();
    }
  });
  if (!only.length && !failed && !human) {
    const rows = results.filter((r) => !r.grace).sort((a, b) => a.index - b.index).map((r) => {
      // Par is a good human time, not the machine's: the solver never
      // hesitates, so it gets a head start on the clock.
      const par = Math.ceil((r.time * 1.35 + 2.5) * 2) / 2;
      return `  '${metaOf(r.index).id}': { par: ${par}, time: ${r.time.toFixed(3)}, demo: '${r.inputs}' },`;
    });
    writeFileSync(new URL('../docs/src/levels/pars.js', import.meta.url),
      `// Written by tools/solve.mjs. Each demo is a list of key presses that finishes\n// the level in time seconds; par is what the clock mark asks for.\nexport const PARS = {\n${rows.join('\n')}\n};\n`);
    console.log(`\nwrote pars.js for ${rows.length} levels`);
  }
  console.log(failed ? `\n${failed} FAILED` : '\nall solved');
  process.exit(failed ? 1 : 0);
}
