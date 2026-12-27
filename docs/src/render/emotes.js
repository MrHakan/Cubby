/**
 * What one Cubby can say to another: eight pictures made of blocks, and never a
 * word. They have to be read in a moment, over any scenery, by anybody.
 *
 * The same drawings are the buttons and the things that hop about over a head.
 */
import { clamp, rgb } from './math.js';

const INK = { K: '#1a1430', Y: '#ffc93c', y: '#f0a020', W: '#ffffff', R: '#ff3f5f', r: '#c41f45', G: '#37d67a', g: '#1fa257', B: '#4aa8ff', b: '#2f6fe0', O: '#ff9d3c', S: '#ffe9b8', P: '#ff7fa0', T: '#8a5a34' };

const ART = {
  wave: `
...KK.KK...
..KYYKYYK..
.KKYYKYYKK.
KYKYYKYYKYK
KYKYYYYYKYK
KYYYYYYYYYK
.KYYYYYYYYK
KKYYYYYYYK.
KYYYYYYYyK.
.KKYYYYyK..
...KKKKK...`,
  here: `
...KKKKK...
...KOOOK...
...KOOOK...
...KOOOK...
KKKKOOOKKKK
KOOOOOOOOOK
.KOOOOOOOK.
..KOOOOOK..
...KOOOK...
....KOK....
.....K.....`,
  go: `
.....KK....
.....KGK...
.....KGGK..
KKKKKKGGGK.
KGGGGGGGGGK
KGGGGGGGGGK
KggggggGGK.
KKKKKKGGK..
.....KGK...
.....KK....`,
  wait: `
KKKKKKKKKKK
KTTTTTTTTTK
KKWWWWWWWKK
.KWYYYYYWK.
..KWYYYWK..
...KWYWK...
..KWWYWWK..
.KWWWYWWWK.
KKWYYYYYWKK
KTTTTTTTTTK
KKKKKKKKKKK`,
  yes: `
.....KKK...
....KYYYK..
....KYYYK..
...KYYYK...
KKKYYYYKKKK
KBKYYYYYYYK
KBKYYYYKKKK
KBKYYYYYYYK
KBKYYYYKKK.
KBKYYYYYYK.
KKKKKKKKK..`,
  love: `
.KKK...KKK.
KRRRK.KRRRK
KRWWRKRRRRK
KRWRRRRRRRK
KRRRRRRRRRK
KRRRRRRRRrK
.KRRRRRRrK.
..KRRRRrK..
...KRRrK...
....KrK....
.....K.....`,
  laugh: `
...KKKKK...
..KYYYYYK..
.KYYYYYYYK.
KYYKYYYKYYK
KYKYKYKYKYK
KYYYYYYYYYK
BBKKKKKKKBB
BBKWWWWWKBB
.KYKRRRKYK.
..KYKKKYK..
...KKKKK...`,
  cry: `
...KKKKK...
..KYYYYYK..
.KYYYYYYYK.
KYKKYYYKKYK
KKYYYYYYYKK
KYBBYYYBBYK
KYBBKKKBBYK
KYBKRRRKBYK
.KBKKKKKBK.
..KBYYYBK..
...KKKKK...`,
};

/** In the order of the keys, and clockwise from the top on a stick. */
export const EMOTES = Object.keys(ART);
export const LASTS = 2.6;                    // seconds one stays up

const GRID = Object.fromEntries(EMOTES.map((id) => {
  const rows = ART[id].trim().split('\n'), h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const cells = rows.flatMap((r, y) => [...r].flatMap((ch, x) => (ch === '.' ? [] : [{ x: x - (w - 1) / 2, y: (h - 1) / 2 - y, ch, col: rgb(INK[ch]) }])));
  return [id, { w, h, cells, rows }];
}));

/** The same drawing, flat, for a button. */
export function icon(id) {
  const { rows, w, h } = GRID[id];
  const by = {};
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { if (r[x] === '.') continue; let n = 1; while (r[x + n] === r[x]) n++; (by[r[x]] ||= []).push(`M${x} ${y}h${n}v1h${-n}z`); x += n - 1; } });
  return `<svg viewBox="-0.5 -0.5 ${w + 1} ${h + 1}" aria-hidden="true" shape-rendering="crispEdges">${Object.entries(by).map(([ch, d]) => `<path fill="${INK[ch]}" d="${d.join('')}"/>`).join('')}</svg>`;
}

const back = (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;       // a little too far, and back
const ease = (k) => k * k * (3 - 2 * k);

/** How each one moves. `t` is seconds since it came up. Turned by `rot` about a point `pivot` below its middle. */
const MOVE = {
  wave: (t) => ({ rot: Math.sin(t * 10) * 0.42, pivot: 0.5 }),
  here: (t) => ({ dy: -0.05 - Math.abs(Math.sin(t * 5.2)) * 0.34, sy: 1 + 0.12 * Math.cos(t * 10.4) }),
  go: (t) => ({ dx: ease((t * 1.7) % 1) * 0.5 - 0.2 }),
  wait: (t) => { const turn = Math.floor(t / 0.85), k = clamp(((t % 0.85) - 0.4) / 0.45, 0, 1); return { rot: -(turn + ease(k)) * Math.PI }; },
  yes: (t) => ({ dy: 0.2 * Math.abs(Math.sin(t * 6)) * Math.exp(-t * 0.7), rot: Math.sin(t * 6) * 0.14 }),
  love: (t) => { const k = (t * 1.35) % 1, beat = Math.exp(-k * 9) + 0.6 * Math.exp(-(((k - 0.24) * 9) ** 2)); return { sx: 1 + beat * 0.2, sy: 1 + beat * 0.2 }; },
  laugh: (t) => ({ dx: Math.sin(t * 41) * 0.035, dy: Math.abs(Math.sin(t * 13)) * 0.13, rot: Math.sin(t * 6.5) * 0.16 }),
  cry: (t) => ({ dy: -0.04 + Math.sin(t * 3) * 0.03, sx: 1 + Math.sin(t * 17) * 0.015, rot: Math.sin(t * 2.2) * 0.07 }),
};

/** Little things that fly off some of them: where, after `k` of their life, and how big. */
const BITS = {
  love: { n: 4, col: rgb(INK.P), at: (i, k) => [(i - 1.5) * 0.34 + Math.sin(k * 7 + i * 2) * 0.1, 0.35 + k * 0.9, 0.07 * (1 - k)] },
  laugh: { n: 6, col: rgb(INK.B), at: (i, k) => { const s = i % 2 ? 1 : -1; return [s * (0.5 + k * 0.5), -0.05 + k * 1.1 - k * k * 1.8, 0.055 * (1 - k * 0.5)]; } },
  cry: { n: 8, col: rgb(INK.B), at: (i, k) => { const s = i % 2 ? 1 : -1; return [s * (0.24 + k * 0.16), -0.42 - k * k * 0.75, 0.06 * (1 - k * 0.6)]; } },
  go: { n: 3, col: rgb(INK.G), at: (i, k) => [-0.62 - k * 0.5, (i - 1) * 0.2, 0.05 * (1 - k)] },
};

/**
 * Draw one with its middle at x, y.
 * @param {import('./batch.js').Batch} out @param {number} t seconds since it came up @param {{face?:number, size?:number, calm?:boolean}} o
 */
export function drawEmote(out, id, x, y, t, { face = 1, size = 1.15, calm = false } = {}) {
  const { w, cells } = GRID[id], m = calm ? {} : MOVE[id](t), flip = id === 'go' || id === 'yes' ? face : 1;
  const grow = (t < 0.22 ? back(t / 0.22) : 1) * (t > LASTS - 0.18 ? ease(clamp((LASTS - t) / 0.18, 0, 1)) : 1);
  if (grow <= 0.02) return;
  const px = (size / w) * grow, rot = (m.rot || 0) * flip, c = Math.cos(rot), s = Math.sin(rot), sx = (m.sx || 1) * flip, sy = m.sy || 1, pivot = (m.pivot || 0) * size * grow;
  const ox = x + (m.dx || 0) * flip * size, oy = y + (m.dy || 0) * size;
  for (const { x: gx, y: gy, ch, col } of cells) {
    const lx = gx * px * sx, ly = gy * px * sy + pivot, dark = ch === 'K';
    out.box(ox + lx * c - ly * s, oy - pivot + lx * s + ly * c, dark ? 1.235 : 1.23, px * 0.51 * Math.abs(sx), px * 0.51 * sy, 0.05, col, { rot, bevel: 0, glow: dark ? 0 : 0.12 });
  }
  const b = BITS[id];
  if (b && !calm) for (let i = 0; i < b.n; i++) {
    const k = (t * 1.3 + i / b.n) % 1, [bx, by, r] = b.at(i, k);
    if (t > k / 1.3 && t < LASTS - 0.25) out.box(x + bx * flip * size, y + by * size, 1.2, r * size, r * size, 0.04, b.col, { bevel: 0, glow: 0.35, rot: k * 3 });
  }
}
