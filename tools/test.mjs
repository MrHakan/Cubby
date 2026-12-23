/** Properties of the simulation that must hold on every level. */
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { World, BIG, SMALL } from '../docs/src/sim/world.js';
import { T } from '../docs/src/sim/level.js';
import { Recorder, encodeInputs, decodeInputs } from '../docs/src/sim/replay.js';
import { PARS } from '../docs/src/levels/pars.js';

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };
const rand = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const fingerprint = (w) => JSON.stringify([w.tick, w.s.x, w.s.y, w.s.vx, w.s.vy, w.s.big, w.s.notes, w.s.deaths]);

/** Mash buttons, in human-length bursts, drifting toward the gate. */
function mash(r, steps) {
  const out = [];
  while (out.length < steps) {
    let m = 0;
    const d = r();
    if (d < 0.62) m |= 2; else if (d < 0.88) m |= 1;
    if (r() < 0.45) m |= 4;
    if (r() < 0.22) m |= 8;
    for (let n = 3 + Math.floor(r() * 26); n > 0; n--) out.push(m);
  }
  return out;
}

let steps = 0, deaths = 0;
for (const [i, L] of LEVELS.entries()) {
  const level = getLevel(i);

  // Every shipped demo still wins, and says so at the same moment twice.
  const demo = decodeInputs(PARS[L.id].demo);
  const a = new World(level), b = new World(level);
  for (const m of demo) a.step(m);
  for (const m of decodeInputs(encodeInputs(demo))) b.step(m);
  check(`${L.id} demo wins`, a.s.won);
  check(`${L.id} demo repeats`, fingerprint(a) === fingerprint(b));

  for (let seed = 1; seed <= 12; seed++) {
    const run = mash(rand(seed * 7919 + i), 120 * 25);
    const w = new World(level), rec = new Recorder();
    for (const m of run) {
      w.step(m);
      rec.push(m);
      steps++;
      const s = w.s;
      if (!Number.isFinite(s.x + s.y + s.vx + s.vy)) { check(`${L.id} seed ${seed}`, false, 'not a number'); break; }
      if (s.dead > 0 || s.won) continue;
      const k = s.big ? BIG : SMALL;
      if (!w.free(s.x, s.y, k.hw - 0.13, k.hh - 0.13)) {
        check(`${L.id} seed ${seed}`, false, `inside a wall at ${s.x.toFixed(2)},${s.y.toFixed(2)} tick ${w.tick} tile ${w.tile(Math.floor(s.x), Math.floor(s.y))}`);
        break;
      }
    }
    deaths += w.s.deaths;
    // A ghost is only as good as its recording.
    if (seed <= 3) {
      const g = new World(level);
      for (const m of decodeInputs(rec.toString())) g.step(m);
      check(`${L.id} ghost ${seed}`, fingerprint(g) === fingerprint(w));
    }
  }
}

// Paper: holds the small, drops the big.
{
  const { parseLevel } = await import('../docs/src/sim/level.js');
  const paper = parseLevel({ id: 't', title: 't', rooms: ['\n\n @       G\n###OOO####\n#        #\n##########'] });
  for (const big of [true, false]) {
    const w = new World(paper);
    w.s.x = 4.5; w.s.y = 3 + (big ? BIG.hh : SMALL.hh) + 0.001; w.s.big = big;
    for (let k = 0; k < 60; k++) w.step(0);
    check(`paper under ${big ? 'big' : 'small'}`, big ? w.s.y < 2.6 : w.s.y > 3);
  }
  void T;
}
console.log(failed ? `${failed} failures` : `all good: ${LEVELS.length} demos, ${(steps / 120 / 60).toFixed(0)} minutes of button mashing, ${deaths} deaths, never stuck in a wall`);
process.exit(failed ? 1 : 0);
