/**
 * The talismans, between games that each run their own world: two people who
 * take one at once, menus, lost connections, people who come and go halfway,
 * and that nobody is ever left frozen or shut in.
 */
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { getDaily } from '../docs/src/levels/daily.js';
import { partyOf } from '../docs/src/levels/party.js';
import { DUETS } from '../docs/src/levels/duets.js';
import { transplant } from '../docs/src/sim/transplant.js';
import { BIG, IN, World } from '../docs/src/sim/world.js';
import { Portals, hash, placeOf } from '../docs/src/net/portals.js';
import { Game } from '../docs/src/game.js';

let failed = 0, checks = 0;
const check = (name, ok, detail = '') => { checks++; if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };
const spelled = (l) => l.duets.find((d) => d.veil);
const HOME = LEVELS.filter((L) => !L.boss && spelled(partyOf(getLevel(L.index), 2)));

// --- where they are
check('three times in the whole game', HOME.length === 3, HOME.map((L) => L.id).join());
check('far apart, and in three worlds', new Set(HOME.map((L) => L.world)).size === 3 && HOME.every((L, i) => !i || L.index - HOME[i - 1].index >= 6));
check('never the same course', new Set(HOME.map((L) => spelled(partyOf(getLevel(L.index), 2)).name)).size === 3);
for (let day = 1; day <= 120; day++) check(`day ${day} has none`, !spelled(partyOf(getDaily(day)[1], 2)));
for (const L of LEVELS) {
  const l = getLevel(L.index), data = l.data;
  check(`${L.id} for one knows nothing of it`, !l.talismans.length && !l.smashes.length && !l.veil);
  const plain = placeOf(data.id, [...data.rooms.slice(1), JSON.stringify(data.legend || {}), String(data.bpm)]);
  check(`${L.id} is ${HOME.includes(L) ? 'another' : 'the same'} place to an older copy`, (l.place === plain) !== HOME.includes(L));
}
// Different for two, three and four; and as many walkers as there have to be.
for (const name of ['spell1', 'spell2', 'spell3']) check(`${name} is drawn for each number`, new Set([2, 3, 4].map((n) => DUETS[name](n).art)).size === 3);

// --- games with a corkboard between them
const LEVEL = getLevel(HOME[0].index);
const quiet = new Proxy({}, { get: () => () => {} });
function crew(n, { lag = 60, jitter = 0.5, index = HOME[0].index, party = n } = {}) {
  let clock = 5000, seed = 11;
  const r = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 16777216; };
  const board = [], team = [], room = hash('spell room');
  const add = (id, layout) => {
    const g = Object.create(Game.prototype);
    const p = { id, g, keys: 0, events: [], cut: false };
    const net = p.net = new Portals({ coats: 9, now: () => clock, random: r, office: { me: id, line: {}, listen() {}, say: (word, what) => { if (!p.cut) for (const o of team) if (o !== p) board.push({ at: clock + lag * (1 - jitter + 2 * jitter * r()), to: o, word, from: id, what: JSON.parse(JSON.stringify(what)) }); } } });
    Object.assign(g, {
      net, kind: 'song', mode: 'play', meta: LEVELS[index], index, round: 0, world: new World(layout), prev: {}, acc: 0, ghosts: [], tries: [], mates: [], team: 0, synced: 0, rested: 0, unseen: false, coming: null, holding: null, held: null, alone: null, short: null, finish: null, on: {}, sets: new Map(),
      stage: quiet, input: { take: () => p.keys, release() {} }, save: { settings: { speed: 1 } },
      audio: new Proxy({}, { get: (_, k) => (k === 'events' ? (e) => p.events.push(...e) : () => {}) }),
    });
    g._ready = (k) => { g.sets.set(k, {}); };
    net.place = g.world.level.place; net._enter(room);
    team.push(p);
    return p;
  };
  for (let i = 0; i < n; i++) add('abcd'[i], partyOf(getLevel(index), party));
  const run = (ms, each) => {
    for (const end = clock + ms; clock < end;) {
      clock += 1000 / 60;
      each?.();
      for (let i = 0; i < board.length;) { const m = board[i]; if (m.at <= clock) { board.splice(i, 1); if (!m.to.cut) m.to.net.hear(m.word, m.from, m.what); } else i++; }
      for (const p of team) {
        if (p.hidden) { if (clock - (p.beat || 0) >= 1000) { p.beat = clock; p.g.behindYou(); } } else p.g.advance(1 / 60);
        const { s } = p.g.world;
        if (!Number.isFinite(s.x + s.y)) throw new Error('lost');
      }
    }
  };
  const drop = (p) => { team.splice(team.indexOf(p), 1); };
  return { team, run, add, drop };
}
const W = (p) => p.g.world, D = (p) => spelled(W(p).level);
const set = (p, x, y, more = {}) => { Object.assign(W(p).s, { x, y, vx: 0, vy: 0, big: true, started: true, dead: 0, ...more }); };
const start = (p, k = 0) => set(p, D(p).x0 + 2.5 + k * 0.6, D(p).y + BIG.hh + 0.01);
const onto = (p, eye = 0) => { const t = W(p).level.talismans[eye]; set(p, t.x, t.y - 0.5 + BIG.hh + 0.05); };
const smash = (p) => { const k = W(p).level.smashes[0]; set(p, k.x, k.y + 3); };
/** On top of the nth block of the course. */
const block = (p, n) => {
  const L = W(p).level, tops = [];
  for (let x = Math.ceil(D(p).x0); x < D(p).x1; x++) for (let y = L.h - 1; y >= 0; y--) if (L.veil[y * L.w + x]) { if (!L.veil[y * L.w + x - 1]) tops.push([x, y]); break; }
  set(p, tops[n][0] + 0.8, tops[n][1] + 1 + BIG.hh + 0.05);
  return tops[n];
};
const on = (p) => { const t = W(p).level.talismans[0]; return !!t && !!W(p).on[t.ch]; };
const canMove = (p, run) => { const x = W(p).s.x; p.keys = IN.RIGHT; run(300); p.keys = 0; return W(p).s.x - x > 0.5; };
const ready = (n, o) => { const c = crew(n, o); c.run(600); c.team.forEach(start); c.run(700); return c; };

// As it is meant to go.
for (const L of HOME) for (const n of [2, 3, 4]) for (const lag of [30, 300]) {
  const { team, run } = ready(n, { index: L.index, lag }), where = `${L.id} for ${n}, ${lag} ms`, eyes = W(team[0]).level.talismans.length, walker = team[n - 1];
  check(`${where}: at least one walks`, eyes < n);
  for (let k = 0; k < eyes; k++) { check(`${where}: nothing there with ${k} on`, team.every((p) => !on(p))); onto(team[k], k); run(900 + lag * 2); }
  check(`${where}: all agree it is there`, team.every(on) && team.every((p) => Array.from({ length: eyes }, (_, k) => W(p).wearer(k)).join() === 'abcd'.slice(0, eyes).split('').join()));
  check(`${where}: whoever wears it can't move`, !canMove(team[0], run) && W(team[0]).wear === 0);
  for (const key of [IN.JUMP, IN.LEFT]) { const { x, y } = W(team[0]).s; team[0].keys = key; run(400); team[0].keys = 0; check(`${where}: nor jump`, Math.abs(W(team[0]).s.x - x) + Math.abs(W(team[0]).s.y - y) < 0.05); }
  const [, y] = block(walker, 2); run(500);
  check(`${where}: a block holds, seen or not`, W(walker).s.ground && Math.abs(W(walker).s.y - BIG.hh - y - 1) < 0.05);
  // Off it, into the mist.
  W(walker).s.notes = 1; walker.events.length = 0;
  set(walker, W(walker).s.x + 2.7, D(walker).y - 1.2); run(700);
  check(`${where}: the mist gives you back at the start, and keeps nothing`, Math.abs(W(walker).s.x - D(walker).x0 - 2.5) < 0.1 && W(walker).s.deaths === 0 && W(walker).s.notes & 1 && walker.events.some((e) => e.type === 'mist'));
  // Not by walking into it: by coming down on it.
  const k = W(walker).level.smashes[0]; set(walker, k.x - 1.5, k.y - 0.5 + BIG.hh); walker.keys = IN.RIGHT; run(500); walker.keys = 0;
  check(`${where}: it takes a jump`, !(W(walker).solved & (1 << D(walker).slot)) && W(walker).s.x > k.x);
  for (const p of team) p.events.length = 0;
  smash(walker); run(1500 + lag * 2);
  check(`${where}: everybody is told once`, team.every((p) => p.events.filter((e) => e.type === 'uncurse').length === 1), team.map((p) => p.events.filter((e) => e.type === 'uncurse').length).join());
  check(`${where}: and free, and the course stays`, team.every((p) => W(p).wear < 0 && W(p).claims.length === 0 && on(p)));
  start(team[0]); check(`${where}: they can walk`, canMove(team[0], run));
  onto(team[0]); run(500); check(`${where}: a cracked one does nothing`, W(team[0]).wear < 0);
  // And the gate at the end is open.
  set(team[0], k.x + 3, k.y - 0.5 + BIG.hh); team[0].keys = IN.RIGHT; run(900); team[0].keys = 0;
  check(`${where}: the way on is open`, W(team[0]).s.x > D(team[0]).x1);
}

// Two at once, however slow the line, however far apart their clocks.
for (let k = 0; k < 40; k++) {
  const n = 2 + (k % 3), lag = [20, 120, 400, 1000][k % 4], { team, run } = ready(n, { lag, jitter: 0.8 }), [a, b] = k % 2 ? team : [...team].reverse();
  W(a).tick += (k % 5) * 7;
  onto(a); run([0, 40, 200, 500][(k >> 2) % 4]); if (W(b).wearer(0) === null) onto(b);
  run(3500 + lag * 3);
  const worn = team.filter((p) => W(p).wear === 0);
  check(`two at once, ${n} of them at ${lag} ms: one has it`, worn.length === 1 && team.every((p) => W(p).wearer(0) === worn[0].id), team.map((p) => W(p).wearer(0)).join());
  const other = [a, b].find((p) => p !== worn[0]);
  start(other); check('and the other is free', canMove(other, run));
}

// Off again, by whoever has it: hold the size button. It goes back, and somebody else can take it.
{
  const { team: [a, b], run } = ready(2);
  onto(a); run(800); block(b, 1); run(300);
  a.keys = IN.SHIFT; run(600); check('a tap does not take it off', W(a).wear === 0); run(1000);
  check('holding does', W(a).wear < 0 && W(a).s.big, `${W(a).wear}`);
  a.keys = 0; run(1500);
  check('it does not jump back on', W(a).wear < 0 && W(b).wearer(0) === null);
  check('without it there is nothing to stand on', Math.abs(W(b).s.x - D(b).x0 - 2.5) < 0.1);
  onto(b); run(900); check('now the other way round', W(b).wear === 0 && W(a).wearer(0) === 'b');
  start(a); run(200); onto(a); run(600); check('it is taken', W(a).wear < 0);
}

// A menu, another tab, and somebody who never comes back.
for (const how of ['menu', 'hidden', 'line']) {
  const { team: [a, b], run } = ready(2), one = LEVEL.pieces.length;
  onto(a); run(800);
  if (how === 'line') a.cut = true; else a.g.pause();
  if (how === 'hidden') a.hidden = true;
  block(b, 2); run(4000);
  check(`${how}: the course stays while they are away`, on(b) && W(b).s.ground && W(b).s.x > D(b).x0 + 12);
  if (how !== 'line') { run(60000); check(`${how}: for a minute too`, on(b) && W(b).level.party === 2); run(45000); } else run(8000);
  check(`${how}: and then the level is for one`, W(b).level.party === 1 && W(b).level.pieces.length === one && W(b).s.deaths === 0);
  check(`${how}: with nothing in the way`, canMove(b, run));
  a.hidden = false; if (how === 'line') a.cut = false; else a.g.resume();
  // Whoever is alone is free. Whoever is not can go on, or take it off.
  run(4000);
  check(`${how}: back together`, W(a).level.party === 2 && W(b).level.party === 2 && W(a).level === W(b).level, `${W(a).level.party} ${W(b).level.party}`);
  if (W(a).wear >= 0) { check(`${how}: and both know who has it`, W(b).wearer(0) === 'a'); a.keys = IN.SHIFT; run(1500); a.keys = 0; run(300); }
  start(a); check(`${how}: nobody stays frozen`, W(a).wear < 0 && canMove(a, run));
}
// The menu opens on the way: it can't put a talisman on anybody, nor take one off.
{
  const { team: [a, b], run } = ready(2);
  a.g.pause(); run(200); onto(a); run(1500); check('nobody takes one with a menu open', W(a).wear < 0);
  a.g.resume(); run(500); check('only after', W(a).wear === 0);
  a.g.pause(); smash(b); run(1000); check('freed behind the menu', W(a).wear < 0); a.g.resume(); start(a); check('and free after it', canMove(a, run));
}

// The wearer goes: to another level, or by starting over.
for (const how of ['leaves', 'starts over']) {
  const { team, run, drop } = ready(2), [a, b] = team;
  onto(a); run(800); block(b, 2); run(300);
  if (how === 'leaves') { a.net.leave(); drop(a); } else { a.g.recorder = null; a.g._start = () => {}; a.g.restart(); check('starting over sets you free', W(a).wear < 0 && W(a).level.party === 2 && !W(a).broken, `${W(a).wear} ${W(a).level.party} ${W(a).broken}`); }
  run(1500); check(`wearer ${how}: back on firm ground`, W(b).s.ground && W(b).s.deaths === 0 && !on(b));
  run(12000); check(`wearer ${how}: and on alone`, W(b).level.party === 1 && canMove(b, run), `${W(b).level.party}`);
}
// The walker goes, and the wearer is left staring at it.
{
  const { team, run, drop } = ready(2), [a, b] = team;
  onto(a); run(800); b.net.leave(); drop(b); run(2500);
  check('the walker leaves: the wearer is free', W(a).level.party === 1 && W(a).wear < 0 && canMove(a, run));
}

// Somebody comes, or goes, halfway.
for (const L of HOME) for (const from of [2, 3, 4]) for (const to of [2, 3, 4]) if (from !== to) {
  const { team, run, add, drop } = ready(Math.min(from, 4), { index: L.index }), where = `${L.id} from ${from} to ${to}`;
  const eyes = W(team[0]).level.talismans.length;
  for (let k = 0; k < eyes; k++) onto(team[k], k);
  run(900); block(team[from - 1], 2); run(300);
  if (to > from) for (let i = from; i < to; i++) { const p = add('abcd'[i], getLevel(L.index)); set(p, getLevel(L.index).pieces[1].x + 3, getLevel(L.index).entry.y + 1); }
  else for (let i = from; i > to; i--) { const p = team[i - 1]; p.net.leave(); drop(p); }
  run(4500);
  check(`${where}: one layout for all`, team.every((p) => W(p).level === partyOf(LEVEL && getLevel(L.index), to)), team.map((p) => W(p).level.party).join());
  const l = W(team[0]).level, worn = l.talismans.map((t) => team.filter((p) => W(p).wear === t.eye).map((p) => p.id).join());
  check(`${where}: each talisman on one at the most, and all agree`, worn.every((w, k) => w.length <= 1 && team.every((p) => (W(p).wearer(k) ?? '') === w)), worn.join('|'));
  check(`${where}: the wearer kept it`, worn[0] === 'a');
  check(`${where}: somebody can walk`, team.some((p) => W(p).wear < 0));
  for (const [i, p] of team.entries()) check(`${where}: nobody in a wall, nobody hurt`, (i >= from || W(p).s.deaths === 0) && W(p).free(W(p).s.x, W(p).s.y, 0.3, 0.3) && W(p).s.y > 0);
  // And they can still finish it.
  l.talismans.forEach((t, k) => { if (!worn[k]) onto(team.find((p) => W(p).wear < 0 && !l.talismans.some((q) => p.due === q.eye) && (p.due = k) >= 0), k); });
  run(1200); check(`${where}: the course is there`, team.every(on));
  smash(team.find((p) => W(p).wear < 0)); run(1500); check(`${where}: and it ends well`, team.every((p) => W(p).wear < 0 && W(p).solved));
}

// Carried from one layout to another by hand: never into a wall, never frozen without a talisman.
for (const L of HOME) for (const a of [2, 3, 4]) for (const b of [1, 2, 3, 4]) for (let eye = 0; eye < partyOf(getLevel(L.index), a).talismans.length; eye++) {
  const w = new World(partyOf(getLevel(L.index), a)), t = w.level.talismans[eye];
  Object.assign(w.s, { x: t.x, y: t.y - 0.5 + BIG.hh + 0.01, started: true });
  for (let i = 0; i < 60; i++) w.step(0);
  const { world } = transplant(w, partyOf(getLevel(L.index), b)), keeps = !!world.level.talismans[eye];
  check(`${L.id} ${a} to ${b}: talisman ${eye}`, w.wear === eye && (world.wear === eye) === keeps);
  for (let i = 0; i < 120; i++) world.step(0);
  const x = world.s.x; for (let i = 0; i < 60; i++) world.step(IN.LEFT);
  check(`${L.id} ${a} to ${b}: ${keeps ? 'still staring' : 'free'}`, keeps ? world.s.x === x : world.s.x < x - 0.5 || !world.free(world.s.x - 0.1, world.s.y, BIG.hw, BIG.hh - 0.02), `${x} ${world.s.x}`);
}

// What strangers may say about it.
{
  let clock = 1000;
  const net = new Portals({ coats: 9, now: () => clock, random: () => 0.5, office: { me: 'me', listen() {}, say() {} } }), A = hash('a'), room = hash('r');
  net.at(A); net._enter(room);
  const word = net._word('room', room), say = (more, t) => net.hear(word, 'f', { v: 1, a: 'is', l: A, i: 3, c: 1, n: 0, d: 0, z: 2, u: 0, q: 0, b: 0, k: 5, t, s: [[500, 200, 3, -1]], ...more }), f = () => net.friends.get('f');
  say({}, 100); check('nothing worn', f() && f().wear === null);
  say({ j: [1, 900] }, 200); check('worn', f().wear?.eye === 1 && f().wear.at === 900);
  for (const j of [null, 1, 'x', [], [0], [3, 1], [-1, 1], [0.5, 1], [0, -1], [0, 1e9], [0, NaN], [0, 1, 2], ['0', 1], { 0: 1, 1: 1, length: 2 }]) { say({ j }, 300); check(`not worn: ${JSON.stringify(j)}`, f().wear?.eye === 1); }
  say({}, 400); say({ j: [1, 900] }, 350); check('an older word changes nothing', f().wear === null);
  say({ j: [2, 5] }, 500);
  // A talisman this level does not have is nobody's business.
  const w = new World(partyOf(getLevel(0), 2)); w.claims = [{ id: 'f', eye: 2, at: 5 }]; for (let i = 0; i < 60; i++) w.step(2); check('nor is one we do not have', w.wear < 0);
}

console.log(failed ? `${failed} failures of ${checks}` : `all good: ${checks} checks on three talismans, in ${HOME.map((L) => L.id).join(', ')}`);
process.exit(failed ? 1 : 0);
