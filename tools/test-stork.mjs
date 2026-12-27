/**
 * The stork at the end of the rope, fought by whole games on a bad line.
 *
 *   node tools/test-stork.mjs            everything
 *   node tools/test-stork.mjs --tell     and say what happens in each fight
 *
 * The players here are as good as somebody who has understood it: they see what is
 * on their own screen, act on it a quarter of a second later, and do not talk.
 */
import { crew, dice } from './crew.mjs';
import { ROPES, F, getRope } from '../docs/src/levels/ropes.js';
import { partyOf } from '../docs/src/levels/party.js';
import { bossView, fallen, follow } from '../docs/src/sim/boss.js';
import { BIG, SMALL, World } from '../docs/src/sim/world.js';
import { across, headOf, isStuck } from '../docs/src/sim/stork.js';

const LEFT = 1, RIGHT = 2, JUMP = 4, SHIFT = 8, AT = ROPES.length - 1, tell = process.argv.includes('--tell');
let failed = 0, checks = 0;
const check = (name, ok, detail = '') => { checks++; if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };
const S = (p) => p.g.world.s, B = (p) => S(p).boss, L = (c) => c.team[0].g.world.level.party;

/** Somebody who knows what to do. `late` is how long they take to see it, in ms. */
function player(c, p, i, late = 250) {
  const seen = [];
  return () => {
    const w = p.g.world, s = w.s, b = s.boss;
    seen.push({ at: c.clock, b: { ...b } });
    while (seen.length > 1 && seen[1].at <= c.clock - late) seen.shift();
    if (s.dead > 0 || !b) return 0;
    const now = seen[0].b, side = i % 2 ? 1 : -1, to = (x, near = 0.35) => (x > s.x + near ? RIGHT : x < s.x - near ? LEFT : 0), grow = s.big || !s.ground ? 0 : (c.clock % 400 < 60 ? SHIFT : 0);
    const loose = s.loose.findIndex((n, k) => n && !(s.notes & (1 << k)) && w.tick >= n.at);
    if (loose >= 0) return to(s.loose[loose].x) | grow;
    if (w.open) return RIGHT | (c.clock % 1100 < 200 ? JUMP : 0);
    if (now.mode === 'sleep') return to(now.x - 8 - i, 0.6) | grow;
    if (now.mode === 'down') {
      const h = headOf(now), mine = i === 0 || Math.abs(s.x - h.x) < 3;
      if (now.reel > 0) return 0;
      if (!mine) return to(h.x - now.face * (3 + i), 0.8) | grow;
      return to(h.x, 0.25) | grow | (s.ground ? (Math.abs(s.x - h.x) < 2.4 && c.clock % 700 < 420 ? JUMP : 0) : s.vy > 0 ? JUMP : 0);
    }
    if (now.mode === 'peck' && now.stage < 2) {
      if (Math.abs(s.x - now.from) < 1.7) return (s.x - now.x) * side > 0 ? (side > 0 ? RIGHT : LEFT) : s.x < now.from ? LEFT : RIGHT;
      return to(now.x + side * 5.4, 0.5) | grow;
    }
    if (isStuck(now)) {
      // Pull once somebody we are tied to is on the other side. Until then, leave them the rope to get there.
      const over = [w.row[w.row.indexOf(w.id) - 1], w.row[w.row.indexOf(w.id) + 1]].some((id) => { const k = w.crowd.find((q) => q.id === id); return k && (k.x - now.x) * side < -0.9; });
      return ((s.x - now.x) * side < 1.5 || over ? (side > 0 ? RIGHT : LEFT) : to(now.x + side * 2.2)) | grow;
    }
    return to(now.x + side * 4.6, 0.6) | grow;
  };
}

/** @returns {{ok:boolean, time:number, deaths:number, falls:number, missed:number}} */
function fight(n, line, seed, { late = 250, ms = 150000, bots = player, each = null } = {}) {
  const c = crew({ n, rope: AT, seed, ...line }); c.run(3500);
  c.team.forEach((p, i) => { p.bot = bots(c, p, i, late); });
  const t0 = c.clock, out = { falls: 0, missed: 0, apart: 0, log: [] }; let was = '';
  const why = out.why = {};
  for (const p of c.team) { const w = p.g.world; w.emit = (type, d) => { if (type === 'die') { const b = w.s.boss, k = `${d.cause} ${b.mode}${b.stage}`; why[k] = (why[k] || 0) + 1; } return World.prototype.emit.call(w, type, d); }; }
  const ok = c.run(ms, () => {
    const b = B(c.team[0]), m = b.reel > 0 ? 'hit' : b.mode;
    if (m !== was) { if (m === 'down') out.falls++; if (was === 'down' && m !== 'hit' && m !== 'free') out.missed++; out.log.push(`${((c.clock - t0) / 1000).toFixed(1)} ${m}`); was = m; }
    // Do they see the same thing? Not for long if they don't.
    if (c.team.some((p) => (B(p).mode === 'down') !== (B(c.team[0]).mode === 'down'))) out.apart++; else out.split = Math.max(out.split || 0, out.apart), out.apart = 0;
    each?.(c, out);
    return c.team.every((p) => S(p).won);
  });
  return { ok, time: (c.clock - t0) / 1000, deaths: c.team.reduce((q, p) => q + S(p).deaths, 0), hits: c.team.map((p) => B(p).hits).join(), ...out, c };
}

const LINES = [{ lag: 30, jitter: 20 }, { lag: 150, jitter: 100, loss: 0.02 }, { lag: 300, jitter: 200, loss: 0.03 }];
for (const n of [2, 3, 4]) for (const line of LINES) {
  const all = [1, 2, 3].map((k) => fight(n, line, n * 100 + line.lag + k)), sum = (f) => all.reduce((q, r) => q + f(r), 0);
  check(`${n} at ${line.lag} ms bring it down`, all.every((r) => r.ok), all.map((r) => `${r.hits} in ${r.time.toFixed(0)} s, ${r.falls} falls: ${r.log.slice(-8).join(' ')}`).join(' | '));
  console.log(`  ${n} at ${String(line.lag).padStart(3)} ms: ${all.map((r) => r.time.toFixed(0)).join(', ')} s; it fell ${sum((r) => r.falls)} times and got up ${sum((r) => r.missed)}; ${sum((r) => r.deaths)} deaths; at odds for ${(Math.max(...all.map((r) => r.split || 0)) / 60).toFixed(2)} s at most`);
  if (tell) console.log(`     ${all.map((r) => JSON.stringify(r.why)).join(' ')}\n     ${all[0].log.join(', ').slice(0, 700)}`);
}
// ------------------------------------------------------- when it does not go to plan
const line = { lag: 150, jitter: 100, loss: 0.02 }, start = (n, seed, more = {}) => { const c = crew({ n, rope: AT, seed, ...line, ...more }); c.run(3500); return c; };
const play = (c) => c.team.forEach((p, i) => { p.bot = player(c, p, i); }), idle = (c) => c.team.forEach((p) => { p.bot = null; p.mask = 0; });
const won = (c, ms = 150000) => c.run(ms, () => c.team.every((p) => S(p).won)), hits = (c) => c.team.map((p) => B(p).hits).join();
const until = (c, h) => c.run(90000, () => c.team.every((p) => B(p).hits >= h && B(p).reel <= 0));
const sane = (c) => c.team.every((p) => { const s = S(p), b = s.boss, l = p.g.world.level, h = headOf(b); return Number.isFinite(s.x + s.y + s.vx + s.vy + b.x + b.t + b.to + b.from) && b.x > l.pieces[2].x && b.x < l.pieces[3].x && b.y === F && (!h || b.mode !== 'down' || (h.x > l.pieces[2].x && h.x < l.pieces[3].x + 1)); });

{ // Somebody goes, and then another.
  const c = start(4, 5); play(c); until(c, 1);
  for (const k of [3, 2]) { const p = c.team[k]; p.net.leave(); p.net.at(null); c.team.splice(k, 1); c.run(12000); play(c); }
  check('two who are left can finish it', L(c) === 2 && won(c), `${L(c)} ${hits(c)}`);
}
{ // Alone it is nothing to be afraid of, and it remembers what it has been through.
  const c = start(2, 6); play(c); until(c, 1); idle(c);
  c.team[1].net.leave(); c.team[1].net.at(null); const [a, b] = c.team; c.team.splice(1, 1); c.run(16000); const at = S(a).deaths; c.run(20000);
  check('left alone, it sleeps', B(a).mode === 'sleep' && S(a).deaths === at && B(a).hits === 1 && L(c) === 1, `${B(a).mode} ${B(a).hits} ${L(c)}`);
  void b; const d = c.add('dddddddddddddddd'); d.net._enter(a.net.room); c.run(1500); d.g.land([...d.net.friends.values()][0].footings()); c.run(4000); play(c);
  check('and with somebody new it goes on from there', won(c), `${hits(c)} ${c.team.map((p) => B(p).mode).join()}`);
}
{ // Somebody turns up halfway.
  const c = start(2, 7); play(c); until(c, 1);
  const d = c.add('dddddddddddddddd'); d.net._enter(c.team[0].net.room); c.run(1200); d.g.land([...d.net.friends.values()][0].footings()); c.run(3500); play(c);
  check('a third can join in', c.team.every((p) => B(p).hits >= 1) && won(c), hits(c));
}
{ // A menu, in the middle of it.
  const c = start(3, 8); play(c); until(c, 1); c.team[1].g.pause(); c.team[1].bot = null; c.run(20000);
  const two = c.team.filter((_, k) => k !== 1).every((p) => B(p).hits >= 2 || p.g.world.row.length === 2);
  c.team[1].g.resume(); play(c); check('a menu stops nobody', two && won(c), hits(c));
}
{ // Nobody does anything, for a minute. Then they do.
  const c = start(2, 9); for (const p of c.team) { S(p).x = p.g.world.level.boss.x - 6; S(p).started = true; p.g.tether.ends.clear(); }
  c.run(60000); check('it wakes, and nothing is lost by standing there', c.team.every((p) => B(p).mode !== 'sleep') && sane(c) && hits(c) === '0,0', c.team.map((p) => B(p).mode).join()); play(c); check('and it can still be done', won(c), hits(c));
}
{ // One who understands it and one who only runs about.
  const c = start(2, 10), r = dice(3); let m = 0, left = 0; c.team[0].bot = player(c, c.team[0], 0); c.team[1].bot = () => { if (left-- <= 0) { m = (r() < 0.5 ? RIGHT : LEFT) | (r() < 0.3 ? JUMP : 0); left = 20 + r() * 60; } return m; };
  c.run(120000); check('nobody gets stuck with somebody who only runs about', sane(c)); play(c); check('nor for good', won(c), hits(c));
}
let frames = 0;
for (const n of [2, 3, 4]) for (let seed = 1; seed <= 3; seed++) {
  const c = start(n, seed * 40, { lag: seed * 120 }), r = dice(seed * 9 + n);
  for (const p of c.team) { let m = 0, left = 0; S(p).x = 60; S(p).started = true; p.g.tether.ends.clear(); p.bot = () => { if (left-- <= 0) { m = (r() < 0.5 ? RIGHT : r() < 0.8 ? LEFT : 0) | (r() < 0.45 ? JUMP : 0) | (r() < 0.12 ? SHIFT : 0); left = 3 + r() * 40; } return m; }; }
  c.run(40000, () => { frames += n; if (!sane(c)) { check(`buttons at random, ${n} of them, ${seed}`, false, JSON.stringify(c.team.map((p) => B(p)))); return true; }
    for (const p of c.team) { const w = p.g.world, s = w.s, b = s.big ? BIG : SMALL; if (s.dead <= 0 && !w.free(s.x, s.y, b.hw - 0.13, b.hh - 0.13)) { check(`out of the walls, ${n} ${seed}`, false, `${s.x},${s.y}`); return true; } } });
  check(`every note is a hit, ${n} ${seed}`, c.team.every((p) => S(p).loose.filter(Boolean).length === B(p).hits));
}
{ // Who counts as pulling, and who can hurt it.
  const l = partyOf(getRope(AT), 2), w = new World(l), b = w.s.boss, put = (x, big = true) => Object.assign(w.s, { x, y: F + 0.5, big, started: true, vx: 0, vy: 0 }), other = (x, y = F + 0.5) => { w.crowd = [{ id: 'b', x, y, big: true, ground: true }]; };
  w.id = 'a'; w.row = ['a', 'b']; put(b.x - 4); const at = (x, y) => { other(x, y); return across(w); };
  check('either side of it, and tight', at(b.x + 4) === 1 && at(b.x + 2) === 0 && at(b.x - 9) === 0 && at(b.x + 4, F + 5) === 0);
  w.row = ['a', 'b', 'c']; check('half of the ropes is half of the work', at(b.x + 4) === 0.5); w.row = ['a']; check('alone there is nobody to pull with', at(b.x + 4) === 0); w.row = ['a', 'b'];
  for (const [big, stage, want] of [[true, 1, 1], [false, 1, 0], [true, 0, 0]]) {
    const v = new World(l); v.id = 'a'; v.row = ['a', 'b']; v.crowd = [{ id: 'b', x: b.x + 4, y: F + 0.5, big: true, ground: true }]; Object.assign(v.s.boss, { mode: 'down', stage, t: 0.1 + stage, open: stage === 1, i: 1, face: -1 });
    const h = headOf(v.s.boss); Object.assign(v.s, { x: h.x, y: h.top + 1, vy: -6, big, started: true }); for (let i = 0; i < 40; i++) v.step(0);
    check(`coming down on its head ${big ? 'big' : 'small'}, ${stage ? 'lying' : 'falling'}`, v.s.boss.hits === want && v.s.dead <= 0, `${v.s.boss.hits}`);
  }
  // Strangers can say what they like about it.
  const r = dice(5), v = new World(l); v.id = 'b'; v.row = ['a', 'b']; v.crowd = [{ id: 'a', x: b.x + 4, y: F + 0.5, big: true, ground: true }]; Object.assign(v.s, { x: b.x - 6, y: F + 0.5, started: true }); let ok = true;
  for (let i = 0; i < 4000 && ok; i++) {
    v.shield = 1; if (i % 3 === 0) { const say = Array.from({ length: 11 }, (_, k) => (k === 10 ? v.s.boss.hits : r() < 0.5 ? Math.floor(r() * 16) - 1 : Math.floor((r() - 0.5) * 120000))); fallen(say); follow(v, say, 0.12); }
    v.step(0); const q = v.s.boss; ok = Number.isFinite(q.x + q.t + q.from + q.to) && q.x >= 30 && q.x <= v.w && q.hits === 0 && bossView(q).every(Number.isInteger);
  }
  check('nothing a stranger says can break it', ok, JSON.stringify(v.s.boss));
}
console.log(failed ? `${failed} FAILED` : `all good: ${checks} checks on the stork, ${(frames / 3600).toFixed(0)} minutes of buttons at random`);
process.exit(failed ? 1 : 0);
