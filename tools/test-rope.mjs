/**
 * Tied together, over a line that takes its time.
 *
 *   node tools/test-rope.mjs                 everything
 *   node tools/test-rope.mjs --levels 1 4    only these levels, move by move
 *
 * Whole games, each with its own world, clock and idea of the others. First the
 * rope itself, then what happens when people come and go, and then every level,
 * finished by two, three and four.
 *
 * For the levels one of them moves at a time, as a sliding puzzle: the solver looks
 * for the buttons in that player's own game, with the others where that game believes
 * they are, and then they are pressed for real while the line does its worst.
 */
import { solve } from './solver.mjs';
import { crew, dice } from './crew.mjs';
import { ROPES, F, getRope, ROPE_AT } from '../docs/src/levels/ropes.js';
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { partyOf } from '../docs/src/levels/party.js';
import { parseLevel } from '../docs/src/sim/level.js';
import { placeOf } from '../docs/src/net/portals.js';
import { piecesOf } from '../docs/src/levels/party.js';
import { BIG, SMALL } from '../docs/src/sim/world.js';
import { LENGTH, clear, lie } from '../docs/src/sim/rope.js';

const LEFT = 1, RIGHT = 2, JUMP = 4, SHIFT = 8;
const args = process.argv.slice(2), only = args.includes('--levels'), some = args.filter((a) => /^\d$/.test(a)).map(Number);
let failed = 0, checks = 0;
const check = (name, ok, detail = '') => { checks++; if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };

// ------------------------------------------------------------------ levels

const feet = (s) => s.y - (s.big ? BIG : SMALL).hh;
/**
 * What to do in each room, move by move. `x` is from the room's left edge, `y` above
 * its floor. Whoever moves stops there, on the ground; `note` is taken on the way.
 */
const up = (n) => Array.from({ length: n }, (_, i) => i);
/** One after another, the last in the row first. */
const each = (n, to) => up(n).reverse().map((who) => ({ who, ...to }));
const PLANS = {
  gap: (n, w) => [{ all: 6.5 }, ...up(n).reverse().map((who, i) => ({ who, note: i ? undefined : 0, x: w + 7.7, y: 0 })), { all: w + 12 }],
  ledge: (n, h) => [{ all: 7 }, ...each(n, { x: 10.5, y: h }), { who: n - 1, note: 0, x: 15.5, y: h }, { all: 17.2 }, ...each(n, { x: 20.5, y: 0 }), { all: 22 }],
  well: (n) => [{ all: 6.4 }, { who: 1, x: 7.2, y: 0 }, { who: 0, note: 0, x: 6.6, y: 0 }, { all: 6.6 }, ...each(n, { x: 13.8, y: 0 }), { all: 18 }],
  cupboard: (n) => [{ all: 7 }, ...each(n, { x: 14.5, y: 0 }), { who: 1, x: 14.6, y: 0 }, { who: 0, note: 0, x: 15.3, y: 0 }, { all: 22 }],
  swing: (n) => {
    const out = [{ all: 7 }, { who: n - 1, x: 12.4, y: 4 }], perch = { x: 12.4, y: 4, small: false }, land = { x: 16.7, y: -2 };
    out.push({ who: n - 2, ...perch }, { who: n - 1, note: 0, ...perch });
    for (let k = n - 1; k >= 0; k--) { if (k < n - 2) out.push({ who: k, ...perch }); if (k > 0) out.push({ who: k - 1, x: 13.4, y: 4, small: false }, { who: k, ...land }); if (k > 0 && k - 2 >= 0) out.push({ who: k - 2, ...perch }); }
    return [...out, { who: 0, ...land }, { all: 21 }, { who: n - 1, note: 1, x: 21, y: -2 }, { all: 25 }, ...each(n, { x: 30.7, y: 0 }), { all: 35 }];
  },
  crane: (n, roofs) => [{ all: 2 }, ...[[4.5, 2], [7.5, 4], [10, 6], [13.3, 9]].flatMap(([x, y]) => each(n, { x, y })), { all: 18.7 }, { who: n - 1, note: 0, x: 18.7, y: 9 },
    ...(roofs.length ? [...each(n, { x: 22.3, y: 9 }), ...each(n, { x: 25.7, y: 9 }), { who: n - 1, note: 1, x: 25.7, y: 9 }] : [...each(n, { x: 22.6, y: 9 }), { all: 28.2 }, { who: n - 1, note: 1, x: 28.2, y: 9 }, ...each(n, { x: 31.7, y: 9 })]), { all: 35 }, { all: 43 }],
  ridge: (n) => [{ all: 8 }, ...each(n, null).flatMap(({ who }) => [...(who ? [{ who: who - 1, x: 10, y: 0 }] : []), { who, note: who === n - 1 ? 0 : undefined, x: 12, y: 7 }]), { all: 21 }],
  basin: (n) => [{ all: 10 }, { who: n - 1, note: 0, x: 13, y: -7 }, { all: 16.5 }, { who: n - 2, x: 17.7, y: -7 }, ...each(n, { x: 19.5, y: 0 }), { all: 25 }],
  perches: (n) => {
    const out = [{ all: 7 }];
    for (let k = n - 1; k >= 0; k--) out.push({ who: k, x: 12.4, y: 3, small: false });
    out.push({ who: n - 1, note: 0, x: 12.4, y: 3, small: false }, ...each(n, { x: 13.3, y: 3, small: false }).flatMap((m) => [m, { ...m, x: 19.8 }]), { who: n - 1, note: 1, x: 20.4, y: 3, small: false });
    return [...out, ...each(n, { x: 21.3, y: 3, small: false }).flatMap((m) => [m, { ...m, x: 25.8, y: 0 }]), { all: 31 }];
  },
  kite: (n, holes) => (holes.length ? [{ all: 10.8 }, { who: n - 1, note: 0, x: 10.8, y: 0 }, ...each(n, { x: 14.4, y: 0, small: false }), ...each(n, { x: 19, y: 0, small: false }), { all: 20 }, { who: n - 1, note: 1, x: 20, y: 0, small: false }, ...each(n, { x: 24.4, y: 0, small: false }), ...each(n, { x: 28, y: 0, small: false }), { all: 30 }, { who: n - 1, note: 2, x: 30.5, y: 0 }, { all: 37 }] : [{ all: 10.8 }, { who: n - 1, note: 0, x: 10.8, y: 0 }, ...each(n, { x: 15.3, y: 0 }), { all: 21.8 }, { who: n - 1, note: 1, x: 22, y: 0 }, { all: 23 }, ...each(n, { x: 28.5, y: 0 }), { all: 30 }, { who: n - 1, note: 2, x: 30.5, y: 0 }, { all: 37 }]),
  door: (n) => {
    const at = 5 + (n - 2) * 3;
    return [{ all: 4 }, ...up(n - 1).reverse().map((who) => ({ who, x: at + 0.5 - (n - 2 - who) * 3, y: 0 })), { who: n - 1, x: at + 7.5, y: 0 }, ...each(n - 1, null).flatMap(({ who }, i) => [...up(who).map((k) => ({ who: k, x: at + 1.5, y: 0 })), { who, note: i ? undefined : 0, x: at + 7, y: 0 }]), { all: at + 14 }];
  },
  stretch: (n) => [{ all: 5.5 }, ...up(n).slice(1).flatMap((j) => each(n, null).filter(({ who }) => who >= j).map(({ who }) => ({ who, x: 5.5 + j * 7, y: 0 }))), { all: 5 + (n - 1) * 7 + 9 }, { who: 0, note: 0, x: 5 + (n - 1) * 7 + 9, y: 0 }],
};

const roomsOf = (i, n) => { const l = partyOf(getRope(i), n); return { l, at: l.pieces.map((p) => p.x) }; };

/** One move by one player, in the real thing. */
function move(c, m, x0, notes, say) {
  const p = c.team[m.who];
  for (let go = 0; go < 4; go++) {
    // Until everything has settled and everybody has heard of it.
    c.run(900);
    const w = p.g.world, bit = m.note === undefined ? 0 : 1 << notes[m.note], X = x0 + m.x, Y = F + m.y;
    const has = () => !bit || w.s.notes & bit;
    const done = () => { const s = p.g.world.s; return s.ground && s.dead <= 0 && Math.abs(s.x - X) < (m.near ?? 0.6) && Math.abs(feet(s) - Y) < 0.3 && has() && (m.small === undefined || s.big !== m.small); };
    if (done()) return true;
    const setup = (o) => { o.ropes = w.ropes.map((r) => ({ ...r })); o.crowd = w.crowd; o.id = w.id; o.latched = w.latched; o._ensemble(); };
    let keys = [], from = w.save(), ok = true;
    const legs = [];
    if (!has()) { const k = w.level.notes[notes[m.note]]; legs.push({ x: k.x, y: k.y, test: (o) => (o.s.notes & bit) !== 0 }); }
    for (const v of m.via || []) legs.push({ x: x0 + v[0], y: F + v[1], test: (o) => Math.abs(o.s.x - x0 - v[0]) < 0.8 && Math.abs(o.s.y - F - v[1]) < 0.8 });
    legs.push({ x: X, y: Y + 0.01, test: (o) => o.s.ground && Math.abs(o.s.x - X) < 0.45 && Math.abs(feet(o.s) - Y) < 0.2 && (m.small === undefined || o.s.big !== m.small) && Math.abs(o.s.vx) < 9 });
    for (const goal of legs) {
      const r = solve(w.level, { from, setup, goal, greed: 3, hold: 14, budget: 9000 });
      if (!r.ok) { ok = false; say?.(`${m.who} finds no way to ${goal.x.toFixed(1)},${(goal.y - F).toFixed(1)} from ${from.s.x.toFixed(1)},${(from.s.y - F).toFixed(1)}: ${JSON.stringify(r.stuckAt)} ${r.expanded}`); break; }
      keys.push(...r.inputs);
      // Where that leaves them, for the next leg.
      const o = new w.constructor(w.level); o.load(from); setup(o); for (const k of r.inputs) o.step(k); from = o.save();
    }
    if (!ok) continue;
    let at = 0;
    p.bot = () => keys[at++] ?? 0;
    c.run((keys.length / 120) * 1000 + 250);
    p.bot = null;
  }
  return false;
}

/** Everybody walks on along the flat. */
function walk(c, X) {
  c.team.forEach((p, i) => { p.bot = () => { const s = p.g.world.s, d = X + (i - (c.team.length - 1) / 2) * 0.3 - s.x - s.vx * 0.05; return Math.abs(d) < 0.12 ? 0 : (d > 0 ? RIGHT : LEFT) | (s.ground && !s.big && !(s.prev & SHIFT) ? SHIFT : 0); }; });
  const ok = c.run(14000, () => c.team.every((p) => Math.abs(p.g.world.s.x - X) < 0.75 && Math.abs(p.g.world.s.vx) < 1 && p.g.world.s.ground));
  for (const p of c.team) p.bot = null;
  return ok;
}

function playLevel(i, n, line, say) {
  const c = crew({ n, rope: i, ...line });
  c.run(3000);
  const at = c.clock, { l, at: xs } = roomsOf(i, n), worlds = () => c.team.map((p) => p.g.world);
  if (!worlds().every((w) => w.level === l)) return { ok: false, why: `not laid out for ${n}` };
  walk(c, xs[1] + 8);
  const plans = getRope(i).plan;
  for (let k = 0; k < plans.length; k++) {
    const x0 = xs[k + 2], x1 = xs[k + 3], notes = l.notes.flatMap((q, j) => (q.x >= x0 && q.x < x1 ? [j] : []));
    for (const m of PLANS[plans[k][0]](n, ...plans[k].slice(1))) {
      if (m.do) { if (!m.do(c, x0, n)) return { ok: false, why: `room ${k + 1} ${plans[k][0]}: ${m.do.name}` }; continue; }
      if (m.all !== undefined ? !walk(c, x0 + m.all) : !move(c, m, x0, notes, say)) return { ok: false, why: `room ${k + 1} (${plans[k][0]}): ${JSON.stringify(m)}; ${c.team.map((p) => `${(p.g.world.s.x - x0).toFixed(1)},${(p.g.world.s.y - F).toFixed(1)}`).join(' | ')}` };
    }
  }
  for (const p of c.team) p.bot = () => RIGHT;
  const out = c.run(12000, () => c.team.every((p) => p.g.meta.nthRope === i + 1 || p.g.mode === 'won'));
  return { ok: out, why: 'nobody got out', time: (c.clock - at) / 1000, deaths: c.team.reduce((q, p) => q + p.g.world.s.deaths, 0) };
}

const LINES = [{ lag: 30, jitter: 20 }, { lag: 180, jitter: 120, loss: 0.02 }, { lag: 380, jitter: 250, loss: 0.03 }];
for (let i = 0; i < ROPES.length; i++) {
  if (some.length && !some.includes(i + 1)) continue;
  for (const n of [2, 3, 4]) for (const line of only ? LINES.slice(1, 2) : LINES) {
    const t0 = Date.now(), r = playLevel(i, n, { ...line, seed: i * 10 + n }, only ? (s) => console.log(`       ${s}`) : null);
    check(`${ROPES[i].id} ${ROPES[i].title} for ${n} at ${line.lag} ms`, r.ok, r.why);
    if (r.ok) console.log(`  ok   ${ROPES[i].id} ${ROPES[i].title.padEnd(16)} for ${n} at ${String(line.lag).padStart(3)} ms: ${r.time.toFixed(0)} s, ${r.deaths} falls (${Date.now() - t0} ms)`);
  }
}
console.log(failed ? `${failed} FAILED` : `all good: ${checks} checks`);
process.exit(failed ? 1 : 0);
