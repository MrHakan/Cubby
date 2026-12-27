/**
 * The rope of the day: a new level for people tied together, every day, the same
 * for everybody.
 *
 * Dealt like the daily song: the date goes in, and rooms come out. Every room is a
 * room of its own, with a bell at the door and flat ground at both ends, so what is
 * proven of each of them is true of any row of them. `tools/test-rope.mjs --rooms`
 * finishes each with two, three and four.
 */
import { WORLDS } from './index.js';
import { FIRSTS, dateOf, dice } from './daily.js';
import { F, HIGH, ROOMS, SURE, named, sheet, tie, yard } from './ropes.js';

/** What a day's level is called among players: this and the day. Out of the way of all the others for sixteen years. */
export const KNOT_AT = 52000;

/** Rooms that only turn up here. */
const MORE = {
  /** Up two steps, higher than any rope is long, and down two on the other side. */
  tower: () => () => {
    const s = sheet(30).bell().block(8, 21, 5).fill(12, F + 5, 17, F + 9, '#').fill(12, F + 5, 12, F + 9, SURE).fill(17, F + 5, 17, F + 9, SURE);
    return s.put(15, F + 11, '*').done();
  },

  /** Two holes, and somewhere small between them to hold on from. */
  islands: () => () => sheet(32).bell().pit(7, 12).pit(17, 22).put(9, F + 3, '*').put(19, F - 4, '*').done(),

  /** A cupboard again, but under the feet of whoever is holding. */
  cellar: () => () => sheet(24).bell().pit(8, 13).fill(4, F - 5, 7, F - 3, ' ').fill(4, F - 6, 7, F - 6, SURE).fill(3, F - 6, 3, F - 3, SURE).put(5, F - 5, '*').done(),

  /** A wall with no top to it, and a window. */
  window: () => () => sheet(24).bell().fill(11, F, 12, HIGH - 1, SURE).fill(11, F + 5, 12, F + 8, ' ').put(11, F + 6, '*').done(),

  /** Wind up the side of a wall. The small go first, and then somebody has to be heavy up there. */
  chimney: () => () => sheet(26).bell().fill(8, F, 11, F + 7, 'U').block(12, 18, 6).put(9, F + 6, '*').done(),
};
const R = named({ ...ROOMS, ...MORE });

/** What is dealt, by how hard it is. */
export const DECK = [
  [R.gap(5), R.gap(6), R.ledge(5), R.well(), R.cupboard(), R.window()],
  [R.basin(), R.stretch(), R.islands(), R.perches(), R.cellar(), R.tower(), R.chimney(), R.crane([])],
  [R.ridge(), R.swing(), R.crane([[26, 29]]), R.kite([]), R.kite([[15, 17], [21, 23]]), R.door()],
];

/** What is worth knowing before a room, for the sign in the yard. */
const TIPS = {
  crane: 'A rope goes through planks. You go through the holes', kite: 'Wind takes the small. The big hold the string', chimney: 'Wind takes the small. The big hold the string',
  door: 'Some doors want holding', stretch: 'Some doors want holding', ridge: 'A friend’s head is a good step', window: 'A friend’s head is a good step',
  swing: 'Hanging, lean left and right to swing', perches: 'Hanging, lean left and right to swing', well: 'Big holds on. Small gets dragged along', cellar: 'Big holds on. Small gets dragged along',
};

/** Which of the deck a day gets, and how many. Longer and harder towards the weekend. Sunday first. */
const WEEK = [[0, 1, 1, 2], [0, 1], [0, 1, 1], [0, 1, 2], [0, 1, 1], [0, 1, 2], [0, 1, 2, 2]];
/** How many of that hardness have been dealt before this day. */
function before(day, hard) {
  const each = WEEK.map((k) => k.filter((h) => h === hard).length), all = each.reduce((a, b) => a + b, 0);
  let n = Math.floor((day - 1) / 7) * all;
  for (let d = day - ((day - 1) % 7); d < day; d++) n += each[dateOf(d).getUTCDay()];
  return n;
}

const packs = DECK.map(() => []);
/**
 * All the rooms of one hardness, shuffled, for the nth time. Nothing comes back
 * before the rest have had their turn, nor right after the pack has gone round.
 */
function pack(hard, nth) {
  const all = DECK[hard].map((_, i) => i), done = packs[hard];
  while (done.length <= nth) {
    const r = dice(9000 + hard * 1000 + done.length * 64), last = done.at(-1)?.slice(-2) || [];
    let next;
    do next = all.map((i) => ({ i, k: r() })).sort((a, b) => a.k - b.k).map((c) => c.i); while (next.slice(0, 2).some((i) => last.includes(i)));
    done.push(next);
  }
  return done[nth];
}

export const SECONDS = ['Knot', 'Bowline', 'Hitch', 'Tangle', 'Loop', 'Braid', 'Lasso', 'Bow', 'Thread', 'Swing', 'Hammock', 'Pulley', 'Ladder', 'Kite', 'Shoelace', 'Garland'];

/** Everything about one day's level but the drawing of it, and which rooms are in it. */
export function knotOf(day) {
  const r = dice(day * 64 + 40), dealt = [0, 0, 0];
  for (let i = 0; i < 4; i++) r();
  const rooms = WEEK[dateOf(day).getUTCDay()].map((hard) => {
    const n = before(day, hard) + dealt[hard]++, size = DECK[hard].length;
    return DECK[hard][pack(hard, Math.floor(n / size))[n % size]];
  });
  const world = ((day - 1) * 5 + 2) % 6;         // never the same twice running, nor the same as the song
  const words = [FIRSTS[Math.floor(r() * FIRSTS.length)], SECONDS[Math.floor(r() * SECONDS.length)]];
  return {
    meta: { id: `k${day}`, day, title: words.join(' '), words, world, bpm: WORLDS[world].bpm, rope: true, nth: -1, nthRope: -1, seed: 400 + day, last: true },
    rooms: [yard(TIPS[rooms.at(-1).plan[0]] || 'Tied together. Nobody goes far alone'), ...rooms],
  };
}

const parsed = new Map();
/** @returns {[object, object]} the day's level, and what it is called */
export function getKnot(day) {
  if (!parsed.has(day)) { const { meta, rooms } = knotOf(day); parsed.set(day, [meta, tie(meta, { rooms })]); }
  return parsed.get(day);
}
