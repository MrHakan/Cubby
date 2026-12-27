/**
 * The parts of the game that sit on top of the simulation: helping hands,
 * replays of every try, levels in links. No browser: the stage and the band are
 * stood in for by things that do nothing.
 */
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { World, BIG, SMALL } from '../docs/src/sim/world.js';
import { Recorder, decodeInputs } from '../docs/src/sim/replay.js';
import { PARS } from '../docs/src/levels/pars.js';
import { HIGH, PIECES, STAMP, STRINGS, build, fresh, pack, problem, proven, unpack } from '../docs/src/levels/workshop.js';
import { Game, friendTime } from '../docs/src/game.js';
import { Save } from '../docs/src/core/save.js';
import { solve } from './solver.mjs';

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };
const rand = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const mash = (r, steps) => { const out = []; while (out.length < steps) { const m = (r() < 0.65 ? 2 : r() < 0.6 ? 1 : 0) | (r() < 0.45 ? 4 : 0) | (r() < 0.22 ? 8 : 0); for (let n = 3 + Math.floor(r() * 26); n > 0; n--) out.push(m); } return out; };

// --- helping hands: nobody dies, nobody gets stuck in a wall, nothing is lost for good
let rescues = 0;
for (const [i, L] of LEVELS.entries()) {
  const level = getLevel(i);
  for (let seed = 1; seed <= 3; seed++) {
    const w = new World(level);
    w.help = { shells: true, safe: true };
    for (const m of mash(rand(seed * 101 + i), 120 * 25)) {
      w.step(m);
      for (const e of w.events) if (e.type === 'rescue') rescues++;
      const s = w.s, k = s.big ? BIG : SMALL;
      if (s.won) break;
      if (s.dead > 0 || !Number.isFinite(s.x + s.y) || s.y < -30) { check(`${L.id} helped ${seed}`, false, `dead ${s.dead} at ${s.x},${s.y}`); break; }
      if (!w.free(s.x, s.y, k.hw - 0.13, k.hh - 0.13)) { check(`${L.id} helped ${seed}`, false, `inside a wall at ${s.x.toFixed(2)},${s.y.toFixed(2)}`); break; }
    }
  }
}

// --- a game with nobody watching
const quiet = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
function game() {
  const g = new Game({ stage: quiet(), renderer: quiet(), input: quiet(), audio: quiet(), save: new Save() });
  g._prepare = () => { g.ahead = null; };             // no road onwards: finishing is the end
  return g;
}
const feed = (g, masks) => { let i = 0; g.input.take = () => masks[i++] || 0; while (g.mode === 'play' && i < masks.length + 60) g.step(); };

/** A run that dies on purpose, twice before the first bell and twice after it. */
function clumsy(level) {
  const w = new World(level), out = [];
  const step = (m) => { w.step(m); out.push(m); };
  let luck = 1;
  const die = () => {
    const snap = w.save(), n = out.length;
    for (let tries = 0; tries < 60; tries++) {
      for (const m of mash(rand(luck++ * 77), 120 * 14)) {
        step(m);
        if (w.s.dead > 0) { while (w.s.dead > 0) step(0); if (w.s.bell === snap.s.bell) return true; break; }
        if (w.s.won || w.s.bell !== snap.s.bell) break;
      }
      w.load(snap); out.length = n;
    }
    return false;
  };
  if (!die() || !die()) return null;
  // Now properly, as far as the first bell and a little further.
  const first = solve(level, { greed: 3, hold: 14, budget: 60000, from: w.save() });
  if (!first.ok) return null;
  for (const m of first.inputs) { step(m); if (w.s.bell >= 0 && w.events.some((e) => e.type === 'bell')) break; }
  if (w.s.bell < 0) return w.s.won ? out : null;         // this way through misses the bell
  for (let k = 0; k < 2; k++) if (!die() || w.s.bell < 0) return null;
  const rest = solve(level, { greed: 3, hold: 14, budget: 60000, from: w.save() });
  if (!rest.ok) return null;
  for (const m of rest.inputs) step(m);
  return w.s.won ? out : null;
}

const diedPastBell = (level, masks) => { const w = new World(level); for (const m of masks) { w.step(m); if (w.s.bell >= 0 && w.s.dead > 0) return true; } return false; };
let watched = 0, belled = 0;
for (const id of ['1-3', '1-5', '2-3', '2-5', '3-4', '4-3', '5-2', '6-2', '6-4', '6-6']) {
  const index = LEVELS.findIndex((l) => l.id === id), level = getLevel(index), masks = clumsy(level);
  if (!masks) continue;
  watched++;
  if (diedPastBell(level, masks)) belled++;
  const g = game();
  let result = null, over = false;
  g.on.end = (_, r) => { result = r; };
  g.on.replayed = () => { over = true; };
  g.load(index);
  feed(g, masks);
  check(`${id} clumsy run finishes`, g.mode === 'won' && result, `${g.mode} deaths ${g.world.s.deaths}`);
  if (!result) continue;
  check(`${id} every try is kept`, g.last.tries.length === result.deaths + 1, `${g.last.tries.length} tries, ${result.deaths} deaths`);
  check(`${id} the run is saved`, g.save.level(id).time === Math.round(result.time * 1000) / 1000);
  // Its ghost finishes too, at the same moment.
  const ghost = new World(level);
  ghost.arrive(result.run.from);
  for (const m of decodeInputs(result.run.keys)) ghost.step(m);
  check(`${id} its ghost finishes`, ghost.s.won && ghost.time === result.time, `${ghost.time} against ${result.time}`);
  // And every try at once: the leader gets there, and the others fall by the way.
  g.watch();
  let most = 0, n = 0;
  while (!over && n++ < 120 * 90) { g.step(); most = Math.max(most, g.ghosts.length); }
  check(`${id} the replay finishes`, over && g.world.s.won, `after ${n} steps at ${g.world.s.x}`);
  check(`${id} the replay skips the deaths`, g.world.s.deaths <= result.deaths && n < masks.length, `${n} steps`);
  check(`${id} the others are in it`, most >= 2, `${most} at most`);
}
check('replays were tried', watched >= 6 && belled >= 3, `only ${watched}, ${belled} past a bell`);

// --- friends: beatable, and quicker than par
for (const L of LEVELS) check(`${L.id} friend`, friendTime(L.id) < PARS[L.id].par && friendTime(L.id) > PARS[L.id].time, `${friendTime(L.id)}`);

// --- the workshop: anything you can draw can be built, and a link gives back what went in
let built = 0;
for (let seed = 1; seed <= 60; seed++) {
  const r = rand(seed * 31337), d = fresh(seed % 6), all = PIECES.flatMap(([, list]) => list.map(([ch]) => ch)).filter((ch) => ch !== 'a');
  const grid = d.rows.map((row) => [...row]);
  for (let k = 0; k < 70; k++) {
    const ch = all[Math.floor(r() * all.length)], [w, h] = STAMP[ch] || [1, 1], x = Math.floor(r() * (48 - w)), y = Math.floor(r() * (HIGH - h));
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) grid[y + j][x + i] = ch;
  }
  if (seed % 2) { grid[12][5] = STRINGS[0]; grid[8][20] = STRINGS[0]; }
  d.rows = grid.map((g) => g.join(''));
  d.a = 1 + Math.floor(r() * 10); d.b = 1 + Math.floor(r() * 10);
  const p = problem(d);
  if (p) continue;
  const [, level] = build(d);
  built++;
  const w = new World(level);
  for (const m of mash(rand(seed), 1200)) w.step(m);
  check(`drawing ${seed}`, Number.isFinite(w.s.x + w.s.y));
}
check('drawings were built', built > 20, `only ${built}`);

{
  const d = { ...fresh(3), title: 'Tuğla <i>şarkısı</i>', signs: ['Merhaba', '', ''] };
  d.rows[7] = `   x${d.rows[7].slice(4)}`;
  const [, level] = build(d), won = solve(level, { greed: 3, hold: 14 });
  const w = new World(level), rec = new Recorder();
  let from = null;
  for (const m of won.inputs) { if (from) rec.push(m); w.step(m); if (!from && w.s.started) from = w.arrival(); }
  d.proof = { from, keys: rec.toString() };
  check('its maker finished it', proven(level, d.proof) === w.time);
  const code = await pack(d), back = await unpack(code);
  check('a link gives back the level', JSON.stringify([back.draft.title, back.draft.rows, back.draft.signs, back.draft.a, back.time]) === JSON.stringify([d.title, d.rows, d.signs, d.a, w.time]));
  check('a link is short', code.length < 900, `${code.length} characters`);
  const refuse = async (what, change) => {
    const bad = structuredClone(d);
    change(bad);
    let ok = false;
    try { await unpack(await pack(bad)); } catch { ok = true; }
    check(`refuses ${what}`, ok);
  };
  await refuse('a run that never finishes', (b) => { b.proof.keys = '2a.'; });
  await refuse('a run that starts at the end', (b) => { b.proof.from.x = 88; });
  await refuse('a run that starts flying', (b) => { b.proof.from.vx = 400; });
  await refuse('a level changed after it was finished', (b) => { for (let y = 3; y < 16; y++) b.rows[y] = `${b.rows[y].slice(0, 10)}%${b.rows[y].slice(11)}`; });
  await refuse('unknown pieces', (b) => { b.rows[4] = `W${b.rows[4].slice(1)}`; });
  await refuse('a world that isn’t there', (b) => { b.world = 9; });
  await refuse('no notes', (b) => { b.rows[5] = b.rows[5].replace('*', ' '); });
  for (const junk of ['', '1', '1AAAA', '0e30', '9zzzz', code.slice(0, -9), `0${btoa('{"n":48,"r":[]}')}`]) {
    let ok = false;
    try { await unpack(junk); } catch { ok = true; }
    check(`refuses junk ${junk.slice(0, 12)}`, ok);
  }
}

// A dare: every level's demo, sent as a link and read by a stranger's game. The time is what the run takes, whatever anybody says.
{
  const { packDare, unpackDare } = await import('../docs/src/levels/dare.js'), { encodeInputs } = await import('../docs/src/sim/replay.js'), { seal } = await import('../docs/src/levels/workshop.js');
  let longest = 0;
  const refuses = async (code) => unpackDare(code, 9).then(() => false, () => true);
  for (const [index, L] of LEVELS.entries()) {
    const w = new World(getLevel(index)), all = decodeInputs(PARS[L.id].demo);
    let i = 0;
    while (!w.s.started) w.step(all[i++]);
    const run = { from: w.arrival(), keys: encodeInputs(all.slice(i)) };
    for (const m of all.slice(i)) if (!w.s.won) w.step(m);
    const code = await packDare({ index, run, coat: index % 9 }), d = await unpackDare(code, 9);
    longest = Math.max(longest, code.length);
    check(`${L.id} as a dare`, d.index === index && d.coat === index % 9 && Math.abs(d.time - w.time) < 1e-9, `${d.time} for ${w.time}`);
    if (index % 6) continue;
    const parts = run.keys.split('.');
    check(`${L.id} cut short`, await refuses(await seal({ i: index, f: run.from, k: parts.slice(0, parts.length >> 1).join('.'), c: 0 })));
    check(`${L.id} begun further on`, await refuses(await seal({ i: index, f: { ...run.from, x: run.from.x + 40 }, k: run.keys, c: 0 })));
    check(`${L.id} in another level`, await refuses(await seal({ i: (index + 7) % LEVELS.length, f: run.from, k: run.keys, c: 0 })));
    check(`${L.id} with a time of its own`, Math.abs((await unpackDare(await seal({ i: index, f: run.from, k: run.keys, c: 99, time: 0.1 }), 9)).time - w.time) < 1e-9);
  }
  for (const bad of ['', '0', '1', '1!!!', '0bnVsbA', '0e30', await seal([]), await seal({ i: 1e9 }), await seal({ i: 0, f: {}, k: 'zz' }), await seal({ i: 0, f: null, k: 5 }), 'x'.repeat(30000)]) check('nonsense is no dare', await refuses(bad), bad.slice(0, 20));
  check('a dare fits in a message', longest < 1500, `${longest}`);
}

console.log(failed ? `${failed} failures` : `all good: ${rescues} rescues, ${watched} replays of every try, ${built} drawings built, links hold`);
process.exit(failed ? 1 : 0);
