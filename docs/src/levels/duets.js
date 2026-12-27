/**
 * Duets: rooms that need company.
 *
 * When somebody comes through a portal, a few of these are built into the level
 * between its own rooms. Each is drawn for the number of people there are: with
 * two, one holds a plate while the other goes on; with four, three do. As soon
 * as anybody reaches the far end the room is settled, and stays open for good.
 *
 * Every one starts and ends on flat ground at the same height, so it can stand
 * anywhere two rooms already meet. `tools/duets.mjs` finishes each of them, for
 * every number of players, with everybody but one standing still at a time.
 */

const TALL = 16;                              // more than anybody can climb alone
const FLOOR = 4;                              // rows of ground, until it is set to its place

/** A sheet to draw a room on. y counts up from the bottom. */
function sheet(w, h = FLOOR + TALL) {
  const g = Array.from({ length: h }, () => Array(w).fill(' '));
  const s = {
    w, legend: {}, channels: {}, veil: false,
    put(x, y, ch) { if (y < h) g[y][x] = ch; return s; },
    fill(x0, y0, x1, y1, ch) { for (let y = y0; y <= Math.min(y1, h - 1); y++) for (let x = x0; x <= x1; x++) g[y][x] = ch; return s; },
    pit(x0, x1) { return s.fill(x0, 0, x1, FLOOR - 1, ' ').fill(x0, 0, x1, 0, '#').fill(x0, 1, x1, 1, '^'); },
    /** A wall nobody gets over, with a way through for whoever is let. */
    wall(x, ch, high = 3) { return s.fill(x, FLOOR + high, x + 1, h - 1, '%').fill(x, FLOOR, x + 1, FLOOR + high - 1, ch); },
    /** A block to climb, with something on top. */
    perch(x, high, ch) { return s.fill(x - 1, FLOOR, x + 1, FLOOR + high - 1, '#').put(x, FLOOR + high, ch); },
    /** Somewhere only a small Cubby fits. */
    burrow(x, ch) { return s.fill(x - 2, FLOOR + 1, x + 2, FLOOR + 2, '#').put(x - 2, FLOOR, '"').put(x - 1, FLOOR, '"').put(x, FLOOR, ch).put(x + 1, FLOOR, '"').put(x + 2, FLOOR, '"'); },
    def(ch, spec) { s.legend[ch] = spec; return s; },
    channel(name, spec = {}) { s.channels[name] = spec; return s; },
    done() { return { art: g.map((r) => r.join('')).reverse().join('\n'), legend: s.legend, channels: s.channels, w, ...(s.veil ? { veil: true } : {}) }; },
  };
  s.fill(0, 0, w - 1, FLOOR - 1, '#').put(1, FLOOR, 'B');
  return s;
}
const G = 'αβγδεζηθικλμ';                      // letters the levels themselves never use

/**
 * The courses nobody can see but whoever wears a talisman. Each block is
 * [gap before it, width, height of its top, how thick], from the edge of one
 * island to the next. A list with two courses in it has an island between them,
 * with a gate the walkers hold open for each other. `eyes` is how many talismans
 * there are: each shows every so many-th block, and all of them have to be worn.
 */
const COURSES = {
  spell1: {
    2: { eyes: 1, ways: [[[3, 3, 0], [3, 2, 1], [3, 2, 2], [4, 3, 0], [2, 2, 1], [4, 2, -1], [3, 2, 1]]] },
    3: { eyes: 1, ways: [[[3, 3, 1], [3, 2, 2], [4, 2, 0], [3, 2, 1]], [[3, 2, -1], [3, 2, 1], [2, 2, 2], [4, 3, 0]]] },
    4: { eyes: 2, ways: [[[2, 2, 1], [3, 2, -1], [3, 3, 1], [3, 2, 2]], [[3, 2, 1], [4, 2, 0], [2, 2, 2], [3, 3, 1]]] },
  },
  spell2: {
    2: { eyes: 1, ways: [[[3, 2, 1], [2, 2, 3], [4, 2, 2], [4, 2, -1], [2, 2, 1], [3, 1, 3, 3], [3, 2, 0], [4, 2, 1]]] },
    3: { eyes: 2, ways: [[[2, 2, 1], [3, 2, 2], [2, 2, 4], [4, 2, 1], [4, 2, -1], [2, 2, 1], [4, 2, 0], [3, 2, 2]]] },
    4: { eyes: 2, ways: [[[4, 2, 0], [2, 2, 2], [3, 1, 4, 3], [4, 2, 1], [3, 2, 2]], [[3, 2, 2], [4, 2, -1], [2, 2, 1], [3, 2, 3], [4, 2, 0]]] },
  },
  spell3: {
    2: { eyes: 1, ways: [[[4, 2, 1], [2, 2, 3], [3, 1, 5, 4], [4, 2, 2], [4, 2, 0], [2, 1, 2, 3], [4, 2, 1], [2, 2, -1], [4, 2, 1]]] },
    3: { eyes: 2, ways: [[[3, 2, 2], [4, 1, 1], [2, 2, 3], [3, 2, 5], [4, 2, 3], [4, 2, 0], [2, 2, 2], [4, 1, 1], [3, 2, -1], [3, 2, 1]]] },
    4: { eyes: 3, ways: [[[3, 2, 1], [3, 2, 3], [2, 1, 5, 4], [4, 2, 3], [4, 2, 1], [4, 2, -1], [2, 2, 1], [3, 1, 3, 3], [4, 2, 1], [3, 2, 2], [4, 2, 0]]] },
  },
};
const VEILS = 'κλμ';

/** Whoever takes the talisman sees the way, and can do nothing but look. The others walk it. */
function spell(name, n) {
  const { eyes, ways } = COURSES[name][n], relay = ways.length > 1;
  const shore = 7 + eyes * 4 + (relay ? 4 : 0) + 2, middle = 12, far = 16;
  const long = (way) => way.reduce((sum, [gap, w]) => sum + gap + w, 0) + 3;
  const s = sheet(shore + ways.reduce((sum, way) => sum + long(way), 0) + (relay ? middle : 0) + far);
  s.veil = true;
  s.put(4, FLOOR + 4, 'σ').def('σ', { sign: eyes > 1 ? 'Each of you will see a part of the way. The others walk it' : 'Whoever takes it sees the way. The others walk it' });
  s.channel('a', { need: eyes }).channel('z', { need: 0 }).def('ζ', { gate: 'z' }).def('ω', { smash: true });
  for (let k = 0; k < eyes; k++) s.fill(6 + k * 4, FLOOR + 1, 8 + k * 4, FLOOR + 1, '=').put(7 + k * 4, FLOOR + 2, G[k]).def(G[k], { talisman: 'a', eye: k }).def(VEILS[k], { bridge: 'a', eye: k });
  let x = shore, i = 0;
  if (relay) s.channel('c').def('δ', { hold: 'c' }).def('ε', { gate: 'c' }).put(shore - 3, FLOOR, 'δ');
  ways.forEach((way, part) => {
    if (part) {
      s.wall(x + 3, 'ε').put(x + 8, FLOOR, 'δ');
      x += middle;
    }
    s.fill(x, 0, x + long(way) - 1, FLOOR - 1, ' ');
    for (const [gap, w, top, thick = 1] of way) {
      x += gap;
      s.fill(x, FLOOR + top - thick, x + w - 1, FLOOR + top - 1, VEILS[i++ % eyes]);
      x += w;
    }
    x += 3;
  });
  return s.put(x + 4, FLOOR, 'ω').wall(x + 8, 'ζ').put(x + 12, FLOOR + 1, '*').done();
}

export const DUETS = {
  /** Hold the door. */
  doorman(n) {
    const s = sheet(20 + (n - 2) * 7).channel('a', { need: n - 1 }).def('α', { hold: 'a' }).def('β', { gate: 'a' });
    s.put(4, FLOOR + 3, 'σ').def('σ', { sign: 'Somebody holds it. Somebody goes on' });
    s.perch(7, 2, 'α');
    if (n > 2) s.burrow(14, 'α');
    if (n > 3) s.fill(20, FLOOR, 21, FLOOR + 3, '#').put(21, FLOOR + 4, 'α');
    const x = 12 + (n - 2) * 7;
    return s.wall(x, 'β').put(x + 4, FLOOR + 1, '*').done();
  },

  /** A bridge that is there for as long as it is held. */
  bridge(n) {
    const first = 6 + (n - 1) * 5, long = 25, s = sheet(first + long + 5);
    s.pit(first, first + long - 1).put(4, FLOOR + 3, 'σ').def('σ', { sign: 'It is only there while it is held' });
    s.channel('a', { need: n - 1 }).def('α', { hold: 'a' }).def('β', { bridge: 'a' }).put(5, FLOOR, 'α');
    if (n > 2) s.burrow(11, 'α');
    if (n > 3) s.perch(16, 1, 'α');
    for (let x = first; x < first + long; x++) if ((x - first) % 8 < 6) s.put(x, FLOOR - 1, 'β');
    return s.put(first + 12, FLOOR + 1, '*').done();
  },

  /** Everybody at once. */
  chord(n) {
    const s = sheet(16 + n * 6).channel('a', { need: n, latch: true }).def('α', { hold: 'a' }).def('β', { gate: 'a' });
    s.put(4, FLOOR + 3, 'σ').def('σ', { sign: 'Everybody at once' });
    s.put(6, FLOOR, 'α').perch(12, 2, 'α');
    if (n > 2) s.burrow(18, 'α');
    if (n > 3) s.fill(23, FLOOR, 24, FLOOR + 3, '#').put(24, FLOOR + 4, 'α');
    const x = 9 + n * 6;
    return s.wall(x, 'β').put(x + 4, FLOOR + 1, '*').done();
  },

  /** Too high to jump, unless it is off somebody. */
  legup(n) {
    const tiers = n > 2 ? 2 : 1, s = sheet(20 + tiers * 9, FLOOR + tiers * 9 + 8);
    s.put(4, FLOOR + 5, 'σ').def('σ', { sign: 'A friend makes a good step' }).def('α', { stand: true }).def('β', { bridge: 'a' }).channel('a', { need: 0 });
    let x = 10, y = FLOOR;
    for (let i = 0; i < tiers; i++, x += 9, y += 9) {
      s.fill(x, y, x + (tiers - i) * 9 - 1, y + 8, '#').fill(x, y, x, y + 8, '%');
      s.put(x - 2, y, 'α');
      // Steps for whoever stood underneath, once the others are across.
      for (const [dx, dy] of [[4, 1], [7, 3], [4, 5], [7, 7], [4, 8]]) if (x - dx >= 0) s.put(x - dx, y + dy, 'β').put(x - dx + 1, y + dy, 'β');
    }
    return s.put(x - 5, y + 1, '*').done();
  },

  /** Hold it for them, and then they hold it for you. */
  relay(n) {
    const s = sheet(29 + n * 4).channel('a').channel('b', { need: n, latch: true });
    s.def('α', { hold: 'a' }).def('β', { gate: 'a' }).def('γ', { hold: 'b' }).def('δ', { gate: 'b' });
    s.put(4, FLOOR + 3, 'σ').def('σ', { sign: 'Hold it for them. Then they hold it for you' });
    s.put(16, FLOOR + 5, 'τ').def('τ', { sign: 'Now hold it for them' }).put(18 + n * 2, FLOOR + 3, 'υ').def('υ', { sign: 'Everybody at once' });
    s.perch(6, 2, 'α').wall(11, 'β').perch(16, 2, 'α').put(13, FLOOR + 1, '*');
    for (let i = 0; i < n; i++) s.put(20 + i * 4, FLOOR, 'γ');
    return s.wall(20 + n * 4, 'δ').done();
  },

  /** Thorns that lie down while somebody asks them to. */
  thorns(n) {
    const parts = n - 1, x0 = 6 + parts * 3, long = 6, s = sheet(x0 + parts * long + 8);
    s.put(4, FLOOR + 3, 'σ').def('σ', { sign: 'They lie down while somebody asks them to' });
    const x1 = x0 + parts * long + 1;
    s.fill(x0, FLOOR + 2, x1, FLOOR + TALL - 2, '#').fill(x0, FLOOR + 2, x0, FLOOR + TALL - 2, '%');
    for (let i = 0; i < parts; i++) {
      const name = 'abc'[i], hold = G[i * 2], pin = G[i * 2 + 1];
      s.channel(name).def(hold, { hold: name }).def(pin, { sheath: name });
      if (i === 1) s.perch(5 + i * 3, 1, hold); else s.put(5 + i * 3, FLOOR, hold);
      s.fill(x0 + 1 + i * long, FLOOR, x0 + long + i * long, FLOOR, pin);
    }
    return s.put(x1 + 2, FLOOR + 1, '*').done();
  },

  /** One high, one low, each opening the way for the other. */
  split(n) {
    const s = sheet(38), low = n > 3 ? 2 : 1, high = n > 2 ? 2 : 1;
    s.channel('a', { need: low }).channel('b', { need: high }).channel('c', { need: low });
    s.def('α', { hold: 'a' }).def('β', { gate: 'a' }).def('γ', { hold: 'b' }).def('δ', { gate: 'b' }).def('ε', { hold: 'c' }).def('ζ', { gate: 'c' });
    s.put(4, FLOOR + 3, 'σ').def('σ', { sign: 'One high, one low' });
    // A cliff with two passages through it, and a step up to the higher one.
    s.fill(9, FLOOR, 33, FLOOR + TALL - 1, '#').fill(9, FLOOR, 9, FLOOR + TALL - 1, '%').fill(6, FLOOR, 7, FLOOR + 1, '#');
    s.fill(9, FLOOR, 33, FLOOR + 2, ' ').fill(9, FLOOR + 5, 33, FLOOR + 7, ' ');
    for (let i = 0; i < low; i++) s.put(12 + i * 2, FLOOR, 'α').put(25 + i * 2, FLOOR, 'ε');
    for (let i = 0; i < high; i++) s.put(19 + i * 2, FLOOR + 5, 'γ');
    s.fill(16, FLOOR + 5, 16, FLOOR + 7, 'β').fill(22, FLOOR, 22, FLOOR + 2, 'δ').fill(29, FLOOR + 5, 29, FLOOR + 7, 'ζ');
    return s.put(32, FLOOR + 6, '*').done();
  },

  spell1: (n) => spell('spell1', n),
  spell2: (n) => spell('spell2', n),
  spell3: (n) => spell('spell3', n),
};

/** Which duets each level is given: one new idea at a time, then all of them. */
const CAST = {
  '1-1': ['doorman', 'bridge'], '1-2': ['relay', 'doorman'], '1-3': ['bridge', 'chord'], '1-4': ['legup', 'chord'], '1-5': ['legup'],
  '2-1': ['chord', 'legup'], '2-2': ['thorns', 'bridge'], '2-3': ['bridge', 'relay'], '2-4': ['spell1', 'thorns'], '2-5': ['split', 'chord'],
  '3-1': ['legup', 'bridge'], '3-2': ['thorns', 'split'], '3-3': ['relay', 'legup'], '3-4': ['split', 'doorman'], '3-5': [],
  '4-1': ['bridge', 'thorns'], '4-2': ['doorman', 'split'], '4-3': ['chord', 'spell2'], '4-4': ['thorns', 'legup'], '4-5': ['relay', 'bridge'],
  '5-1': ['legup', 'split'], '5-2': ['relay', 'thorns'], '5-3': ['bridge', 'chord'], '5-4': ['split', 'legup'], '5-5': ['doorman', 'bridge', 'chord'],
  '6-1': ['chord', 'doorman'], '6-2': ['bridge', 'legup'], '6-3': ['legup', 'spell3'], '6-4': ['split', 'bridge'], '6-5': ['thorns', 'chord'], '6-6': ['relay', 'split'],
};
/** The talismans turn up three times in the whole game, and nowhere else. */
const ALL = Object.keys(DUETS).filter((k) => !COURSES[k]);
export const spellIn = (id) => (CAST[id] || []).find((k) => COURSES[k]);

/** Levels from anywhere else are cast by their name. */
export function castOf(id, word) {
  if (CAST[id]) return CAST[id];
  let h = 7;
  for (const c of `${id}${word}`) h = (Math.imul(h, 31) + c.codePointAt(0)) >>> 0;
  const a = h % ALL.length;
  return [ALL[a], ALL[(a + 1 + ((h >>> 8) % (ALL.length - 1))) % ALL.length]];
}

/** Set a duet on ground of another height. */
export function setAt(duet, height) {
  const rows = duet.art.split('\n');
  if (height >= FLOOR) return [...rows, ...Array(height - FLOOR).fill('#'.repeat(duet.w))].join('\n');
  // Lower ground: take rows out from just above the bottom.
  return [...rows.slice(0, rows.length - FLOOR), ...rows.slice(rows.length - FLOOR, rows.length - FLOOR + height - 1), rows.at(-1)].join('\n');
}
