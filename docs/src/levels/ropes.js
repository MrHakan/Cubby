/**
 * Levels for people tied together.
 *
 * None of them can be finished alone, and none of them is one of the campaign's.
 * They are drawn from rooms, and the rooms from the length of the rope: seven
 * tiles, and a little for the stretch. A wall of seven is more than anybody can
 * jump and less than a rope, so somebody has to go first and pull. A note six
 * down a well is out of reach of everybody who is not hanging from somebody.
 *
 * Missing a jump costs the climb back up, and a bell is never more than a room
 * away. Each room is drawn for the number of players, where that matters.
 * `tools/test-rope.mjs` finishes all of them, for two, three and four, over a slow line.
 */
import { joinRooms, parseLevel } from '../sim/level.js';
import { stand } from './index.js';

/** What a level here is called among players. A long way past any day the daily song will see. */
export const ROPE_AT = 50000;

export const F = 10;                          // rows of ground
export const HIGH = 24;
export const SURE = '%';                             // walls of a pit: nothing to climb but the rope

/** A sheet to draw a room on. y counts up from the bottom. */
export function sheet(w) {
  const g = Array.from({ length: HIGH }, () => Array(w).fill(' '));
  const s = {
    w, legend: {}, channels: {},
    put(x, y, ch) { g[y][x] = ch; return s; },
    fill(x0, y0, x1, y1, ch) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = ch; return s; },
    /** Thorns at the bottom, or solid ground if `safe` says how far down. */
    pit(x0, x1, safe = 0) {
      s.fill(x0, 1, x1, F - 1, ' ').fill(x0 - 1, 1, x0 - 1, F - 1, SURE).fill(x1 + 1, 1, x1 + 1, F - 1, SURE);
      return safe ? s.fill(x0, 1, x1, F - safe - 1, '#') : s.fill(x0, 1, x1, 1, '^');
    },
    /** A block to stand on, glazed at the sides. */
    block(x0, x1, high) { return s.fill(x0, F, x1, F + high - 1, '#').fill(x0, F, x0, F + high - 1, SURE).fill(x1, F, x1, F + high - 1, SURE); },
    sign(x, y, text, ch = 'σ') { s.legend[ch] = { sign: text }; return s.put(x, y, ch); },
    plate(x, y, name, ch = 'α') { s.legend[ch] = { hold: name }; return s.put(x, y, ch); },
    gate(x0, y0, x1, y1, name, ch) { s.legend[ch] = { gate: name }; return s.fill(x0, y0, x1, y1, ch); },
    channel(name, spec) { s.channels[name] = spec; return s; },
    bell() { return s.put(1, F, 'B'); },
    done() { return { art: `\n${g.map((r) => r.join('')).reverse().join('\n')}`, legend: s.legend, channels: s.channels, w }; },
  };
  return s.fill(0, 0, w - 1, F - 1, '#');
}

/** Where everybody meets. The way on is shut for as long as there is nobody to be tied to. */
export const yard = (text) => (n) => {
  const s = sheet(12).put(2, F, '@').sign(6, F + 3, n > 1 ? text : 'Nobody is on the other end of your rope yet');
  if (n < 2) s.fill(10, F, 11, HIGH - 1, SURE);
  return s.done();
};

export const ROOMS = {
  /** A hole to fall into, and to be glad of the rope. */
  gap: (wide, text = null) => () => {
    const s = sheet(wide + 14).bell().pit(7, 6 + wide).put(6 + (wide >> 1), F + 3, '*');
    if (text) s.sign(4, F + 3, text);
    return s.done();
  },

  /** Something to be pulled up onto. */
  ledge: (high, text = null) => () => {
    const s = sheet(24).bell().block(9, 18, high).put(15, F + high + 1, '*');
    if (text) s.sign(4, F + 3, text);
    return s.done();
  },

  /** One goes down and one stays. */
  well: (text = null) => () => {
    const s = sheet(20).bell().pit(8, 12).put(10, F - 6, '*');
    if (text) s.sign(4, F + 3, text);
    return s.done();
  },

  /** And one with a cupboard in it, under the far side. */
  cupboard: () => () => sheet(26).bell().pit(8, 13).fill(14, F - 6, 17, F - 4, ' ').fill(14, F - 7, 18, F - 7, SURE).fill(18, F - 6, 18, F - 4, SURE).put(17, F - 6, '*').done(),

  /** Out onto a perch, down underneath it, and over to where only a swing goes. */
  swing: (text = null) => () => {
    const s = sheet(38).bell().pit(8, 15).fill(11, F + 3, 13, F + 3, '#').fill(16, F - 2, 26, F - 1, ' ').fill(27, F - 1, 29, F - 1, ' ');
    s.fill(16, F + 1, 24, F + 9, '#').fill(16, F, 24, F, 'v').fill(16, F + 1, 16, F + 9, SURE);
    s.put(12, F - 2, '*').put(22, F - 1, '*');
    if (text) s.sign(4, F + 3, text);
    return s.done();
  },

  /** From perch to perch, with something hanging under each. */
  perches: () => () => sheet(34).bell().pit(8, 24).fill(11, F + 2, 13, F + 2, '#').fill(19, F + 2, 21, F + 2, '#').put(12, F - 2, '*').put(20, F - 2, '*').done(),

  /** Planks high above a bed of thorns. The rope goes through them, and so does whoever is on it. */
  crane: (roofs, text = null) => () => {
    const s = sheet(46).bell();
    [2, 4, 6, 9].forEach((h, i) => s.fill(3 + i * 3, F, 5 + i * 3, F + h - 1, '#'));
    s.put(11, F + 6, 'S').fill(15, F, 32, F, '^').fill(15, F + 8, 32, F + 8, '=').block(33, 36, 9);
    // A roof over a note, to be swung in under.
    for (const [x0, x1] of roofs) s.fill(x0, F + 4, x1, F + 4, SURE);
    // And holes to go down by. Planks only let anybody up.
    for (const x of [20, roofs.length ? 23 : 29]) s.fill(x, F + 8, x + 1, F + 8, ' ');
    s.put(18, F + 1, '*').put(27, F + 1, '*');
    if (text) s.sign(4, F + 5, text);
    return s.done();
  },

  /** Seven up, and hardly anywhere to stand. Off a friend's head, and then over the far side as the weight. */
  ridge: (text = null) => () => {
    const s = sheet(24).bell().block(11, 12, 7).put(11, F + 8, '*');
    if (text) s.sign(5, F + 3, text);
    return s.done();
  },

  /** The same the other way up: a hole with a floor. */
  basin: () => () => sheet(28).bell().pit(7, 18, 7).put(12, F - 6, '*').done(),

  /** Wind that only carries the small, and thorns for whoever it carries too far. */
  kite: (holes, text = null) => () => {
    const s = sheet(40).bell().fill(7, F, 33, F + 9, 'U').fill(7, F + 10, 33, F + 10, 'v').fill(7, F + 11, 33, F + 12, '#');
    s.fill(18, F + 5, 19, F + 10, '#').block(12, 13, 2).block(25, 26, 2);
    // Holes that only trouble whoever is on foot.
    for (const [x0, x1] of holes) { s.pit(x0, x1); s.fill(x0, 2, x1, F - 1, 'U'); }
    s.put(10, F + 6, '*').put(22, F + 6, '*').put(31, F + 6, '*');
    if (text) s.sign(4, F + 3, text);
    return s.done();
  },

  /** Everybody but one holds the door. Whoever goes through opens the window for good. */
  door: (text = null) => (n) => {
    const at = 5 + (n - 2) * 3, s = sheet(at + 21).bell().channel('a', { need: n - 1 }).channel('b', { latch: true });
    for (let k = 0; k < n - 1; k++) s.plate(at - k * 3, F, 'a');
    s.fill(at + 3, F, at + 4, HIGH - 1, SURE).gate(at + 3, F, at + 4, F + 1, 'a', 'β').gate(at + 3, F + 3, at + 4, F + 5, 'b', 'δ');
    s.plate(at + 7, F, 'b', 'γ').put(at + 6, F + 4, '*');
    if (text) s.sign(3, F + 4, text);
    return s.done();
  },

  /** As far apart as the rope goes, everybody at once. */
  stretch: (text = null) => (n) => {
    const first = 5, x = first + (n - 1) * 7, s = sheet(x + 14).bell().channel('a', { need: n, latch: true });
    for (let k = 0; k < n; k++) s.plate(first + k * 7, F, 'a');
    s.fill(x + 4, F, x + 5, HIGH - 1, SURE).gate(x + 4, F, x + 5, F + 3, 'a', 'β').put(x + 8, F + 1, '*');
    if (text) s.sign(3, F + 4, text);
    return s.done();
  },
};

/** Where the stork lives: flat, and wide enough for it to fall over either way. */
const NEST = 48;
const nest = () => sheet(NEST).bell().put(26, F, 'W').fill(3, F + 5, 6, F + 5, '=').fill(41, F + 5, 44, F + 5, '=').done();

const end = () => sheet(8).put(7, F, 'G').done();

/** Each room remembers what it is called, for whoever has to prove it. */
export const named = (rooms) => Object.fromEntries(Object.entries(rooms).map(([name, make]) => [name, (...how) => Object.assign(make(...how), { plan: [name, ...how] })]));
const R = named(ROOMS);
const DRAWN = [
  { title: 'Tied Together', world: 0, bpm: 104, rooms: [
    yard('Tied together. Nobody goes far alone'),
    R.gap(5, 'Fell off? Hold {jump} and climb the rope'), R.ledge(5, 'Once you are up, walk on: the rope brings the others'), R.gap(6)] },
  { title: 'Down the Well', world: 1, bpm: 112, rooms: [
    yard('Big holds on. Small gets dragged along'),
    R.well('One goes down. One stays, and stays big'), R.cupboard(), R.gap(6)] },
  { title: 'Pendulum', world: 3, bpm: 116, rooms: [
    yard('Hanging, lean left and right to swing'),
    R.perches(), R.swing('Out on the perch, and swing underneath'), R.well()] },
  { title: 'The Crane', world: 4, bpm: 120, rooms: [
    yard('A rope goes through planks. You go through the holes'),
    R.crane([], 'One walks up there. One dangles for the notes'), R.crane([[26, 29]])] },
  { title: 'Counterweight', world: 1, bpm: 118, rooms: [
    yard('A friend’s head is a good step'),
    R.ridge('Over the far side: your weight lifts the others'), R.basin(), R.ridge(), R.perches()] },
  { title: 'The Kite', world: 2, bpm: 100, rooms: [
    yard('Wind takes the small. The big hold the string'),
    R.kite([], 'One small and up there, one big and down here'), R.gap(6), R.kite([[15, 17], [21, 23]])] },
  { title: 'Hold the Door', world: 3, bpm: 126, rooms: [
    yard('Some doors want holding'),
    R.door('Hold it for them. They will open the window'), R.stretch('Everybody at once, as far as it goes'), R.ridge()] },
  { title: 'All of You', world: 5, bpm: 126, rooms: [
    yard('You know all of it now'),
    R.ridge(), R.door(), R.swing(), R.crane([[26, 29]])] },
  { title: 'Long Legs', world: 1, bpm: 132, rooms: [
    yard('Its beak gets stuck. Stretch the rope across its legs'),
    nest],
  boss: { kind: 'stork', legs: true, hw: 1.2, h: 6.4, low: 1.6, hits: 3, phases: [
    [['stalk', 4], ['peck', 3.6]],
    [['stalk', 4], ['peck', 0.35], ['stalk', 3], ['peck', 3.4]],
    [['peck', 0.35], ['stalk', 3], ['spit', 3], ['stalk', 4], ['peck', 3.2]],
  ] } },
];

/** Put one level together for `n`. Letters are dealt out again, so that no two rooms share one. */
function draw(k, n) {
  const legend = {}, channels = {}, rooms = [];
  let next = 0;
  [...k.rooms, end].forEach((make, i) => {
    const r = make(n), map = {};
    for (const [name, c] of Object.entries(r.channels)) channels[`${i}${name}`] = c;
    for (const [ch, spec] of Object.entries(r.legend)) {
      const to = { ...spec };
      for (const f of ['hold', 'gate']) if (to[f]) to[f] = `${i}${to[f]}`;
      // ς is only ever the end of a word, and still a letter.
      legend[map[ch] = String.fromCodePoint(0x3b1 + next++)] = to;
    }
    rooms.push(r.art.replace(/[α-ω]/g, (ch) => map[ch]));
  });
  return { rooms, legend, channels };
}

export const ROPES = DRAWN.map((k, i) => ({ title: k.title, world: k.world, bpm: k.bpm, id: `r${i + 1}`, rope: true, nth: -1, seed: 300 + i, nthRope: i, last: i === DRAWN.length - 1, ...(k.boss ? { boss: k.boss } : {}) }));
const dataOf = (i, n) => ({ ...ROPES[i], ...draw(DRAWN[i], n) });

const parsed = [];
/** How far the stork walks: never so far that its head comes down in a wall. */
function roam(level) { if (level.boss) level.boss.range = [level.boss.x - 26.5 + 8, level.boss.x - 26.5 + NEST - 8]; return level; }

/** A level for whoever is alone in it so far: the same, but with the yard shut. */
export function getRope(i) { return (parsed[i] ||= tie(ROPES[i], DRAWN[i], i > 0 ? dataOf(i - 1, 1) : null)); }

/**
 * What is called `meta` and drawn as `k` says, for one, with the way to have it for more.
 * They are all drawn on ground of one height, so any other leads here.
 */
export function tie(meta, k, last = null) {
  const base = roam(stand({ ...meta, ...draw(k, 1) }, last));
  base.tied = (n) => tiedFor(k, base, n);
  base.plan = k.boss ? null : k.rooms.slice(1).map((r) => r.plan);
  return base;
}

/** And for `n`. */
function tiedFor(k, base, n) {
  const { rooms, legend, channels } = draw(k, n), out = parseLevel({ ...base.data, rooms: [base.data.rooms[0], ...rooms], legend, channels, party: n });
  let x = 0;
  out.pieces = out.data.rooms.map((r, k) => { const w = joinRooms([r])[0].length, p = { key: `r${k}`, x, w }; x += w; return p; });
  Object.assign(roam(out), { base, place: base.place, redrawn: true });
  // What a boss gives up is numbered by the hit that shook it loose.
  if (out.boss) { out.noteIds = null; return out; }
  // The same notes in the same order, whoever is there.
  out.noteIds = out.notes.map((k) => {
    const p = out.pieces.findLast((q) => k.x >= q.x), nth = out.notes.filter((o) => o.x >= p.x && o.x < p.x + p.w).indexOf(k);
    const q = base.pieces.find((o) => o.key === p.key);
    return base.notes.indexOf(base.notes.filter((o) => o.x >= q.x && o.x < q.x + q.w)[nth]);
  });
  return out;
}
