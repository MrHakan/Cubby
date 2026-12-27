/**
 * The same level, for more than one.
 *
 * A level is a row of rooms. For company, some duets are built in where two rooms
 * meet, and the row gets longer. Every layout of a level knows which piece of it
 * is which, so that a place in one can be found in another. A boss has only its
 * arena, which is drawn again instead (see arenas.js).
 */
import { joinRooms, parseLevel } from '../sim/level.js';
import { DUETS, castOf, setAt } from './duets.js';
import { arenaFor, towerFor } from './arenas.js';

/** Levels of a single tall room. */
const TALL = new Set(['3-5']);

/** Where a duet can stand: after which room, and how high the ground is there. */
export function slotsOf(level) {
  const { data } = level, own = data.rooms.slice(1);             // the first is the road
  if (data.boss || TALL.has(data.id)) return [];                 // one room, which is drawn again instead
  const grids = own.map((r) => joinRooms([r])), cast = castOf(data.id, data.title);
  const open = [];
  let x = level.entry.len;
  for (let i = 0; i + 1 < grids.length; i++) {
    const g = grids[i], w = g[0].length, next = grids[i + 1];
    x += w;
    const at = (grid, cx, y) => grid[grid.length - 1 - y]?.[cx] ?? ' ';
    const ground = (grid, cx) => { let y = 0; while (at(grid, cx, y) === '#') y++; return y; };
    const clear = (grid, cx, y0) => { for (let y = y0; y < grid.length; y++) if (at(grid, cx, y) !== ' ') return false; return true; };
    const h = ground(g, w - 1);
    if (h < 2 || h > 13 || ground(g, w - 2) !== h || !clear(g, w - 1, h) || !clear(g, w - 2, h) || !clear(next, 0, ground(next, 0))) continue;
    // Nothing may be on its way from one room into the other.
    const crosses = (a, b) => Math.min(a, b) < x + 1 && Math.max(a, b) > x - 1;
    if (level.movers.some((m) => crosses(Math.min(m.x, m.x + m.dx) - m.hw, Math.max(m.x, m.x + m.dx) + m.hw)) || level.strings.some((k) => crosses(k.x0, k.x1))) continue;
    open.push({ after: i, height: h, x });
  }
  // Spread them out, and make up the number at the end of the level.
  const want = cast.length, picked = [];
  for (let k = 0; k < want && open.length; k++) {
    const ideal = level.entry.len + ((level.w - level.entry.len) * (k + 1)) / (want + 1);
    open.sort((a, b) => Math.abs(a.x - ideal) - Math.abs(b.x - ideal));
    picked.push(open.shift());
  }
  picked.sort((a, b) => a.x - b.x);
  // The end of a level will do as well, unless it is somewhere to arrive upside down.
  const g = grids.at(-1), W = g[0].length, sky = [0, 1, 2, 3, 4].every((k) => ' G'.includes(g[g.length - 1 - level.exit.y - k]?.[W - 1] ?? ' '));
  if (picked.length < want && sky && level.exit.y > 1) picked.push({ after: grids.length - 1, height: level.exit.y, x: level.w, end: true });
  // On low ground the hole under the bridge is no deeper than a step. Whatever people make gets another room there.
  const low = (s, i) => data.id === 'made' && s.height < 4 && cast[i] === 'bridge';
  return picked.map((s, i) => ({ ...s, name: low(s, i) ? cast[i + 1] : cast[i] }));
}

/** The pieces of a level for one: its road, and its rooms. */
export function piecesOf(level) {
  let x = 0;
  return level.data.rooms.map((r, i) => {
    const w = joinRooms([r])[0].length, p = { key: `r${i}`, x, w };
    x += w;
    return p;
  });
}

/** @returns {object} level data with the duets in it, road and all, ready to parse */
function arrange(level, n) {
  const { data } = level;
  if (data.boss) {
    // A boss has one room, and it is that room that changes.
    const { room, legend, channels, boss } = arenaFor(data.rooms[1], data.boss, n, level.entry.len);
    return { data: { ...data, rooms: [data.rooms[0], room], legend: { ...data.legend, ...legend }, channels, boss, party: n }, pieces: level.pieces };
  }
  // One that somebody has made for people on a rope stays just as they made it.
  // And so does one that already has pieces for more than one in it.
  if (data.rope || data.company) return { data: { ...data, party: n }, pieces: level.pieces };
  if (TALL.has(data.id)) {
    const { room, legend, channels, duets } = towerFor(data.rooms[1], n);
    return { data: { ...data, rooms: [data.rooms[0], room], legend: { ...data.legend, ...legend }, channels, duets, party: n }, pieces: level.pieces };
  }
  const slots = slotsOf(level), rooms = [], pieces = [], duets = [], legend = { ...data.legend }, channels = {};
  let x = 0, next = 0;
  const letter = () => String.fromCodePoint(0x3b1 + next++);
  const lay = (key, text, w) => { rooms.push(text); pieces.push({ key, x, w }); x += w; };
  data.rooms.forEach((room, i) => {
    const here = slots.find((s) => s.after === i - 1), last = i === data.rooms.length - 1, w = joinRooms([room])[0].length;
    lay(`r${i}`, here?.end ? room.replace('G', ' ') : room, w);
    if (!here) return;
    const slot = slots.indexOf(here), d = DUETS[here.name](n), map = {};
    for (const [name, c] of Object.entries(d.channels)) channels[`${slot}${name}`] = { ...c, slot };
    for (const [ch, spec] of Object.entries(d.legend)) {
      const k = map[ch] = letter(), to = { ...spec };
      for (const f of ['hold', 'gate', 'bridge', 'sheath', 'talisman']) if (to[f]) to[f] = `${slot}${to[f]}`;
      legend[k] = to;
    }
    let text = setAt({ ...d, art: d.art.replace(/[α-ω]/g, (ch) => map[ch]) }, here.height);
    if (last && here.end) {
      // The way out moves to the far end of it.
      const rows = text.split('\n'), y = rows.length - 1 - here.height;
      rows[y] = `${rows[y].slice(0, d.w - 1)}G`;
      text = rows.join('\n');
    }
    duets.push({ slot, name: here.name, x0: x, x1: x + d.w - 2.5, y: here.height, ...(d.veil ? { veil: true } : {}) });
    lay(`d${slot}`, `\n${text}`, d.w);
  });
  return { data: { ...data, rooms, legend, channels, duets, party: n }, pieces };
}

/** A level for `n`. The same object every time. */
export function partyOf(level, n) {
  const base = level.base || level;
  if (n <= 1) return base;
  base.parties ||= [];
  if (base.parties[n]) return base.parties[n];
  // Levels for people on a rope are drawn for company in the first place.
  if (base.tied) return (base.parties[n] = base.tied(n));
  const { data, pieces } = arrange(base, n), out = parseLevel(data);
  Object.assign(out, { base, pieces, place: base.place, redrawn: !!base.boss || TALL.has(data.id) });
  let more = 10;
  // Number the notes as they are in the level for one, and then one for each duet.
  out.noteIds = base.boss ? null : out.notes.map((k) => {
    const p = pieceAt(out, k.x);
    if (p.key[0] === 'd') return 10 + Number(p.key[1]);
    const home = base.pieces.find((q) => q.key === p.key);
    const was = base.notes.findIndex((b) => b.x === k.x - p.x + home.x && b.y === k.y);
    return was < 0 ? more++ : was;                             // a note that is only there for company
  });
  return (base.parties[n] = out);
}

export const pieceAt = (level, x) => level.pieces.findLast((p) => x >= p.x) || level.pieces[0];

/**
 * The same, for somebody who has to be put down somewhere: if the room isn't
 * there, at the end of the one before it.
 */
export function locate(from, to, x, y) {
  const there = across(from, to, x);
  if (there !== null) return { x: there, y };
  const here = pieceAt(from, x), before = from.pieces[from.pieces.indexOf(here) - 1], home = to.pieces.find((p) => p.key === before.key);
  return { x: home.x + home.w - 1.2, y: from.duets.find((d) => `d${d.slot}` === here.key).y };
}

/**
 * Where a place in one layout is in another. Null if it is in a room the other
 * doesn't have.
 */
export function across(from, to, x) {
  if (from === to || !from.pieces || !to.pieces) return x;
  const p = pieceAt(from, x), q = to.pieces.find((k) => k.key === p.key);
  return q ? x - p.x + q.x : null;
}
