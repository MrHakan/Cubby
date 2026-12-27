/**
 * Levels people make: what they are built from, and how one fits in a link.
 *
 * A level is text already, so a link can carry the whole thing. It also carries
 * its maker's own run, and nothing opens unless that run really does finish the
 * level: nobody can be sent something impossible.
 */
import { World, CARRIED } from '../sim/world.js';
import { Pair } from '../sim/pair.js';
import { decodeInputs } from '../sim/replay.js';
import { ROAD, WORLDS, stand } from './index.js';

export const HIGH = 16;                       // rows
export const WIDE = [24, 200];                // columns, between the two ends
export const END = 4;                         // columns at each end that are always floor
export const MOST_NOTES = 6;
/** What any of these is called among players. Which one it is, its place says. */
export const MADE_AT = 58000;

/** Letters mean the same in every level people make. */
const FIXED = {
  u: { dy: 5, beats: 8, thin: true }, s: { dx: 6, beats: 8, thin: true },
  c: { dy: 4, beats: 6, hazard: true }, k: { dx: 5, beats: 6, hazard: true },
  p: { dx: 8, beats: 10, creature: 'plodder' }, w: { dx: 10, dy: 1, beats: 12, creature: 'whale' },
  r: { horn: 'right' }, l: { horn: 'left' }, n: { horn: 'up' }, e: { horn: 'ne' }, q: { horn: 'nw' },
};
/** What takes two: plates to stay on, in two colours, with what each works, and a talisman with what only its wearer sees. */
const SHARED = {
  α: { hold: 'yellow' }, β: { gate: 'yellow' }, γ: { bridge: 'yellow' }, δ: { hold: 'violet' }, ε: { gate: 'violet' }, ζ: { bridge: 'violet' },
  θ: { talisman: 'sight', eye: 0 }, κ: { bridge: 'sight', eye: 0 }, ω: { smash: true },
};
/** Any plate of a colour will do. What the talisman shows stays once its spell is broken; what a plate opens never does. */
const CHANNELS = { yellow: { need: 1, slot: 7 }, violet: { need: 1, slot: 7 }, sight: { need: 1, slot: 0 } };
export const STRINGS = ['a', 'b', 'd', 'f'];
export const SIGNS = ['x', 'y', 'z'];

/** How big a thing is when it is put down. Anything else is one cell. */
export const STAMP = { u: [3, 1], s: [3, 1], c: [2, 2], k: [2, 2], p: [3, 2], w: [5, 2] };

/** The toolbox, in drawers. */
export const PIECES = [
  ['Ground', [['#', 'Block'], ['%', 'Slippery block'], ['=', 'Plank'], ['_', 'Low step'], ['"', 'Low ceiling'], ['X', 'Cracked block'], ['O', 'Paper'], ['1', 'Swap block, first beat'], ['2', 'Swap block, second beat'], ['P', 'Plate'], ['D', 'Door']]],
  ['Notes', [['*', 'Note'], ['+', 'Grace note'], [',', 'Crotchet'], ['B', 'Bell'], ['x', 'Sign']]],
  ['Help', [['S', 'Spring'], ['M', 'Drum'], ['K', 'Piano key'], ['o', 'Spare shell'], ['F', 'Gravity orb'], ['U', 'Wind up'], ['R', 'Wind right'], ['L', 'Wind left']]],
  ['Trouble', [['^', 'Thorns, up'], ['v', 'Thorns, down'], ['<', 'Thorns, left'], ['>', 'Thorns, right'], ['!', 'Thorns that keep time'], ['H', 'Hushling'], ['T', 'Spitter'], ['c', 'Machine, up and down'], ['k', 'Machine, side to side']]],
  ['For two', [['α', 'Plate to stay on, yellow'], ['β', 'Gate, yellow'], ['γ', 'Bridge, yellow'], ['δ', 'Plate to stay on, violet'], ['ε', 'Gate, violet'], ['ζ', 'Bridge, violet'], ['θ', 'Talisman'], ['κ', 'Block only its wearer sees'], ['ω', 'What breaks the spell']]],
  ['Rides', [['u', 'Lift, up'], ['s', 'Lift, sideways'], ['p', 'Plodder'], ['w', 'Whale'], ['a', 'String'], ['r', 'Horn, right'], ['l', 'Horn, left'], ['n', 'Horn, up'], ['e', 'Horn, up and right'], ['q', 'Horn, up and left']]],
];
const ALLOWED = new Set([' ', ...PIECES.flatMap(([, list]) => list.map(([ch]) => ch)), ...STRINGS, ...SIGNS]);

const blankRow = (w) => ' '.repeat(w);

/** @returns a new level: a floor, one step, one note */
export function fresh(world = 0) {
  const w = 48, rows = Array.from({ length: HIGH }, () => blankRow(w));
  for (let y = 0; y < 3; y++) rows[y] = '#'.repeat(w);
  rows[3] = `${' '.repeat(22)}####${' '.repeat(22)}`;
  rows[5] = `${' '.repeat(23)}*${' '.repeat(24)}`;
  return { id: Math.random().toString(36).slice(2, 10), title: '', world, a: 3, b: 3, rows, signs: ['', '', ''], rope: false, proof: null };
}

/** Rows count from the bottom here; the level text counts from the top. */
export function toText({ rows, a, b }) {
  return rows.map((row, y) => {
    const left = y < a ? '####' : y === a ? '  @ ' : '    ';
    const right = y < b ? '####' : y === b ? '  G ' : '    ';
    return left + row + right;
  }).reverse().join('\n');
}

/** Whether it takes two. */
export const forTwo = ({ rows }) => rows.some((r) => [...r].some((ch) => SHARED[ch]));

export function toData(draft) {
  const legend = { ...FIXED }, two = forTwo(draft);
  if (two) Object.assign(legend, SHARED);
  for (const ch of STRINGS) legend[ch] = { string: true };
  SIGNS.forEach((ch, i) => { legend[ch] = { sign: draft.signs[i] || '…' }; });
  const own = [...toText(draft)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
  return {
    // On a rope other rules hold, so it is another level.
    id: draft.rope ? 'tied' : 'made', ...(draft.rope ? { rope: true } : {}), title: draft.title, world: draft.world, bpm: WORLDS[draft.world].bpm,
    // One long duet, that is over when the spell is broken and not before.
    ...(two ? { company: true, channels: CHANNELS, duets: [{ slot: 0, name: 'made', x0: ROAD, x1: 1e9, y: draft.a }] } : {}),
    seed: 200 + (own % 97), nth: -1, last: true, legend, rooms: [`\n${toText(draft)}`], run: draft.proof,
  };
}

export const build = (draft) => { const data = toData(draft); return [data, stand(data)]; };

/** What still has to be put right before it can be played, in words. */
export function problem({ rows, rope }) {
  const all = rows.join(''), count = (ch) => all.split(ch).length - 1;
  if (!count('*')) return 'Every level needs a note to find.';
  if (count('*') > MOST_NOTES) return 'Six notes is the most a level can hold.';
  if (STRINGS.some((ch) => count(ch) % 2)) return 'A string needs two ends.';
  for (const [plate, ...works] of ['αβγ', 'δεζ']) if (!count(plate) && works.some(count)) return 'A gate or a bridge needs a plate of its colour.';
  if (count('θ') > 1 || count('ω') > 1) return 'One talisman is the most a level can hold.';
  if (count('θ') !== count('ω')) return 'A talisman needs something that breaks its spell.';
  if (count('κ') && !count('θ')) return 'Somebody has to see the hidden blocks. Put a talisman in.';
  if (rope && forTwo({ rows })) return 'A rope and pieces for two don’t go together. Take one of them out.';
  if (count('H') + count('T') > 40 || [...'uscpwk'].reduce((n, ch) => n + count(ch), 0) > 240) return 'That is more than the stage can hold. Take a few creatures or machines out.';
  return null;
}

/** Does this run finish this level? */
export function proven(level, run) {
  if (!run?.keys) return null;
  const pair = level.data.company ? new Pair(level) : null, w = pair ? pair.me : new World(level);
  w.silent = true;
  const { from } = run;
  // It has to begin where everybody begins.
  if (Math.abs(from.x - level.startX) > 0.5 || Math.abs(from.y - level.spawn.y) > 4) return null;
  w.arrive(from);
  pair?.begin();
  for (const mask of decodeInputs(run.keys)) {
    if (pair) pair.step(mask); else w.step(mask);
    const lead = pair ? pair.me : w;
    if (lead.s.won) return lead.time;
  }
  return null;
}

// -------------------------------------------------------------------- links

const b64 = {
  to: (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  from: (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)),
};
const LIMIT = 200000;

async function squeeze(bytes, Stream) {
  const s = new Stream('deflate-raw'), w = s.writable.getWriter(), out = [];
  const feed = w.write(bytes).then(() => w.close());
  feed.catch(() => {});                       // the reader hears about it too
  let n = 0;
  for (const r = s.readable.getReader(); ;) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.length;
    if (n > LIMIT) { r.cancel(); throw new Error('too big'); }
    out.push(value);
  }
  const all = new Uint8Array(n);
  let at = 0;
  for (const c of out) { all.set(c, at); at += c.length; }
  return all;
}

/** A level and its maker's run, if there is one yet, with as little around them as possible. */
export const folded = ({ title, world, a, b, rows, signs, rope, proof }) => ({ t: title, w: world, a, b, n: rows[0].length, r: rows.map((k) => k.trimEnd()), s: signs, ...(rope ? { o: 1 } : {}), ...(proof ? { f: proof.from, k: proof.keys } : {}) });
export const pack = (draft) => seal(folded(draft));

/** Anything, as text that can stand in a link. */
export async function seal(what) {
  const bytes = new TextEncoder().encode(JSON.stringify(what));
  if (typeof CompressionStream === 'undefined') return `0${b64.to(bytes)}`;
  return `1${b64.to(await squeeze(bytes, CompressionStream))}`;
}
export async function unseal(code) {
  if (code.length > LIMIT) throw new Error('too big');
  const raw = b64.from(code.slice(1)), what = JSON.parse(new TextDecoder().decode(code[0] === '1' ? await squeeze(raw, DecompressionStream) : raw));
  if (!what || typeof what !== 'object') throw new Error('nothing in it');
  return what;
}

/** The run in a link: how it began, and which buttons. */
export function readRun(d) {
  const from = {};
  for (const k of [...CARRIED, 'x', 'y', 'g']) {
    const v = d.f?.[k];
    if (typeof v !== 'boolean' && !(Number.isFinite(v) && Math.abs(v) < (k === 'x' || k === 'y' ? 1000 : 25))) throw new Error('bad start');
    from[k] = v;
  }
  // Dots between them, always: were they optional, a long word without any would keep this busy for years.
  if (typeof d.k !== 'string' || !/^[0-9a-v][0-9a-z]{1,4}(?:\.[0-9a-v][0-9a-z]{1,4})*\.?$/.test(d.k)) throw new Error('bad run');
  if (d.k.split('.').reduce((sum, k) => sum + (k ? parseInt(k.slice(1), 36) : 0), 0) > 120 * 1200) throw new Error('long run');
  return { from, keys: d.k };
}

const whole = (v, lo, hi) => { if (!Number.isInteger(v) || v < lo || v > hi) throw new Error('out of range'); return v; };
const words = (v, most) => { if (typeof v !== 'string') throw new Error('not text'); return v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, most); };

/** A level as it was packed, checked piece by piece: it came from a stranger, so nothing is taken on trust. */
export function readDraft(d, id = '') {
  const n = whole(d.n, ...WIDE);
  if (!Array.isArray(d.r) || d.r.length !== HIGH) throw new Error('wrong height');
  const rows = d.r.map((row) => {
    if (typeof row !== 'string' || row.length > n || [...row].some((ch) => !ALLOWED.has(ch))) throw new Error('unknown piece');
    return row.padEnd(n, ' ');
  });
  return {
    id, title: words(d.t, 40), world: whole(d.w, 0, WORLDS.length - 1),
    a: whole(d.a, 1, HIGH - 5), b: whole(d.b, 1, HIGH - 5), rows,
    signs: [0, 1, 2].map((i) => words(d.s?.[i] ?? '', 90)), rope: d.o === 1, proof: d.k === undefined ? null : readRun(d),
  };
}

/** How a level is played once it is out in the world: under a name of its own, with its maker's time and the link it came by. */
export const posted = ({ draft, data, level, time }, code, mine = false) => ({ draft, level, meta: { ...data, id: 'post', plain: data, theirs: time, code, mine } });

/** Read a link. */
export async function unpack(code) {
  const draft = readDraft(await unseal(code));
  if (!draft.proof || problem(draft)) throw new Error('not finished');
  const [data, level] = build(draft), time = proven(level, draft.proof);
  if (time == null) throw new Error('nobody has finished this');
  return { draft, data, level, time };
}
