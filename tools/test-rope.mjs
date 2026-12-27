/**
 * Tied together, over a line that takes its time.
 *
 *   node tools/test-rope.mjs                 everything
 *   node tools/test-rope.mjs --levels 1 4    only these levels, move by move, on one line; --all for all three
 *   node tools/test-rope.mjs --rope          only the rope, and --life only the coming and going
 *   node tools/test-rope.mjs --rooms 0       the rooms (or --only one of them, and --say what goes on) the rope of the day is dealt from, by how hard they are: 0, 1 or 2
 *   node tools/test-rope.mjs --days 4 5      whole days, and --deal how they are dealt
 *
 * Whole games, each with its own world, clock and idea of the others. First the
 * rope itself, then what happens when people come and go, and then every level,
 * finished by two, three and four.
 *
 * For the levels one of them moves at a time, as a sliding puzzle: the solver looks
 * for the buttons in that player's own game, with the others where that game believes
 * they are, and then they are pressed for real while the line does its worst.
 */
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { solve } from './solver.mjs';
import { crew, dice } from './crew.mjs';
import { ROPES, F, getRope, ROPE_AT, tie, yard } from '../docs/src/levels/ropes.js';
import { DECK, KNOT_AT, getKnot, knotOf } from '../docs/src/levels/knot.js';
import { dateOf, getDaily } from '../docs/src/levels/daily.js';
import { MADE_AT } from '../docs/src/levels/workshop.js';
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { partyOf } from '../docs/src/levels/party.js';
import { parseLevel } from '../docs/src/sim/level.js';
import { placeOf } from '../docs/src/net/portals.js';
import { piecesOf } from '../docs/src/levels/party.js';
import { BIG, SMALL } from '../docs/src/sim/world.js';
import { LENGTH, clear, lie } from '../docs/src/sim/rope.js';

const LEFT = 1, RIGHT = 2, JUMP = 4, SHIFT = 8;
// All of it is a few minutes' work, so it is dealt out: a process for each level, and two for the rest.
if (process.argv.length === 2) {
  const jobs = [['--rope'], ['--life'], ['--rooms', '2'], ['--rooms', '1'], ['--rooms', '0'], ['--deal'], ['--days', '3', '4'], ...[5, 8, 4, 3, 7, 1, 2, 6].map((i) => ['--levels', '--all', String(i)])];
  let bad = 0;
  const next = async () => { for (let j; (j = jobs.shift());) await new Promise((ok) => { let said = ''; const p = spawn(process.execPath, [fileURLToPath(import.meta.url), ...j]); for (const o of [p.stdout, p.stderr]) o.on('data', (d) => { said += d; }); p.on('close', (code) => { if (code) bad++; process.stdout.write(`${j.join(' ')}\n${said}`); ok(); }); }); };
  await Promise.all(Array.from({ length: Math.max(1, cpus().length) }, next));
  console.log(bad ? `${bad} parts FAILED` : 'the rope holds');
  process.exit(bad ? 1 : 0);
}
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
  tower: (n) => [{ all: 6.5 }, ...each(n, { x: 10, y: 5 }), ...each(n, { x: 14.5, y: 10 }), { who: n - 1, note: 0, x: 15.5, y: 10 }, { all: 15.5 }, ...each(n, { x: 19.6, y: 5, near: 1.1 }), ...each(n, { x: 24, y: 0, near: 1.1 }), { all: 27 }],
  islands: (n) => [{ all: 6.5 }, ...up(n).reverse().map((who, i) => ({ who, note: i ? undefined : 1, x: 13.7, y: 0, near: 0.9 })), { who: n - 1, note: 0, x: 15.6, y: 0, near: 0.9 }, { all: 16.4 }, ...each(n, { x: 23.6, y: 0, near: 0.9 }), { all: 29 }],
  cellar: (n) => [{ all: 6.6 }, { who: 1, x: 7.2, y: 0 }, { who: 0, note: 0, x: 6.6, y: 0 }, { all: 7 }, ...each(n, { x: 14.5, y: 0, near: 0.9 }), { all: 21 }],
  window: (n) => [{ all: 8 }, ...each(n, null).flatMap(({ who }) => [...(who ? [{ who: who - 1, x: 10, y: 0 }] : []), { who, note: who === n - 1 ? 0 : undefined, x: 12, y: 5 }]), { all: 21 }],
  chimney: (n) => [{ all: 9.6 }, { who: n - 1, note: 0, x: 13, y: 6 }, ...each(n - 1, { x: 13, y: 6, near: 0.9 }), { all: 17.8 }, ...each(n, { x: 20.2, y: 0, near: 0.9 }), { all: 23 }],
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

/** A level by its number in the row, or as [what it is called, the level]. */
const levelOf = (i) => (Array.isArray(i) ? i[1] : getRope(i));
const roomsOf = (i, n) => { const l = partyOf(levelOf(i), n); return { l, at: l.pieces.map((p) => p.x) }; };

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
  const c = crew({ n, ...(Array.isArray(i) ? { knot: i } : { rope: i }), ...line });
  c.run(3000);
  const at = c.clock, { l, at: xs } = roomsOf(i, n), worlds = () => c.team.map((p) => p.g.world);
  if (!worlds().every((w) => w.level === l)) return { ok: false, why: `not laid out for ${n}` };
  walk(c, xs[1] + 8);
  const plans = levelOf(i).plan;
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

// ------------------------------------------------------------------ the rope

const RUNS = [{ lag: 30, jitter: 10 }, { lag: 120, jitter: 60 }, { lag: 250, jitter: 150, loss: 0.02 }, { lag: 500, jitter: 300, loss: 0.03 }];
const spread = (list) => Math.max(...list) - Math.min(...list);
const inWall = (w) => { const s = w.s, b = s.big ? BIG : SMALL; return s.dead <= 0 && !s.won && !w.free(s.x, s.y, b.hw - 0.13, b.hh - 0.13); };

/** A cliff twenty high, a drop with a floor, and another cliff. */
function cliff() {
  const TOP = 20, rows = Array.from({ length: 31 }, (_, k) => { const y = 30 - k; return Array.from({ length: 60 }, (_, x) => (y === 0 ? '#' : y === TOP && x === 2 ? '@' : y === TOP && x === 59 ? 'G' : y === TOP + 5 && x === 50 ? '*' : y < TOP && (x < 20 || x >= 34) ? (x === 19 || x === 34 ? '%' : '#') : ' ')).join(''); });
  const l = parseLevel({ id: 'cliff', title: 'cliff', world: 0, rope: true, rooms: [`\n${rows.join('\n')}`] });
  l.place = placeOf('cliff', ['1']); l.pieces = piecesOf(l); l.tied = () => l;
  return l;
}

function rope() {
  const L = cliff(), TOP = 20, out = [];
  // It goes round things, and never through them.
  const way = lie(L, 18.4, TOP + 0.47, 20.6, TOP - 5);
  check('it lies round the corner', way.pts.length === 3 && Math.abs(way.pts[1].x - 20) < 0.1 && way.len > 6 && way.pts.every((p, i) => !i || clear(L, way.pts[i - 1].x, way.pts[i - 1].y, p.x, p.y)), JSON.stringify(way));
  check('nothing goes into a wall', lie(L, 18.4, TOP + 0.47, 10.5, 5.5) === null);
  for (const line of RUNS) {
    const at = `at ${line.lag} ms:`, who = (c, k) => c.team[k].g.world.s, team = (n, seed) => crew({ n, level: L, seed, ...line });
    const over = (c, k) => { const p = c.team[k]; p.mask = RIGHT; c.run(1400); p.mask = 0; };

    let c = team(2, 5), ys = [], xs = [];
    c.place([{ x: 18.4, y: TOP }, { x: 16, y: TOP }]); over(c, 1);
    c.run(3000); c.run(1500, () => { ys.push(who(c, 1).y); xs.push(who(c, 0).x); });
    check(`${at} hanging is still`, spread(ys) < 0.05 && ys[0] < TOP - 4 && ys[0] > TOP - 8.5, `${spread(ys).toFixed(3)} at ${ys[0].toFixed(2)}`);
    check(`${at} and the one who holds stays put`, spread(xs) < 0.05 && Math.abs(xs[0] - 18.4) < 0.3, `${xs[0]}`);
    // Swinging, by leaning into it.
    let far = 0, fast = 0;
    c.team[1].bot = (p) => { const s = p.g.world.s; return s.vx > 0.2 ? RIGHT : s.vx < -0.2 ? LEFT : RIGHT; };
    c.run(5000, () => { far = Math.max(far, who(c, 1).x); fast = Math.max(fast, Math.abs(who(c, 1).vx)); });
    c.team[1].bot = null;
    check(`${at} a swing gets somewhere`, far > 23 && far < 28 && fast < 17, `${far.toFixed(1)} at ${fast.toFixed(1)}`);
    const calm = []; c.run(9000); c.run(1500, () => { calm.push(who(c, 1).x); });
    check(`${at} and dies down`, spread(calm) < 1, `${spread(calm).toFixed(2)}`);
    // Up the rope by hand.
    c.team[1].mask = JUMP; let t = c.clock;
    check(`${at} it can be climbed`, c.run(6000, () => who(c, 1).ground && who(c, 1).y > TOP), `${who(c, 1).x},${who(c, 1).y}`); c.team[1].mask = 0;
    const climb = (c.clock - t) / 1000;

    // Being pulled up, by somebody walking off.
    c = team(2, 6); c.place([{ x: 18.4, y: TOP }, { x: 16, y: TOP }]); over(c, 1); c.run(1200);
    c.team[0].mask = LEFT; t = c.clock; let quick = 0;
    check(`${at} a friend can be hauled up`, c.run(8000, () => { quick = Math.max(quick, who(c, 1).vy); return who(c, 1).ground && who(c, 1).y > TOP; }), `${who(c, 1).x},${who(c, 1).y}`);
    const haul = (c.clock - t) / 1000;
    check(`${at} and not thrown`, quick < 16, `${quick}`);
    c.team[0].mask = 0;

    // Two who want different things.
    c = team(2, 7); c.place([{ x: 7, y: TOP }, { x: 11, y: TOP }]);
    c.team[0].mask = LEFT; c.team[1].mask = RIGHT; let gap = 0; const end = [];
    c.run(4000, () => { gap = Math.max(gap, who(c, 1).x - who(c, 0).x); }); c.run(1500, () => { end.push(who(c, 1).x - who(c, 0).x); });
    check(`${at} two who run apart come to a stop`, gap < 9 + line.lag / 100 && end.at(-1) < 9.5 + line.lag / 120, `${gap.toFixed(1)}, then ${end.at(-1).toFixed(1)}`);
    c.team[0].mask = c.team[1].mask = 0; c.run(1500); const rest = []; c.run(1500, () => { rest.push(who(c, 0).x, who(c, 1).x - 30); });
    const each2 = [0, 1].map((k) => rest.filter((_, i) => i % 2 === k));
    check(`${at} and to rest`, each2.every((k) => spread(k) < 0.05), each2.map((k) => spread(k).toFixed(2)).join());

    // Two hanging side by side on one, then a string of four over the edge.
    c = team(4, 8); c.place([18.4, 16.5, 15.5, 14.5].map((x) => ({ x, y: TOP })));
    for (const p of c.team.slice(1)) p.mask = RIGHT; c.run(3500); for (const p of c.team) p.mask = 0;
    c.run(7000); const hang = c.team.map(() => []); c.run(2000, () => { c.team.forEach((p, k) => { hang[k].push(p.g.world.s.y); }); });
    check(`${at} one holds three`, hang.every((k) => spread(k) < 0.5) && who(c, 0).y > TOP && c.team.every((p) => p.g.world.s.deaths === 0), hang.map((k) => `${k[0].toFixed(1)}±${spread(k).toFixed(2)}`).join(' '));

    // Off both sides of a cliff at once: nobody is up there to hold, and nobody flies.
    let high = -99; c = team(2, 9); c.place([{ x: 18, y: TOP }, { x: 17, y: TOP }]);
    for (const p of c.team) p.mask = RIGHT | JUMP; c.run(400); for (const p of c.team) p.mask = JUMP;
    c.run(6000, () => { high = Math.max(high, who(c, 0).y, who(c, 1).y); });
    check(`${at} nobody climbs a rope that hangs from nobody`, high < TOP + 7 && c.team.every((p) => p.g.world.s.y < TOP), `${high.toFixed(1)}`);
    out.push(`${line.lag} ms: climbed in ${climb.toFixed(1)} s, hauled in ${haul.toFixed(1)} s, ${gap.toFixed(1)} apart at most`);
  }
  // Buttons at random, everywhere.
  let n = 0, top = 0, longest = 0, falls = 0;
  for (let lv = 0; lv < ROPES.length; lv++) for (const k of [2, 3, 4]) for (const line of RUNS.slice(1)) {
    const c = crew({ n: k, rope: lv, seed: lv * 100 + k, ...line }), r = dice(lv * 7 + k + line.lag);
    for (const p of c.team) { let m = 0, left = 0; p.air = 0; p.bot = () => { if (left-- <= 0) { m = (r() < 0.55 ? RIGHT : r() < 0.6 ? LEFT : 0) | (r() < 0.45 ? JUMP : 0) | (r() < 0.12 ? SHIFT : 0); left = 3 + r() * 40; } return m; }; }
    c.run(24000, () => { for (const p of c.team) {
      const w = p.g.world, s = w.s; n++;
      if (!Number.isFinite(s.x + s.y + s.vx + s.vy)) { check(`${ROPES[lv].id} stays a number`, false); return true; }
      if (inWall(w)) { check(`${ROPES[lv].id} for ${k}: out of the walls`, false, `${s.x.toFixed(1)},${s.y.toFixed(1)}`); return true; }
      top = Math.max(top, Math.abs(s.vx), Math.abs(s.vy)); longest = Math.max(longest, s.y > w.h ? ++p.air : (p.air = 0));
    } });
    falls += c.team.reduce((q, p) => q + p.g.world.s.deaths, 0);
  }
  check('nobody is flung away', top <= 27.6 && longest < 240, `${top.toFixed(1)}, ${longest} frames above it all`);
  console.log(`  the rope: ${out.join('; ')}\n  ${(n / 3600).toFixed(0)} minutes of buttons at random, ${falls} falls, ${top.toFixed(0)} tiles a second at the fastest`);
}

// ------------------------------------------------------- coming and going

function life() {
  const line = { lag: 150, jitter: 100, loss: 0.02 }, S = (p) => p.g.world.s, ids = (p) => p.g.world.ropes.map((r) => r.id[0]).join('');
  const start = (n, rope = 1, more = {}) => { const c = crew({ n, rope, seed: 3, ...line, ...more }); c.run(3000); return c; };
  const base = roomsOf(1, 2).at[2];

  let c = start(4);
  check('everybody in one row', c.team.map(ids).join() === 'b,ac,bd,c', c.team.map(ids).join());
  // A menu: the rope lets go of them, and joins up the others.
  c.team[1].g.pause(); c.run(1200);
  check('a menu lets go', c.team.map(ids).join() === 'c,,ad,c', c.team.map(ids).join());
  // The others go on, a long way, and then the menu closes.
  for (const p of [0, 2, 3]) c.team[p].mask = RIGHT;
  c.run(900); for (const p of c.team) p.mask = 0; c.run(400);
  const away = Math.abs(S(c.team[0]).x - S(c.team[1]).x);
  c.team[1].g.resume(); let whipped = 0; c.run(6000, () => { for (const p of c.team) whipped = Math.max(whipped, Math.abs(S(p).vx)); });
  check('and back they are tied in again', c.team.map(ids).join() === 'b,ac,bd,c' && whipped < 14, `${c.team.map(ids).join()} from ${away.toFixed(1)}, ${whipped.toFixed(1)}`);
  check('near the others', c.team.every((p) => Math.abs(S(p).x - S(c.team[0]).x) < 23));

  // Left far behind with a menu open: fetched, not dragged through everything.
  c = start(2); c.team[0].g.pause(); c.run(800);
  Object.assign(S(c.team[1]), { x: base + 15, y: F + 0.5, vx: 0, vy: 0 }); c.team[1].g.world.footing = { x: base + 15, y: F }; c.run(1500);
  c.team[0].g.resume(); c.run(6000);
  check('whoever was left behind is fetched', Math.abs(S(c.team[0]).x - S(c.team[1]).x) < 8 && S(c.team[0]).x > base + 8, `${S(c.team[0]).x.toFixed(1)} ${S(c.team[1]).x.toFixed(1)}`);

  // The page is hidden: no frames at all, once a second at best.
  c = start(3); c.team[1].g.pause(); c.team[1].frames = false; c.run(8000);
  check('a hidden page lets go too', ids(c.team[0]) === 'c' && ids(c.team[2]) === 'a', c.team.map(ids).join());
  c.team[1].frames = true; c.team[1].g.resume(); c.run(4000);
  check('and is tied in when somebody looks', c.team.map(ids).join() === 'b,ac,b', c.team.map(ids).join());

  // The line goes dead while somebody hangs from it.
  c = start(2); c.place([{ x: base + 7.2, y: F }, { x: base + 5, y: F }]); c.team[1].mask = RIGHT; c.run(1500); c.team[1].mask = 0; c.run(1500);
  check('hanging in the well', S(c.team[1]).y < F - 3, `${S(c.team[1]).y}`);
  c.team[0].cut = true; c.run(2000); const still = c.team[1].g.world.ropes.length; c.run(2500);
  check('a silent friend lets go, but not at once', still === 1 && !c.team[1].g.world.ropes.length);
  c.run(4000);
  check('who falls then is alone, and all right', S(c.team[1]).dead <= 0 && S(c.team[1]).y > F && c.team[1].g.tied && !c.team[1].net.here().length && !c.team[1].g.world.ropes.length, `${S(c.team[1]).x},${S(c.team[1]).y}`);
  c.run(3000);
  check('and the level is for one', c.team[1].g.world.level.party === 1, `${c.team[1].g.world.level.party}`);
  c.team[0].cut = false; c.run(5000);
  check('until the line is back', c.team.map(ids).join() === 'b,a' && c.team.every((p) => p.g.world.level.party === 2), c.team.map(ids).join());

  // Somebody leaves for good, from the middle of the row.
  c = start(3); c.team[1].net.leave(); c.team[1].g.net.at(null); c.run(12000);
  check('the row closes up', ids(c.team[0]) === 'c' && ids(c.team[2]) === 'a' && c.team[0].g.world.level.party === 2, `${c.team.map(ids).join()} ${c.team[0].g.world.level.party}`);

  // Somebody turns up halfway. The desk puts them down beside a friend; this is what it calls.
  c = start(2); c.place([{ x: base + 14.5, y: F }, { x: base + 15.5, y: F }]);
  const d = c.add('dddddddddddddddd'); d.net._enter(c.team[0].net.room); c.run(1200); d.g.land([...d.net.friends.values()][0].footings()); c.run(3500);
  check('somebody new is tied in where we are', c.team.map(ids).join() === 'b,ad,b' && Math.abs(S(d).x - S(c.team[1]).x) < 7.6 && c.team.every((p) => p.g.world.level.party === 3), `${c.team.map(ids).join()} ${c.team.map((p) => S(p).x.toFixed(1)).join()}`);

  // One falls while the others stand.
  c = start(3); c.place([{ x: base + 5, y: F }, { x: base + 6, y: F }, { x: base + 4, y: F }]);
  c.team[2].g.world._die('thorn'); c.run(2500);
  check('one falls, and is back beside a friend', S(c.team[2]).deaths === 1 && S(c.team[2]).ground && Math.min(...[0, 1].map((k) => Math.abs(S(c.team[2]).x - S(c.team[k]).x))) < 2 && ids(c.team[2]) === 'b', `${S(c.team[2]).x - base}`);
  check('and nobody else noticed', [0, 1].every((k) => S(c.team[k]).deaths === 0 && Math.abs(S(c.team[k]).x - base - 5 - k) < 1));

  // Everybody falls: back to the last bell, whoever it was that rang it.
  c = start(2); c.place([{ x: base + 1.5, y: F }, { x: base + 5, y: F }]); c.run(500);
  check('a bell rung by one is rung for all', c.team.every((p) => S(p).bell === 0), c.team.map((p) => S(p).bell).join());
  c.place([{ x: base + 10.4, y: 5 }, { x: base + 10.6, y: 5 }]); c.run(500);
  check('everybody falls, and is back at the bell', c.team.every((p) => S(p).deaths >= 1 && S(p).ground && S(p).y > F && Math.abs(S(p).x - base - 1.5) < 5), c.team.map((p) => `${S(p).deaths} ${(S(p).x - base).toFixed(1)},${S(p).y.toFixed(1)}`).join(' | '));

  // A note counts once somebody has stood on firm ground with it.
  c = start(2); c.place([{ x: base + 7.2, y: F }, { x: base + 5, y: F }]);
  const w = c.team[1].g.world, note = w.level.notes.findIndex((k) => k.x > base);
  Object.assign(w.s, { x: w.level.notes[note].x, y: w.level.notes[note].y, vy: 0, ground: false }); c.run(150);
  check('a note in the air is ours alone', (w.s.notes & (1 << note)) !== 0 && !(w.found & (1 << note)));
  w._die('thorn'); c.run(1500);
  check('and lost with whoever had it', !(w.s.notes & (1 << note)) && !(S(c.team[0]).notes & (1 << note)));
  w.s.notes |= 1 << note; w.s.fresh = 0; c.run(1500);
  check('and once it is brought back it is everybody’s', (S(c.team[0]).notes & (1 << note)) !== 0);

  // Somebody starts over.
  c = start(2); c.place([{ x: base + 5, y: F }, { x: base + 4, y: F }]);
  c.team[0].g.restart(); c.run(1500);
  check('starting over unties', !c.team[0].g.world.ropes.length && !c.team[1].g.world.ropes.length && c.team[1].g.world.s.dead <= 0);
  c.team[1].g.loadRope(1, c.team[0].g.round); c.run(4000);
  check('and joining in ties again', c.team.map(ids).join() === 'b,a', c.team.map(ids).join());

  // Asleep at the keys.
  c = start(2, 0); const flat = roomsOf(0, 2).at[1]; c.place([{ x: flat + 3, y: F }, { x: flat + 8, y: F }]);
  c.run(21000); const slept = S(c.team[0]).x; c.team[1].mask = RIGHT; c.run(2500); c.team[1].mask = 0;
  check('whoever nods off can be towed', S(c.team[0]).x > slept + 1, `${(S(c.team[0]).x - slept).toFixed(1)}`);

  // Alone there is a wall in the way, all the way up, so nobody sets out on something they can't finish.
  check('alone, the yard is shut', ROPES.every((_, i) => { const l = getRope(i), x = l.pieces[2].x - 1; for (let y = F; y < l.h; y++) if (l.tiles[y * l.w + x] !== 2) return false; return [2, 3, 4].every((n) => !partyOf(l, n).tiles[F * partyOf(l, n).w + x]); }));

  // The campaign has no ropes in it, and old copies of the game know nothing of these levels.
  c = start(2); c.team[0].g.load(0); c.team[1].g.load(0); c.run(2500);
  check('no ropes anywhere else', c.team.every((p) => p.g.world.level === partyOf(getLevel(0), 2) && !p.g.world.ropes.length));
  check('their numbers are out of the way', ROPE_AT > 1000 + 40000 && ROPE_AT + ROPES.length <= 60000 && LEVELS.length < 1000);
  check('and so are their names', new Set([...ROPES.map((_, i) => getRope(i).place), ...LEVELS.map((_, i) => getLevel(i).place)]).size === ROPES.length + LEVELS.length);
}

// ------------------------------------------------------- the rope of the day

/** One room, between the yard and the way out. */
const alone = (room) => { const meta = { id: 'k0', day: 1, title: 'room', world: 0, bpm: 104, rope: true, nth: -1, nthRope: -1, seed: 1, last: true }; return [meta, tie(meta, { rooms: [yard('x'), room] })]; };

/** How the days are dealt. */
function deal() {
  const YEARS = 366 * 3, seen = new Map(), art = (room, n) => JSON.stringify(room(n).art);
  let was = [];
  for (let day = 1; day <= YEARS; day++) {
    const { meta, rooms } = knotOf(day), names = rooms.slice(1).map((r) => JSON.stringify(r.plan)), fun = dateOf(day).getUTCDay();
    if (new Set(names).size !== names.length || names.some((k) => was.includes(k))) check(`day ${day}: nothing twice, nor again the day after`, false, `${was} then ${names}`);
    if (names.length !== [4, 2, 3, 3, 3, 3, 4][fun]) check(`day ${day}: as long as a ${dateOf(day).toDateString().slice(0, 3)} should be`, false, names.length);
    if (meta.world === knotOf(day + 1).meta.world || meta.world === getDaily(day)[0].world) check(`day ${day}: a world of its own`, false);
    for (const k of names) seen.set(k, (seen.get(k) || 0) + 1);
    was = names;
  }
  check('dealt for three years', true);
  check('every room gets its turn', seen.size === DECK.flat().length && Math.min(...seen.values()) > YEARS / 20, JSON.stringify([...seen]));
  // A day is its rooms in a row and nothing else, so that what is true of them is true of it.
  for (let day = 1; day <= 90; day++) {
    const { rooms } = knotOf(day), [meta, level] = getKnot(day);
    for (const n of [1, 2, 3, 4]) {
      const l = partyOf(level, n), same = rooms.every((room, i) => l.data.rooms[i + 1].replace(/[α-ω]/g, 'α') === room(n).art.replace(/[α-ω]/g, 'α'));
      if (!same || l.data.rooms.length !== rooms.length + 2 || l.notes.length > 12 || l.bells.length !== rooms.length - 1 || l.channels.length > 16 || l.place !== level.place) check(`day ${day} for ${n} is the rooms it is made of`, false, `${l.notes.length} notes, ${l.channels.length} channels`);
      if (n > 1 && (l.noteIds.length !== level.notes.length || new Set(l.noteIds).size !== level.notes.length || l.noteIds.includes(-1))) check(`day ${day} for ${n}: the same notes`, false, l.noteIds.join());
    }
    const x = level.pieces[2].x - 1; let shut = true;
    for (let y = F; y < level.h; y++) if (level.tiles[y * level.w + x] !== 2) shut = false;
    check(`day ${day}: alone, the yard is shut`, shut && meta.rope && level.data.rope);
  }
  // Every room starts and ends on the flat, with room to stand.
  for (const room of DECK.flat()) for (const n of [2, 3, 4]) {
    const rows = room(n).art.split('\n').slice(1), top = rows.length - 1 - F, floor = top + 1, free = (x) => rows[top][x] !== '#' && rows[top][x] !== '%' && rows[top - 1][x] === ' ', w = rows[0].length;
    check(`${room.plan} for ${n}: flat at both ends, with a bell`, [0, 1, 2].every((x) => rows[floor][x] === '#' && free(x)) && [1, 2, 3].every((k) => rows[floor][w - k] === '#' && free(w - k)) && rows[top][1] === 'B', rows.slice(top - 1, floor + 1).join('|'));
  }
  const places = Array.from({ length: 400 }, (_, i) => getKnot(i + 1)[1].place);
  check('no two days are called the same', new Set([...places, ...ROPES.map((_, i) => getRope(i).place)]).size === 400 + ROPES.length);
  check('nor have they a number that means something else', KNOT_AT > ROPE_AT + ROPES.length && KNOT_AT + 366 * 16 < MADE_AT);
  // Who finishes one stays there: there is no next.
  const c = crew({ n: 2, knot: 2 }); c.run(2500);
  check('it leads nowhere', c.team.every((p) => p.g._after() === -1 && p.g.where === KNOT_AT + 2 && p.g.tied && p.g.roped));
}

const part = ['--rope', '--life', '--rooms', '--days', '--deal'].some((k) => args.includes(k));
if (part ? args.includes('--rope') : !only) rope();
if (part ? args.includes('--life') : !only) life();
if (args.includes('--deal')) deal();

const LINES = [{ lag: 30, jitter: 20 }, { lag: 180, jitter: 120, loss: 0.02 }, { lag: 380, jitter: 250, loss: 0.03 }];
if (args.includes('--rooms')) for (const [hard, rooms] of DECK.entries()) for (const room of rooms) {
  if ((some.length && !some.includes(hard)) || (args.includes('--only') && args[args.indexOf('--only') + 1] !== room.plan[0])) continue;
  for (const n of [2, 3, 4]) for (const line of LINES) {
    const r = playLevel(alone(room), n, { ...line, seed: 7 + n }, args.includes('--say') ? (s) => console.log(`       ${s}`) : null), name = room.plan.map((k) => (typeof k === 'string' ? k : JSON.stringify(k))).join(' ');
    check(`${name} for ${n} at ${line.lag} ms`, r.ok, r.why);
    if (r.ok) console.log(`  ok   ${name.padEnd(26)} for ${n} at ${String(line.lag).padStart(3)} ms: ${r.time.toFixed(0)} s, ${r.deaths} falls`);
  }
}
if (args.includes('--days')) for (const a of args.filter((k) => /^\d+$/.test(k))) for (const n of [2, 3, 4]) {
  const day = getKnot(+a), r = playLevel(day, n, { ...LINES[1], seed: +a + n }, null);
  check(`day ${a} ${day[0].title} for ${n}`, r.ok, r.why);
  if (r.ok) console.log(`  ok   day ${a} ${day[0].title.padEnd(18)} for ${n}: ${r.time.toFixed(0)} s, ${r.deaths} falls`);
}
if (!part) for (let i = 0; i < ROPES.length; i++) {
  if ((some.length && !some.includes(i + 1)) || ROPES[i].boss) continue;      // the stork has tests of its own
  for (const n of [2, 3, 4]) for (const line of only && !args.includes('--all') ? LINES.slice(1, 2) : LINES) {
    const t0 = Date.now(), r = playLevel(i, n, { ...line, seed: i * 10 + n }, only ? (s) => console.log(`       ${s}`) : null);
    check(`${ROPES[i].id} ${ROPES[i].title} for ${n} at ${line.lag} ms`, r.ok, r.why);
    if (r.ok) console.log(`  ok   ${ROPES[i].id} ${ROPES[i].title.padEnd(16)} for ${n} at ${String(line.lag).padStart(3)} ms: ${r.time.toFixed(0)} s, ${r.deaths} falls (${Date.now() - t0} ms)`);
  }
}
console.log(failed ? `${failed} FAILED` : `all good: ${checks} checks`);
process.exit(failed ? 1 : 0);
