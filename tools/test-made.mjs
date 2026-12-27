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
console.log(failed ? `${failed} failures of ${checks}` : `all good: ${checks} checks on levels people made, ${(frames / 3600).toFixed(0)} minutes of buttons at random on a rope, ${falls} falls`);
process.exit(failed ? 1 : 0);
