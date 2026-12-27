/**
 * Levels that people made, played by more than one: the way there, the room that
 * is added for company, the rope if its maker wants one, and the way out.
 * Whole games on a line that takes its time, as in test-rope.
 */
import { crew, dice } from './crew.mjs';
import { solve } from './solver.mjs';
import { MADE_AT, PIECES, STAMP, build, fresh, pack, posted, problem, proven, unpack } from '../docs/src/levels/workshop.js';
import { partyOf } from '../docs/src/levels/party.js';
import { levelFor } from '../docs/src/render/scenery.level.js';
import { ROPES, ROPE_AT } from '../docs/src/levels/ropes.js';
import { BIG, SMALL, World } from '../docs/src/sim/world.js';
const { PortalDesk } = await import('../docs/src/ui/portal.js');

const LEFT = 1, RIGHT = 2, JUMP = 4, SHIFT = 8;
let failed = 0, checks = 0;
const check = (name, ok, detail = '') => { checks++; if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };
const S = (p) => p.g.world.s, L = (p) => p.g.world.level;
const out = (draft) => { const [data, level] = build(draft); return posted({ draft, data, level, time: 12 }, 'x'.repeat(30)); };
/** Something nobody would call a good level, with a bit of everything in it. */
function scribble(seed, more = {}) {
  const r = dice(seed), d = { ...fresh(seed % 6), title: ['', 'Ev', 'Zor yol', 'abc'][seed % 4], ...more }, w = d.rows[0].length, g = d.rows.map((k) => [...k]);
  const all = PIECES.flatMap(([, list]) => list.map(([ch]) => ch)).filter((ch) => !'*axyz'.includes(ch));
  for (let n = 0; n < 26; n++) { const ch = all[Math.floor(r() * all.length)], [sw, sh] = STAMP[ch] || [1, 1], x = 3 + Math.floor(r() * (w - 8 - sw)), y = 3 + Math.floor(r() * 9); if (g.slice(y, y + sh).every((k) => k.slice(x, x + sw).every((c) => c === ' '))) g[y][x] = ch; }
  for (let n = 0; n < 5; n++) { const x = 3 + Math.floor(r() * (w - 12)), y = 3 + Math.floor(r() * 6), len = 2 + Math.floor(r() * 5); for (let k = 0; k < len; k++) if (g[y][x + k] === ' ') g[y][x + k] = '#'; }
  d.rows = g.map((k) => k.join(''));
  return d;
}

// --- one level, whoever opens it
const plain = fresh(2), roped = { ...fresh(2), rope: true };
{
  const a = out(plain), b = out(roped);
  check('with a rope it is another level', a.level.place !== b.level.place && a.level.place === out({ ...plain, title: 'Another name' }).level.place);
  const { level } = b, r = solve(level, { budget: 60000 });
  check('it can be finished alone, rope or not', r.ok);
  check('nobody has finished it yet', proven(level, null) === null);
}
for (let seed = 1; seed <= 40; seed++) for (const rope of [false, true]) {
  const d = scribble(seed, { rope }), p = out(d);
  if (problem(d)) continue;
  for (const n of [2, 3, 4]) {
    const here = partyOf(p.level, n), drawn = levelFor({ data: p.meta.plain, party: n });
    check(`drawing ${seed} for ${n}: what is drawn is what is there`, here.data.rooms.join('\n') === drawn.data.rooms.join('\n') && JSON.stringify(here.duets) === JSON.stringify(drawn.duets));
    check(`drawing ${seed} for ${n}: ${rope ? 'nothing is added on a rope' : 'at most one room is added'}`, rope ? here.w === p.level.w && !here.duets.length && here.data.rope : here.duets.length <= 1 && !here.data.rope);
    check(`drawing ${seed} for ${n}: every note has a number`, (here.noteIds || []).length === here.notes.length && new Set(here.noteIds).size === here.notes.length);
  }
}

// The room at the end: always one that takes two, whatever the level is called and however low it ends.
{
  const seen = new Set();
  for (let k = 0; k < 60; k++) for (const b of [1, 2, 3, 4, 9]) {
    const [d] = partyOf(out({ ...fresh(0), title: `Ad ${k}`, b }).level, 2).duets;
    check(`a room at height ${b} for "Ad ${k}"`, b === 1 ? !d : d?.name && !(d.name === 'bridge' && b < 4) && d.y === b, `${d?.name}`);
    if (d) seen.add(d.name);
  }
  check('all seven of them turn up', seen.size === 7, [...seen].join());
}

// --- whole games
for (const n of [2, 3, 4]) for (const lag of [40, 250]) for (const rope of [false, true]) {
  const at = `${rope ? 'roped' : 'free'} for ${n} at ${lag} ms:`, post = out(rope ? roped : plain), c = crew({ n, post, lag, jitter: lag / 2, loss: 0.01, seed: n + lag });
  c.run(3500);
  check(`${at} together`, c.team.every((p) => L(p).party === n && L(p) === L(c.team[0]) && p.g.where === MADE_AT), c.team.map((p) => L(p).party).join());
  check(`${at} ${rope ? 'tied in a row' : 'nobody is tied'}`, c.team.every((p, i) => p.g.world.ropes.length === (rope ? (i > 0) + (i < n - 1) : 0)), c.team.map((p) => p.g.world.ropes.length).join());
  // A note found by one is found by all, and then out by the way out.
  const l = L(c.team[0]), k = l.notes[0];
  Object.assign(S(c.team[0]), { x: k.x, y: k.y, ground: false, started: true }); for (const p of c.team.slice(1)) Object.assign(S(p), { x: k.x - 2, y: k.y, started: true }); c.run(2500);
  check(`${at} its note is everybody's`, c.team.every((p) => p.g.world.found & 1));
  for (const p of c.team) { const w = p.g.world; w.settle(255, 65535); w.gift(65535, 0); }
  const said = c.team.map(() => null); c.team.forEach((p, i) => { p.g.on.team = (r) => { said[i] = r; }; p.g.save.recordTeam = () => { said[i] = 'written down'; }; });
  for (const p of c.team) { const w = p.g.world; Object.assign(w.s, { x: w.w - 5, y: L(p).exit.y + 0.6, vx: 0, vy: 0, big: true }); p.g.tether.ends.clear(); }
  c.run(1200); for (const p of c.team) p.mask = RIGHT; c.run(5000);
  check(`${at} out together`, c.team.every((p) => S(p).won), c.team.map((p) => `${S(p).x.toFixed(1)} of ${p.g.world.w}`).join());
}
{
  // Somebody goes: whoever is left has the level as it was made.
  const c = crew({ n: 2, post: out(plain), lag: 100 }); c.run(3000); c.team[1].net.leave(); c.team[1].net.at(null); c.run(12000);
  check('alone again', L(c.team[0]).party === 1 && L(c.team[0]).w === out(plain).level.w);
}
// Buttons at random, tied together, in things nobody thought about.
let frames = 0, falls = 0, dug = 0;
for (let seed = 1; seed <= 24; seed++) {
  const d = scribble(seed, { rope: true });
  if (problem(d)) continue;
  const n = 2 + (seed % 3), c = crew({ n, post: out(d), lag: 60 + (seed % 4) * 110, jitter: 90, loss: 0.02, seed }), r = dice(seed * 31);
  for (const p of c.team) { let m = 0, left = 0; p.in = 0; p.bot = () => { if (left-- <= 0) { m = (r() < 0.6 ? RIGHT : r() < 0.5 ? LEFT : 0) | (r() < 0.45 ? JUMP : 0) | (r() < 0.15 ? SHIFT : 0); left = 3 + r() * 40; } return m; }; }
  c.run(26000, () => { for (const p of c.team) {
    const w = p.g.world, s = w.s, b = s.big ? BIG : SMALL; frames++;
    if (!Number.isFinite(s.x + s.y + s.vx + s.vy)) { check(`drawing ${seed} stays a number`, false); return true; }
    // A block may come up round somebody for a moment. Not for good.
    if (s.dead <= 0 && s.horn < 0 && !w.free(s.x, s.y, b.hw - 0.13, b.hh - 0.13)) { if (++p.in > 90) { dug++; check(`drawing ${seed} for ${n}: out of the walls`, false, `${s.x.toFixed(1)},${s.y.toFixed(1)}`); return true; } } else p.in = 0;
  } });
  falls += c.team.reduce((q, p) => q + S(p).deaths, 0);
}

// --- addresses
{
  const d = { ...fresh(1), title: 'Köprü “iki”', rope: true };
  const g = { where: MADE_AT, meta: {}, mode: 'play', kind: 'post' }, desk = new PortalDesk({ game: g, save: {}, stage: {}, audio: {}, toast() {}, enter() {} }), id = '0123456789abcdef', now = Math.floor(Date.now() / 6e4).toString(36);
  const code = `1${'Ab-_9'.repeat(200)}`; g.meta.code = code;
  check('an invitation takes the level along', desk._along === `.${code}`);
  const read = (h) => desk.read(h);
  check('and it is read', read(`#join=${id}.${MADE_AT}.${code}`)?.code === code && read(`#join=${id}.${MADE_AT}.${code}`).room === id && !read(`#join=${id}.${MADE_AT}.${code}`).again);
  check('so is our own address', read(`#back=${id}.${MADE_AT}.${now}.${code}`)?.again === true && read(`#back=${id}.${MADE_AT}.${now}.${code}`).code === code && read(`#back=${id}.${MADE_AT}.1.${code}`) === null && read(`#back=${id}.${MADE_AT}.${code}`) === null);
  check('without one there is nowhere to go', read(`#join=${id}.${MADE_AT}`)?.way === null && !read(`#join=${id}.${MADE_AT}`).code && read(`#join=${id}.${MADE_AT}.<b>${code}`) === null);
  check('others are read as ever', read(`#join=${id}.3`).way && read(`#join=${id}.${ROPE_AT + 2}`).way && read(`#back=${id}.3.${now}`).again);
  const p = out(d); desk.know(p);
  check('a friend in a level we know can be followed', desk._way({ where: MADE_AT, place: p.level.place }) && desk._way({ where: MADE_AT, place: 'f'.repeat(16) }) === null);
  check('no two numbers mean two things', MADE_AT >= ROPE_AT + ROPES.length && MADE_AT <= 60000);
}
// The rope goes along in a link, and only if there is one.
{
  const flat = fresh(0), done = (d) => { const [data, level] = build(d), w = new World(level), keys = []; for (let i = 0; i < 120 * 40 && !w.s.won; i++) { const m = RIGHT | (Math.floor(i / 34) % 2 ? JUMP : 0); w.step(m); keys.push(m); } return { data, level, keys, won: w.s.won, w }; };
  flat.rows[4] = `${' '.repeat(12)}*${' '.repeat(35)}`; flat.rows[3] = ' '.repeat(48); flat.rows[5] = ' '.repeat(48);
  const { Recorder } = await import('../docs/src/sim/replay.js'), { CARRIED } = await import('../docs/src/sim/world.js');
  for (const rope of [false, true]) {
    const d = { ...flat, rope, title: 'Düz' }, r = done(d), rec = new Recorder(); for (const m of r.keys) rec.push(m);
    const w0 = new World(r.level); d.proof = { from: Object.fromEntries([...CARRIED, 'x', 'y', 'g'].map((k) => [k, w0.s[k]])), keys: rec.toString() };
    check('it was finished', r.won);
    const got = await unpack(await pack(d)).catch((e) => e);
    check(`a link ${rope ? 'with' : 'without'} a rope`, got.draft?.rope === rope && got.level?.place === r.level.place && !!got.level.data.rope === rope, got.message || '');
  }
}
// --- what takes two
const { Pair, SWAP } = await import('../docs/src/sim/pair.js'), { Recorder } = await import('../docs/src/sim/replay.js'), { forTwo } = await import('../docs/src/levels/workshop.js');
/** A level drawn by putting pieces on an empty floor. */
const draw = (title, put, more = {}) => { const d = { ...fresh(1), title, ...more }, g = d.rows.map((r, y) => [...(y < 3 ? '#' : ' ').repeat(48)]); put((x0, y0, x1, y1, ch) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = ch; }); d.rows = g.map((r) => r.join('')); return d; };
const at = (x) => 34 + x;                                        // where a column of the board is in the level
/** Play it as both of them. Each leg: be the other one first or not, and where to go, or until when. */
function perform(d, legs) {
  const level = build(d)[1], pair = new Pair(level), rec = new Recorder(); let from = null, why = '';
  const step = (m) => { const before = pair.me.s.started; pair.step(m); if (from) rec.push(m); else if (!before && pair.me.s.started) { pair.begin(); from = pair.me.arrival(); } };
  const start = pair.me; for (let i = 0; i < 600 && !from; i++) step(RIGHT); void start;
  for (const [turn, x, y = null, until = null] of legs) {
    if (turn) step(SWAP); for (let i = 0; i < 90; i++) step(0);
    const { me, other } = pair, crowd = [{ id: other.id, x: other.s.x, y: other.s.y, big: other.s.big, ground: other.s.ground }], claims = other.wear >= 0 ? [{ id: other.id, eye: other.wear, at: other.wornAt }] : [];
    const r = solve(level, { budget: 150000, from: me.save(), setup: (w) => { w.id = me.id; w.crowd = crowd; w.claims = claims; w.waiting = !pair.out; w.released = pair.out; w._ensemble(); }, goal: { x, y: y ?? 3 }, ...(until ? { done: until } : {}) });
    if (!r.ok) { why = `leg to ${x}`; break; }
    for (const m of r.inputs) step(m); for (let i = 0; i < 30; i++) step(0);
  }
  for (let i = 0; i < 700 && !pair.me.s.won; i++) step(RIGHT);
  return { level, pair, proof: from && { from, keys: rec.toString() }, won: pair.me.s.won, why };
}
const relay = draw('Bayrak yarışı', (f) => { f(8, 3, 8, 3, 'α'); f(14, 3, 15, 15, 'β'); f(20, 3, 20, 3, 'α'); f(30, 3, 30, 3, '*'); });
const river = draw('Karşıya', (f) => { f(10, 0, 27, 2, ' '); f(10, 0, 27, 0, '^'); f(6, 3, 6, 3, 'δ'); f(10, 2, 27, 2, 'ζ'); f(31, 3, 31, 3, 'δ'); f(35, 3, 35, 3, '*'); });
const unseen = draw('Göremiyorum', (f) => { f(12, 0, 29, 2, ' '); f(12, 0, 29, 0, '^'); f(5, 3, 5, 3, 'θ'); f(12, 2, 16, 2, 'κ'); f(19, 2, 29, 2, 'κ'); f(33, 3, 33, 3, 'ω'); f(38, 3, 38, 3, '*'); });
const PLANS = [[relay, [[false, at(8.5)], [true, at(20.5)], [true, at(38)], [true, at(46.5)], [true, at(47)]]], [river, [[false, at(6.5)], [true, at(31.5)], [true, at(38)], [true, at(46.5)], [true, at(47)]]],
  [unseen, [[false, at(5.5)], [true, at(33.5), 3, (w) => w.solved & 1], [false, at(39)], [true, at(46.5)], [true, at(47)]]]];
for (const [d, legs] of PLANS) {
  check(`${d.title}: nothing wrong with it`, problem(d) === null && forTwo(d) && !forTwo(plain), problem(d));
  const r = perform(d, legs);
  check(`${d.title}: one player can finish it as both`, r.won, `${r.why} ${r.pair.both.map((w) => `${w.s.x.toFixed(1)},${w.s.y.toFixed(1)} notes ${w.s.notes}`).join(' | ')} of ${r.pair.me.w}`);
  if (!r.won) continue;
  const time = proven(r.level, r.proof); d.proof = r.proof; d.time = r.pair.me.time;
  check(`${d.title}: and anybody can see it played back`, time !== null && Math.abs(time - r.pair.me.time) < 1e-9, `${time} ${r.pair.me.time}`);
  const got = await unpack(await pack(d)).catch((e) => e);
  check(`${d.title}: it goes into a link`, got.level?.place === r.level.place && got.data?.company === true && got.draft.rows.join() === d.rows.join(), got.message || '');
  // The same buttons with one word changed, or for one alone, lead nowhere.
  const parts = r.proof.keys.split('.'), swaps = parts.findIndex((k) => parseInt(k[0], 32) & SWAP);
  check(`${d.title}: not without being both`, swaps >= 0 && proven(r.level, { ...r.proof, keys: parts.filter((_, i) => i !== swaps).join('.') }) === null);
  const alone = solve(r.level, { budget: 40000, goal: { x: r.level.w - 2, y: 3 } });
  check(`${d.title}: nor for one alone`, !alone.ok);
  // Now with two people, on a line that takes its time. It is drawn as it was made, for however many.
  const post = out(d);
  for (const n of [2, 3, 4]) check(`${d.title} for ${n}: nothing is added`, partyOf(post.level, n).w === post.level.w && partyOf(post.level, n).channels.length === 3 && levelFor({ data: post.meta.plain, party: n }).data.rooms.join() === partyOf(post.level, n).data.rooms.join());
}
for (const lag of [40, 250]) {
  const post = out(relay), c = crew({ n: 2, post, lag, jitter: lag / 2, seed: lag }), [a, b] = c.team, go = (p, x, ms) => { p.bot = () => (S(p).x < x - 0.25 ? RIGHT : S(p).x > x + 0.25 ? LEFT : 0); c.run(ms); };
  c.run(3500); check(`two people at ${lag} ms: there is no turn to take`, !a.g.pair && L(a).party === 2 && a.g.stage && L(a) === L(b));
  go(b, at(12.5), 2500); const shut = S(b).x < at(14); go(a, at(8.5), 2500); go(b, at(20.5), 3000); check(`two people at ${lag} ms: one holds, one goes through`, shut && S(b).x > at(19), `${S(b).x}`);
  go(a, at(30.5), 4500); check(`two people at ${lag} ms: and the other after them`, S(a).x > at(29) && a.g.world.found & 1, `${S(a).x}`);
  a.bot = b.bot = () => RIGHT; c.run(6000); check(`two people at ${lag} ms: out together`, c.team.every((p) => S(p).won), c.team.map((p) => S(p).x.toFixed(1)).join());
}
{
  const c = crew({ n: 2, post: out(unseen), lag: 120, jitter: 60 }), [a, b] = c.team; c.run(3500);
  Object.assign(S(a), { x: at(5.5), y: 3.6, started: true }); Object.assign(S(b), { x: at(9), y: 3.6, started: true }); c.run(1200);
  check('a talisman in a made level', a.g.world.wear === 0 && b.g.world.wearer(0) === a.id && b.g.world.on[2] === 1, `${a.g.world.wear}`);
  Object.assign(S(b), { x: at(14), y: 3.6, vx: 0 }); c.run(500); const stood = S(b).ground && S(b).dead <= 0;
  Object.assign(S(b), { x: at(33.5), y: 6, vy: 0 }); c.run(1500); check('its spell can be broken, and then nobody has to wear it', stood && c.team.every((p) => p.g.world.solved & 1 && p.g.world.wear < 0 && p.g.world.on[2] === 1) && !a.g.world.on[0], `${stood} ${c.team.map((p) => p.g.world.solved)}`);
}
for (const [what, put, more] of [['a gate nothing opens', (f) => { f(9, 3, 9, 9, 'β'); f(20, 4, 20, 4, '*'); }], ['a plate of the wrong colour', (f) => { f(5, 3, 5, 3, 'α'); f(9, 3, 9, 9, 'ε'); f(20, 4, 20, 4, '*'); }], ['blocks nobody sees', (f) => { f(9, 3, 9, 9, 'κ'); f(20, 4, 20, 4, '*'); }],
  ['a spell for ever', (f) => { f(9, 3, 9, 3, 'θ'); f(20, 4, 20, 4, '*'); }], ['two talismans', (f) => { f(9, 3, 9, 3, 'θ'); f(12, 3, 12, 3, 'θ'); f(15, 3, 15, 3, 'ω'); f(20, 4, 20, 4, '*'); }], ['a rope as well', (f) => { f(5, 3, 5, 3, 'α'); f(9, 3, 9, 9, 'β'); f(20, 4, 20, 4, '*'); }, { rope: true }]]) check(`the board says no to ${what}`, !!problem(draw('x', put, more)));
{
  // Buttons at random, as both of them.
  let steps = 0, turns = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const r = dice(seed * 77), d = [relay, river, unseen][seed % 3], pair = new Pair(build(d)[1]); let m = 0, left = 0; pair.me.s.started = true; pair.begin();
    for (let i = 0; i < 120 * 40; i++) { if (left-- <= 0) { m = (r() < 0.6 ? RIGHT : r() < 0.6 ? LEFT : 0) | (r() < 0.45 ? JUMP : 0) | (r() < 0.12 ? SHIFT : 0) | (r() < 0.2 ? SWAP : 0); left = 4 + r() * 50; } if (pair.step(m)) turns++; steps++;
      if (pair.both.some((w) => !Number.isFinite(w.s.x + w.s.y) || w.tick !== pair.me.tick)) { check(`as both, ${seed}`, false, pair.both.map((w) => `${w.s.x} ${w.tick}`).join()); break; } if (pair.me.s.won) break; }
  }
  check('they took turns', turns > 50, `${turns} in ${steps}`);
}
{
  // A recording that is nothing but one long word used to keep whoever opened it waiting for ever.
  const { readRun } = await import('../docs/src/levels/workshop.js'), good = relay.proof || river.proof || unseen.proof, t0 = performance.now();
  let refused = 0;
  for (const k of ['a'.repeat(5000), 'a'.repeat(200) + '!', '1'.repeat(60) + '.!', '.', '', 'a1..a1', 'a']) try { readRun({ f: good.from, k }); } catch { refused++; }
  check('a hostile recording is refused, and at once', refused === 7 && performance.now() - t0 < 200, `${refused} in ${(performance.now() - t0).toFixed(0)} ms`);
  check('and a real one is not', readRun({ f: good.from, k: good.keys }).keys === good.keys && readRun({ f: good.from, k: 'a1.' }).keys === 'a1.');
}
// Levels made before there were such pieces are called what they were.
check('older levels keep their names', out({ ...fresh(2), title: 'x' }).level.data.company === undefined && !JSON.stringify(out(fresh(2)).level.data.legend).includes('α'));

console.log(failed ? `${failed} failures of ${checks}` : `all good: ${checks} checks on levels people made, ${(frames / 3600).toFixed(0)} minutes of buttons at random on a rope, ${falls} falls`);
process.exit(failed ? 1 : 0);
