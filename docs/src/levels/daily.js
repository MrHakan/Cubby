/**
 * The daily song: one new level a day, the same for everybody.
 *
 * The date is the only thing that goes in. It picks a world to dress as, and
 * deals a handful of rooms from `bars.js`, easy ones first. No server decides
 * anything, so it works offline and it will still work in ten years.
 */
import { BARS } from './bars.js';
import { FIXED } from './fixed.js';
import { WORLDS, stand } from './index.js';

/** Day one. Days are counted in the player's own time zone, like a newspaper. */
const FIRST = Date.UTC(2026, 11, 24) / 864e5;
export const dayOf = (d = new Date()) => Math.max(1, Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 - FIRST + 1);
export const dateOf = (day) => new Date((day + FIRST - 1) * 864e5);

/** Small, fast and the same everywhere. */
export function dice(seed) {
  let a = (seed * 0x9e3779b1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LETTERS = 'abcdefghijklmnpqrstuwxyz';

const START = `

   @
######
######
######
######`;
const BELL = `

 B
####
####
####
####`;
const EXIT = `

     G
######
######
######
######`;

export const FIRSTS = ['Marmalade', 'Paper', 'Copper', 'Velvet', 'Sleepy', 'Lemon', 'Borrowed', 'Wooden', 'Tuesday', 'Little', 'Loud', 'Secret', 'Wandering', 'Upstairs', 'Midnight', 'Salted'];
const SECONDS = ['Waltz', 'Parade', 'Lullaby', 'March', 'Polka', 'Serenade', 'Shuffle', 'Anthem', 'Rondo', 'Tango', 'Ballad', 'Round', 'Fanfare', 'Jig', 'Nocturne', 'Hymn'];
export const NAMES = [FIRSTS, SECONDS];

/**
 * String some bars together. Each one brings its own legend, so the letters are
 * dealt out again to keep them apart.
 */
export function compose(bars) {
  const legend = {}, rooms = [START];
  let next = 0;
  bars.forEach((bar, i) => {
    if (i && i % 2 === 0) rooms.push(BELL);
    const map = {};
    for (const [ch, spec] of Object.entries(bar.legend || {})) { map[ch] = LETTERS[next++]; legend[map[ch]] = spec; }
    rooms.push(bar.art.replace(/[a-z]/g, (ch) => map[ch] || ch));
  });
  rooms.push(EXIT);
  return { rooms, legend };
}

/** Everything about one day's level, before it is parsed. */
export function dailySong(day, take = FIXED[day] || 0) {
  const r = dice(day * 64 + take);
  for (let i = 0; i < 4; i++) r();
  const world = ((day - 1) * 5 + 5) % 6;         // never the same twice running
  const deck = BARS.map((bar) => ({ bar, k: r() })).sort((a, b) => a.k - b.k).map((c) => c.bar);
  // Harder towards the weekend, like a crossword.
  const week = [3, 0, 0, 1, 1, 2, 3][dateOf(day).getUTCDay()];
  const plan = [[1, 1, 2, 1], [1, 2, 1, 2], [1, 2, 2, 1, 2], [1, 2, 2, 1, 3]][week];
  const bars = plan.map((hard) => deck.splice(deck.findIndex((b) => b.hard === hard), 1)[0]);
  const a = Math.floor(r() * FIRSTS.length), b = Math.floor(r() * SECONDS.length);
  return {
    id: `day-${day}`, day, title: `${FIRSTS[a]} ${SECONDS[b]}`, words: [FIRSTS[a], SECONDS[b]],
    world, bpm: WORLDS[world].bpm, seed: 100 + day, nth: 0, last: true,
    bars: bars.map((k) => k.name), ...compose(bars),
  };
}

export const getDaily = (day) => { const data = dailySong(day); return [data, stand(data)]; };
