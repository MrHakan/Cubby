/**
 * Prove the levels for company.
 *
 *   node tools/duets.mjs                 every duet, for two, three and four
 *   node tools/duets.mjs --levels [ids]  every level with its duets built in
 *   node tools/duets.mjs --bosses        every fight: one to hit it, the rest to hold
 *
 * A duet is searched like a sliding puzzle: at any moment one player moves and
 * the rest stand still on a plate, on a mark, or where they came in. Each move is
 * played out by the solver in the real simulation, at human timing. It is solved
 * when somebody gets to the far end, and proven when everybody else can follow.
 * A talisman is a spot like any other, but whoever stands on it stays, and the far
 * end is what breaks the spell.
 */
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { cpus } from 'node:os';
import { DUETS, setAt } from '../docs/src/levels/duets.js';
import { partyOf, slotsOf } from '../docs/src/levels/party.js';
import { LEVELS, getLevel, stand } from '../docs/src/levels/index.js';
import { getDaily } from '../docs/src/levels/daily.js';
import { BIG, World } from '../docs/src/sim/world.js';
import { catchUp, guarded } from '../docs/src/sim/boss.js';
import { PARS } from '../docs/src/levels/pars.js';
import { decodeInputs } from '../docs/src/sim/replay.js';
import { solve } from './solver.mjs';

const SET = { greed: 3, hold: 14, budget: 5000 };

function duet(name, n, height = 4) {
  const d = DUETS[name](n), channels = {}, legend = {};
  for (const [k, c] of Object.entries(d.channels)) channels[k] = { ...c, slot: 0 };
  for (const [ch, spec] of Object.entries(d.legend)) legend[ch] = spec;
  const pad = (text) => `\n${text}\n${Array(height).fill('######').join('\n')}`;
  return stand({ id: 'duet', title: name, world: 0, bpm: 120, legend, channels, party: n, rooms: [pad('   @'), `\n${setAt(d, height)}`, pad('     G')], duets: [{ slot: 0, x0: 36, x1: 36 + d.w - 2.5, y: height, ...(d.veil ? { veil: true } : {}) }] });
}

function proveDuet(name, n) {
  const L = duet(name, n), end = { x: L.duets[0].x1 + 0.6, y: L.entry.y };
  // Four can't all be steps.
  return prove(L, n, 0, { x: 37.5, y: L.entry.y }, end, name === 'legup' && n === 4);
}

/** The tower has its duets one above the other: each starts where the last one lands. */
function proveTower(level, n) {
  const L = partyOf(level, n), y = L.entry.y;
  const from = [{ x: 34.5, y }, { x: 40, y: 40 }, { x: 38.5, y: 26 }], to = [{ x: 37.5, y: 38 }, { x: 38.5, y: 26 }, { x: 40.5, y: 19 }], out = [];
  for (const d of L.duets) out.push(prove(L, n, d.slot, from[d.slot], to[d.slot], false));
  const bad = out.find((r) => !r.ok);
  return bad || { ok: true, won: out.flatMap((r) => r.won), trapped: [], alone: false };
}

/**
 * One duet in a level, like a sliding puzzle.
 * @param {boolean} idle whether one of them may have nothing to do
 */
function prove(L, n, slot, start, end, idle) {
  const holds = L.holds.filter((h) => L.channels[h.ch].slot === slot), d = L.duets.find((k) => k.slot === slot), marks = d.below ? [] : L.stands.filter((m) => m.x > d.x0 && m.x < d.x1);
  const before = (1 << slot) - 1, SETTLED = before | (1 << slot);
  const spots = [{ ...start, name: 'start' }, ...holds.map((h, i) => ({ x: h.x, y: h.y - 0.5, name: `plate ${i}` })), ...marks.map((h, i) => ({ x: h.x, y: h.y - 0.5, name: `mark ${i}` })), ...L.talismans.map((h) => ({ x: h.x, y: h.y - 0.5, name: `talisman ${h.eye}`, eye: h.eye }))];
  const smash = L.smashes[0], worn = (list) => list.flatMap((k) => (spots[k].eye === undefined ? [] : [{ id: String(k), eye: spots[k].eye, at: 0 }]));
  const at = (k) => ({ x: spots[k].x, y: spots[k].y + BIG.hh + 1e-3, big: true, ground: true, id: k });
  const place = (w, k) => Object.assign(w.s, { x: at(k).x, y: at(k).y, big: true, ground: true, started: true });
  const known = new Map();
  let moves = 0;
  const broke = (w) => !!(w.solved & (1 << slot));
  /** Can somebody go from one spot to another while the others stand where they are? */
  const go = (from, others, to, latched, solved = before) => {
    const key = [from, others, to, latched, solved].join('|');
    if (known.has(key)) return known.get(key);
    moves++;
    const setup = (w) => { place(w, from); w.crowd = others.map(at); w.claims = worn(others); w.latched = latched; w.solved = solved; w._ensemble(); };
    const goal = to === 'end' ? (smash && solved === before ? smash : end) : spots[to];
    const r = solve(L, { ...SET, setup, goal: { x: goal.x, y: goal.y + 0.01 }, ...(goal === smash ? { done: broke } : {}) });
    known.set(key, r.ok);
    return r.ok;
  };
  /** What is latched once everybody stands where they stand. */
  const settle = (who, latched) => { const w = new World(L); w.silent = true; place(w, who[0]); w.crowd = who.slice(1).map(at); w.claims = worn(who.slice(1)); w.latched = latched; w.solved = before; w._ensemble(); return w.latched; };

  const search = (players) => {
    const open = [{ who: Array(players).fill(0), latched: 0, path: [], score: 0 }], seen = new Set();
    for (let guard = 0; open.length && guard < 400; guard++) {
      // The furthest along first.
      open.sort((a, b) => b.score - a.score);
      const s = open.shift();
      for (const from of new Set(s.who)) {
        if (spots[from].eye !== undefined) continue;            // awestruck
        const i = s.who.indexOf(from), others = s.who.filter((_, k) => k !== i);
        if (go(from, others, 'end', s.latched)) return [...s.path, `${spots[from].name} to the end`];
        for (let to = 1; to < spots.length; to++) {
          if (s.who.includes(to)) continue;
          const who = [...others, to].sort((a, b) => a - b), k0 = `${who}|${s.latched}`;
          if (seen.has(k0) || !go(from, others, to, s.latched)) continue;
          seen.add(k0);
          const latched = settle(who, s.latched);
          open.push({ who, latched, path: [...s.path, `${spots[from].name} to ${spots[to].name}`], score: who.reduce((m, k) => m + (d.below ? -spots[k].y : spots[k].x), 0) + latched * 100 });
        }
      }
    }
    return null;
  };
  const won = search(n);
  // Somebody who never moved may still have been the step. Try it without them.
  const spare = won && (won.length < n || smash) && n > 2 && !idle && !!search(n - 1);
  const trapped = spots.map((_, k) => k).filter((k) => !go(k, [], 'end', 0, SETTLED)).map((k) => spots[k].name);
  // It would be no duet if one could do it.
  const alone = solve(L, { ...SET, budget: 12000, setup: (w) => { place(w, 0); w.solved = before; w._ensemble(); }, goal: smash ? { x: smash.x, y: smash.y } : { x: end.x, y: end.y + 0.01 }, ...(smash ? { done: broke } : {}) }).ok;
  return { ok: !!won && !trapped.length && !alone && !spare, spare, won, trapped, alone, moves };
}

/**
 * The duets of a chase, against the clock. Everybody arrives with the Hush at their
 * heels, takes a breath before every move, and has to be gone before it gets there.
 */
function proveChase(level, n, slot) {
  const L = partyOf(level, n), d = L.duets.find((k) => k.slot === slot), plan = proveDuet(d.name, n).won;
  const holds = L.holds.filter((h) => L.channels[h.ch].slot === slot), spot = (name) => (name === 'start' ? null : holds[Number(name.split(' ')[1])]);
  const team = Array.from({ length: n }, (_, i) => { const w = new World(L); w.id = `${i}`; w.solved = (1 << slot) - 1; Object.assign(w.s, { x: d.x0 + 2 + i * 0.8, y: d.y + BIG.hh + 0.01, started: true }); w.s.chase = { on: true, x: d.x0 + 2 - L.chase.lead }; return { w, at: 'start', keys: [] }; });
  const BREATH = 300;
  let near = Infinity, t = 0;
  const step = () => {
    t++;
    const seen = team.map(({ w: { s, id } }) => ({ id, x: s.x, y: s.y, big: s.big, ground: s.ground }));
    for (const p of team) { p.w.crowd = seen.filter((c) => c.id !== p.w.id); p.w.step(p.keys.shift() || 0); if (p.w.s.dead > 0) return false; if (!p.gone) near = Math.min(near, p.w.s.x - p.w.s.chase.x); }
    return true;
  };
  const move = (p, goal, solved) => solve(L, { ...SET, from: p.w.save(), setup: (w) => { w.id = p.w.id; w.crowd = p.w.crowd; w.solved |= solved; }, goal: { x: goal.x, y: goal.y + 0.01 } });
  const end = { x: d.x1 + 0.6, y: d.y }, wait = (k) => { for (; k > 0; k--) if (!step()) return false; return true; };
  if (!wait(60)) return { ok: false, stuck: 'caught at the door' };
  for (const m of plan) {
    const [, from, to] = m.match(/^(.+?) to (?:the )?(.+)$/), p = team.find((q) => q.at === from), h = to === 'end' ? null : spot(to);
    if (!wait(BREATH)) return { ok: false, stuck: `caught before ${m}` };
    const r = move(p, h ? { x: h.x, y: h.y - 0.5 } : end, 0);
    if (!r.ok) return { ok: false, stuck: `can't go ${m} in time` };
    p.keys = r.inputs; p.at = to;
    if (!wait(r.inputs.length + 10)) return { ok: false, stuck: `caught during ${m}` };
  }
  // It is open: everybody out, all at once.
  const over = t / 120, left = near;
  for (const p of team) { if (p.at === 'end') { p.gone = true; continue; } const r = move(p, end, 1 << slot); if (!r.ok) return { ok: false, stuck: `${p.at} can't get out` }; p.keys = r.inputs; }
  if (!wait(Math.max(...team.map((p) => p.keys.length)))) return { ok: false, stuck: 'caught on the way out' };
  return { ok: near > 1.5, time: over, near, left, stuck: `it got to ${near.toFixed(1)}` };
}

/** A whole level, with its duets behind you: anybody left can always follow. */
function proveLevel(level, n) {
  const L = partyOf(level, n), all = (1 << L.duets.length) - 1;
  // Where the only duet comes last, everything before it is the level as it was, and
  // that is proven already: run its own demo that far, and search from there.
  const demo = PARS[level.data.id]?.demo, first = L.duets[0];
  if (demo && first.x0 > L.pieces.findLast((p) => p.key[0] === 'r').x) {
    const w = new World(L);
    w.silent = true; w.solved = all;
    for (const m of decodeInputs(demo)) { w.step(m); if (w.s.x > first.x0 + 0.3) break; }
    if (w.s.x > first.x0 && w.s.dead <= 0) {
      const r = solve(L, { greed: 3, budget: 40000, hold: 14, from: w.save() });
      if (r.ok) return { ok: true, time: r.time };
    }
  }
  for (const [greed, budget, hold] of [[4, 40000, 14], [9, 60000, 14], [3, 60000, 8], [2, 160000, 8]]) {
    const r = solve(L, { greed, budget, hold, setup: (w) => { w.solved = all; w._ensemble(); } });
    if (!r.ok) { proveLevel.stuck = r.stuckAt; continue; }
    const w = new World(L);
    w.silent = true; w.solved = all;
    for (const m of r.inputs) { w.step(m); if (w.s.won) break; }
    if (w.s.won) return { ok: true, time: r.time };
  }
  return { ok: false, stuck: proveLevel.stuck };
}

/**
 * A fight for `n`, from one player's side. The one who hits it has to win with the
 * others on their plates. And each of the others has to live through the same
 * fight, being on their plate every time it is worn out.
 */
function proveFight(level, n, role) {
  const L = partyOf(level, n), plates = L.holds.map((h, i) => ({ id: String(i + 1), x: h.x, y: h.y - 0.5 + BIG.hh, big: true, ground: true }));
  const hitter = { id: '9', x: L.boss.x - 7, y: L.boss.y + BIG.hh, big: true, ground: true };
  for (const [budget, hold] of [[60000, 14], [100000, 14], [100000, 8]]) {
    const r = role < 0
      ? solve(L, { budget, hold, setup: (w) => { w.crowd = plates; } })
      : solve(L, {
        budget, hold, post: { x: L.holds[role].x, y: L.holds[role].y - 0.5 },
        setup: (w) => { w.id = plates[role].id; w.crowd = [...plates.filter((_, i) => i !== role), hitter]; },
        // Somebody comes down on it 1.3 seconds into every rest, if it is held just then.
        referee: (w) => { const b = w.s.boss; if (b.open && b.t >= 1.3 && b.t < 1.3 + 1.5 / 120 && !guarded(w)) catchUp(w, b.hits + 1); },
      });
    if (r.ok) return { ok: true, time: r.time, tight: hold < 14 };
    proveFight.stuck = r.stuckAt;
  }
  return { ok: false, stuck: proveFight.stuck };
}

if (!isMainThread) parentPort.on('message', (j) => {
  const t0 = Date.now();
  let r;
  try { r = j.duet ? proveDuet(j.duet, j.n) : j.tower ? proveTower(getLevel(j.index), j.n) : j.slot !== undefined ? proveChase(getLevel(j.index), j.n, j.slot) : j.role !== undefined ? proveFight(getLevel(j.index), j.n, j.role) : proveLevel(j.day ? getDaily(j.day)[1] : getLevel(j.index), j.n); } catch (e) { r = { ok: false, stuck: e.stack }; }
  parentPort.postMessage({ ...j, ...r, ms: Date.now() - t0 });
});
else {
  const args = process.argv.slice(2), ids = args.filter((a) => /^\d-\d$/.test(a)), jobs = [];
  if (args.includes('--bosses')) {
    for (const l of LEVELS.filter((k) => k.boss && (!ids.length || ids.includes(k.id)))) for (const n of [2, 3, 4]) for (let role = -1; role < n - 1; role++) jobs.push({ index: l.index, n, role, tag: `${l.id} for ${n}, ${role < 0 ? 'hitting' : `plate ${role + 1}`}` });
  } else if (args.includes('--levels')) {
    for (const l of LEVELS) if (!l.boss && (!ids.length || ids.includes(l.id))) for (const n of [2, 3, 4]) {
      const L = partyOf(getLevel(l.index), n);
      jobs.push({ index: l.index, n, tag: `${l.id} for ${n}` });
      if (L.redrawn) jobs.push({ index: l.index, n, tower: true, tag: `${l.id} for ${n}, as a team` });
      if (L.chase) for (const d of L.duets) jobs.push({ index: l.index, n, slot: d.slot, tag: `${l.id} for ${n}, ${d.name}` });
    }
    if (!ids.length) for (let day = 1; day <= 14; day++) jobs.push({ day, n: 2, tag: `day ${day} for 2` });
  } else for (const name of Object.keys(DUETS)) for (const n of [2, 3, 4]) if (!args.length || args.includes(name)) jobs.push({ duet: name, n, tag: `${name} for ${n}` });
  jobs.sort((a, b) => (/relay|split/.test(b.duet) - /relay|split/.test(a.duet)) || b.n - a.n);       // the long ones first
  const total = jobs.length;
  let failed = 0;
  await new Promise((done) => {
    let live = 0;
    for (let i = 0; i < Math.min(cpus().length, total); i++) {
      const w = new Worker(new URL(import.meta.url));
      live++;
      const next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { w.terminate(); if (--live === 0) done(); } };
      w.on('message', (r) => {
        if (!r.ok) failed++;
        const more = r.duet || r.tower ? (r.won ? r.won.join(', ') : r.stuck || 'no way through') + (r.trapped?.length ? `; stuck behind: ${r.trapped.join(', ')}` : '') + (r.alone ? '; one could do it alone' : '') + (r.spare ? '; not everybody is needed' : '') : r.ok ? `${r.time.toFixed(1)} s${r.tight ? ', tight' : ''}${r.near ? `, and it got within ${r.near.toFixed(1)}` : ''}` : JSON.stringify(r.stuck);
        console.log(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.tag.padEnd(16)} ${more}  ${r.ms} ms`);
        next();
      });
      next();
    }
  });
  console.log(failed ? `${failed} of ${total} FAILED` : `all ${total} proven`);
  process.exit(failed ? 1 : 0);
}
