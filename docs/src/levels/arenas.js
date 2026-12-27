/**
 * Rooms that are drawn again for company: the five boss arenas, and one tower.
 *
 * With somebody else there the boss keeps its ink on, even when it is worn out.
 * The ink only parts while every plate is held, and there is a plate for everybody
 * but one. So the others hold, dodging what is thrown at them, and one comes down
 * on its head. Which of them that is can change every time.
 *
 * The ground, the way in, the way out and the grace note stay where they are in
 * the arena for one, so that it can be rebuilt with the fight going on.
 */
import { joinRooms } from '../sim/level.js';

const KEEP = '@WG+';

/** An empty copy of an arena, to draw on. y counts up from the bottom. */
function floorOf(room, also = '') {
  const from = joinRooms([room]), w = from[0].length, h = Math.max(from.length, 19), g = Array.from({ length: h }, () => Array(w).fill(' '));
  from.forEach((row, i) => [...row].forEach((ch, x) => { const y = from.length - 1 - i; if (y < 4 || KEEP.includes(ch) || also.includes(ch)) g[y][x] = ch; }));
  const s = {
    put(x, y, ch) { g[y][x] = ch; return s; },
    row(x0, x1, y, ch) { for (let x = x0; x <= x1; x++) g[y][x] = ch; return s; },
    /** A block to stand on, down to the floor. */
    tower(x0, x1, high) { for (let y = 4; y < 4 + high; y++) s.row(x0, x1, y, '#'); return s; },
    /** Columns the boss stays between: it has to come to rest where somebody can get at it. */
    range(a, b) { s.between = [a, b]; return s; },
    text: () => `\n${g.map((r) => r.join('')).reverse().join('\n')}`,
  };
  return s;
}

/** α is a plate, β is there while the plates are held, σ is the sign. */
const ARENAS = {
  // It leaps, and the floor shakes: towers to stand on, out of the way of the waves.
  hare(room, n) {
    const s = floorOf(room).range(11, 35).tower(8, 10, 3).put(9, 7, 'α').row(14, 17, 5, '=').row(29, 32, 5, '=').tower(35, 37, 3);
    if (n > 2) s.put(36, 7, 'α');
    s.row(20, 26, 9, '=');
    if (n > 3) s.put(20, 10, 'α');
    return s;
  },
  // It runs along the floor: ledges it can't reach, and stepping stones that come and go.
  cat(room, n) {
    const s = floorOf(room, 'S').row(5, 8, 7, '#').put(6, 8, 'α').row(37, 40, 7, '#').row(17, 20, 7, 'β').row(27, 30, 7, 'β');
    if (n > 2) s.put(39, 8, 'α');
    if (n > 3) s.row(21, 25, 10, '#').put(21, 11, 'α');
    return s;
  },
  // It brings the ceiling down: roofs.
  tortoise(room, n) {
    const s = floorOf(room, 'U').range(10, 38).row(6, 9, 6, '#').row(5, 10, 10, '=').put(7, 7, 'α').row(39, 42, 6, '#').row(38, 43, 10, '=').row(17, 20, 7, '=').row(27, 30, 7, '=');
    if (n > 2) s.put(41, 7, 'α');
    if (n > 3) s.row(22, 25, 10, '#').row(21, 26, 14, '=').put(23, 11, 'α');
    return s;
  },
  // It comes from above, and sends the floor running: little walls that stop a wave.
  owl(room, n) {
    const s = floorOf(room).tower(6, 6, 1).put(8, 4, 'α').tower(10, 10, 1).row(14, 17, 7, '=').row(25, 27, 7, '=').tower(33, 33, 1).tower(37, 37, 1);
    if (n > 2) s.put(35, 4, 'α');
    s.row(20, 22, 10, '=');
    // Off to one side, where the owl comes to rest in the open.
    if (n > 3) s.row(29, 31, 11, '=').put(30, 12, 'α');
    return s;
  },
  // It does all of it. So does this.
  cub(room, n) {
    const s = floorOf(room, 'o').range(11, 37).tower(8, 10, 2).row(7, 11, 10, '=').put(9, 6, 'α').tower(37, 39, 2).row(36, 40, 10, '=').row(15, 18, 7, '=').row(29, 32, 7, '=').row(21, 26, 10, 'β');
    if (n > 2) s.put(38, 6, 'α');
    if (n > 3) s.row(22, 25, 13, '#').put(23, 14, 'α');
    return s;
  },
};

/** The arena of one boss for `n`: the room, what its letters mean, and the boss itself. */
export function arenaFor(room, boss, n, road) {
  const s = ARENAS[boss.kind](room, n).put(3, 8, 'σ');
  return {
    room: s.text(),
    legend: { α: { hold: 'guard' }, β: { bridge: 'guard' }, σ: { sign: n > 2 ? 'Hold every plate, and one of you can hit it' : 'One holds the plate, the other can hit it' } },
    channels: { guard: { need: n - 1, slot: 0 } },
    // It takes a moment longer to get its breath back: there are more of you to talk to.
    boss: { ...boss, guard: 'guard', ...(s.between ? { range: s.between.map((x) => x + road) } : {}), phases: boss.phases.map((list) => list.map(([m, a]) => (m === 'rest' ? [m, a + 0.7] : a === undefined ? [m] : [m, a]))) },
  };
}

/**
 * The tower in 3-5 is one tall room, so there is nowhere to build anything in. It
 * is drawn again instead, from the top down to the bell: a floor somebody has to
 * hold open, two shafts that open the way for each other, and a floor that takes
 * everybody. Notes, bell and creatures are where they were, and so is the rest.
 */
const TOWER = `
#######βββ##########
#######   ##########
###              ###
###      ##      ###
###    * ##   *  ###
###   #####      ###
###      ##      ###
###      ##      ###
######δδδ##ηηηηηη###
###      ##      ###
###      ##      ###
###      ##      ###
###      ######ζζ###
###      ##      ###
###      ##      ###
#######  ##      ###
##             *  ##
##     ####   ######
##                ##
## +              ##
######θθθθ##########`.trim().split('\n');

export function towerFor(room, n) {
  const rows = joinRooms([room]), top = rows.findIndex((r) => r.startsWith('#######XXX')), h = rows.length;
  const g = rows.map((r, i) => [...(TOWER[i - top] ?? r)]), put = (x, y, ch) => { g[h - 1 - y][x] = ch; };
  const left = n > 3 ? 2 : 1, right = n > 2 ? 2 : 1;
  // Somebody holds the floor open.
  for (let i = 0; i < n - 1; i++) put(12 + i * 3, 43, 'α');
  // Left holds for right, right for left, and left for right again.
  for (let i = 0; i < left; i++) { put(3 + i * 2, 35, 'γ'); put(3 + i * 2, 28, 'ε'); }
  for (let i = 0; i < right; i++) put(12 + i * 2, 31, 'ι');
  // Everybody at once.
  for (let i = 0; i < n; i++) put([5, 11, 14, 17][i], 23, 'κ');
  put(12, 45, 'σ');
  return {
    room: `\n${g.map((r) => r.join('')).join('\n')}`,
    legend: {
      α: { hold: '0a' }, β: { gate: '0a' }, γ: { hold: '1a' }, η: { gate: '1a' }, ι: { hold: '1b' }, δ: { gate: '1b' }, ε: { hold: '1c' }, ζ: { gate: '1c' },
      κ: { hold: '2a' }, θ: { gate: '2a' }, σ: { sign: 'Somebody holds the floor open' },
    },
    channels: {
      '0a': { need: n - 1, slot: 0 }, '1a': { need: left, slot: 1 }, '1b': { need: right, slot: 1 }, '1c': { need: left, slot: 1 }, '2a': { need: n, slot: 2, latch: true },
    },
    // These are settled by whoever gets below them.
    duets: [{ slot: 0, name: 'floor', y: 43, below: 40.6 }, { slot: 1, name: 'shafts', y: 40, below: 26.9 }, { slot: 2, name: 'everybody', y: 23, below: 21 }],
  };
}
