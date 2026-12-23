/**
 * Everyone else who lives here.
 *
 * Every animal is a few boxes hung on the same skeleton, so one drawing does
 * for a sleeping bystander, a friend with something to say, and a boss three
 * times Cubby's height. How each one is coloured says whose side it is on:
 *
 *   friends    grey and asleep until the colour reaches them, then themselves
 *   neutrals   slate blue, always; neither the song nor the Hush concerns them
 *   the Hush   ink, with white eyes. A boss is an animal under ink, and every
 *              hit knocks some of it off.
 */
import { KEY } from './themes.js';
import { rgb, mixc, scalec, clamp } from './math.js';

/** How big a creature is drawn, so that a boss fills its hit box. */
export const BOSS_SCALE = { hare: 2.7, cat: 2.75, tortoise: 2.95, owl: 2.35, cub: 2.8 };

const C = Object.fromEntries(Object.entries({
  cream: '#fff0dc', pink: '#ff9db5', white: '#ffffff', beak: '#ffb02e', dark: '#101528',
  ginger: '#ff9a3d', rust: '#dc6a1f', pale: '#ffe3c2',
  moss: '#8fce6d', leaf: '#6fb552', wood: '#b0703a', honey: '#dca05a',
  plum: '#9883ea', lilac: '#cbbdf2', gold: '#ffd75e', cub: '#8c79d8', night: '#2b2146',
  slate: '#7e93b5', mist: '#dfe7f3', stone: '#63779a', fern: '#8bcfa3', bloom: '#ff8fab',
}).map(([k, v]) => [k, rgb(v)]));

/** Which parts of a boss come clean first. Any order will do if it never changes. */
const chip = (i) => ((i * 7) % 17) / 17;

/**
 * @param {import('./batch.js').Batch} out
 * @param {string} kind hare | cat | tortoise | owl | cub | dot
 * @param {object} p pose: x y z s, yaw, lean, sq, hop, eyes 0..1, wave, step, walk, mouth, flap,
 *   wake 0..1 (grey to colour), ink (true for the Hush's), healed 0..1, primer, flash
 */
export function drawCreature(out, kind, p) {
  const S = p.s, sq = p.sq || 0, sy = 1 + sq, sx = 1 - sq * 0.5;
  const roll = p.lean || 0, yaw = p.yaw || 0;
  const cr = Math.cos(roll), sr = Math.sin(roll), cy = Math.cos(yaw), syw = Math.sin(yaw);
  const oy = p.y + (p.hop || 0), oz = p.z || 0;
  const wake = p.wake ?? 1, healed = p.healed ?? 0, flash = p.flash || 0;
  let n = 0;
  const opt = { quat: null, bevel: 0, gloss: 0.2, glow: 0, ink: 0 };
  const quat = (extra) => {
    const a = (roll + extra) / 2, b = yaw / 2, sz = Math.sin(a), cz = Math.cos(a), yy = Math.sin(b), yc = Math.cos(b);
    return [-sz * yy, cz * yy, sz * yc, cz * yc];
  };
  const part = (lx, ly, lz, hx, hy, hz, col, { rot = 0, glow = 0, face = false } = {}) => {
    const i = n++;
    const px = lx * S * sx, py = ly * S * sy, pz = lz * S;
    const X = px * cy + pz * syw, Z = -px * syw + pz * cy;
    opt.quat = quat(rot);
    opt.bevel = Math.min(0.09 * S, hx * S * 0.7, hy * S * 0.7, hz * S * 0.7);
    opt.ink = p.ink && !face && chip(i) >= healed ? 1 : 0;
    let c = col;
    if (!p.ink && wake < 1) {
      const l = Math.sqrt(col[0] * 0.3 + col[1] * 0.59 + col[2] * 0.11);
      c = mixc(scalec(p.primer, 0.7 + 0.62 * l), col, wake);
    }
    opt.glow = glow + flash;
    out.box(p.x + X * cr - py * sr, oy + X * sr + py * cr, oz + Z, hx * S * sx, hy * S * sy, hz * S, c, opt);
  };

  const inked = p.ink && healed < 1;
  const open = clamp(p.eyes ?? 1, 0.08, 1);
  /** A pair of eyes. The Hush's are white and lit; everyone else's are dark. */
  const eyes = (x, y, z, w, h) => {
    for (const k of [-1, 1]) {
      if (inked) part(k * x, y, z, w * 1.25, h * 1.15 * open, 0.03, C.white, { glow: 1.3, face: true });
      else {
        part(k * x, y, z, w, h * open, 0.025, C.dark, { face: true });
        if (open > 0.5) part(k * x + w * 0.35, y + h * 0.45, z + 0.025, w * 0.36, h * 0.28, 0.012, C.white, { glow: 0.5, face: true });
      }
    }
  };
  const mouth = (y, z, w = 0.05) => {
    const m = p.mouth || 0;
    part(0, y - m * 0.05, z, w + m * 0.09, 0.016 + m * 0.1, 0.02, inked ? C.white : C.dark, { glow: inked ? 0.8 : 0, face: true });
  };
  const a = Math.sin(p.step || 0) * (p.walk || 0), b = Math.cos(p.step || 0) * (p.walk || 0);
  const feet = (col, w = 0.13, x = 0.22, l = 0.18) => {
    part(-x + a * 0.12, 0.05 + Math.max(0, b) * 0.1, 0.1, w, 0.06, l, col);
    part(x - a * 0.12, 0.05 + Math.max(0, -b) * 0.1, 0.1, w, 0.06, l, col);
  };
  const paws = (col, y = 0.42, x = 0.52) => {
    const up = p.wave || 0;
    part(-x, y, 0.08, 0.07, 0.12, 0.1, col, { rot: 0.25 });
    part(x + up * 0.06, y + up * 0.38, 0.08, 0.07, 0.12, 0.1, col, { rot: -0.25 - up * (0.7 + Math.sin((p.t || 0) * 13) * 0.45) });
  };

  switch (kind) {
    case 'hare': {
      const flop = p.flop || 0;
      part(0, 0.5, 0, 0.47, 0.42, 0.4, C.cream);
      part(0, 0.3, 0.33, 0.3, 0.18, 0.1, C.white);
      for (const k of [-1, 1]) {
        part(k * (0.2 + flop * 0.08), 1.2 - flop * 0.1, -0.05, 0.105, 0.36, 0.08, C.cream, { rot: -k * (0.12 + flop * 0.5) });
        part(k * (0.2 + flop * 0.08), 1.2 - flop * 0.1, 0.035, 0.055, 0.27, 0.02, C.pink, { rot: -k * (0.12 + flop * 0.5) });
      }
      part(0, 0.36, -0.46, 0.13, 0.13, 0.1, C.white);
      eyes(0.19, 0.6, 0.4, 0.06, 0.1);
      part(0, 0.49, 0.41, 0.045, 0.03, 0.03, C.pink);
      mouth(0.41, 0.4);
      part(0, 0.35, 0.41, 0.05, 0.045, 0.02, C.white);
      feet(C.white, 0.15, 0.24, 0.26); paws(C.cream);
      break;
    }
    case 'cat': {
      part(0, 0.48, 0, 0.5, 0.4, 0.42, C.ginger);
      part(0, 0.28, 0.35, 0.3, 0.17, 0.1, C.pale);
      for (const k of [-1, 1]) {
        part(k * 0.33, 0.96, 0, 0.15, 0.1, 0.09, C.ginger);
        part(k * 0.36, 1.1, 0, 0.08, 0.08, 0.07, C.rust);
        part(k * 0.42, 0.42, 0.42, 0.17, 0.012, 0.012, C.white, { rot: k * 0.12, face: true });
        part(k * 0.42, 0.36, 0.42, 0.17, 0.012, 0.012, C.white, { rot: -k * 0.08, face: true });
      }
      for (const k of [-0.16, 0, 0.16]) part(k, 0.86, 0.12, 0.045, 0.05, 0.32, C.rust);
      const w = Math.sin((p.t || 0) * 2.3) * 0.12;
      part(0.1, 0.24, -0.52, 0.08, 0.08, 0.16, C.ginger);
      part(0.18 + w * 0.4, 0.42, -0.66, 0.08, 0.2, 0.08, C.ginger, { rot: -0.2 - w });
      part(0.26 + w, 0.76, -0.66, 0.075, 0.18, 0.075, C.rust, { rot: -0.1 - w * 2 });
      eyes(0.2, 0.55, 0.42, 0.06, 0.09);
      part(0, 0.45, 0.43, 0.04, 0.028, 0.03, C.pink);
      mouth(0.38, 0.42);
      feet(C.pale); paws(C.ginger);
      break;
    }
    case 'tortoise': {
      const tuck = p.tuck || 0;          // all the way into the shell
      part(0, 0.3, -0.08, 0.62, 0.16, 0.5, C.wood);
      part(0, 0.52, -0.1, 0.52, 0.15, 0.42, C.honey);
      part(0, 0.69, -0.1, 0.34, 0.09, 0.28, C.wood);
      for (const [x, z] of [[-0.4, 0.2], [0.4, 0.2], [-0.4, -0.36], [0.4, -0.36]]) part(x, 0.47, z, 0.13, 0.12, 0.13, C.wood);
      part(0, 0.16, 0, 0.5, 0.06, 0.42, C.pale);
      if (tuck < 0.9) {
        const h = 1 - tuck;
        part(0, 0.36 + h * 0.06, 0.44 + h * 0.2, 0.24, 0.21, 0.2, C.moss);
        eyes(0.12, 0.48, 0.64 + h * 0.01, 0.045, 0.07);
        if (!inked) for (const k of [-1, 1]) part(k * 0.13, 0.57, 0.63, 0.07, 0.018, 0.02, C.leaf, { rot: -k * 0.2, face: true });
        mouth(0.34, 0.64, 0.07);
        for (const [x, z, f] of [[-0.44, 0.26, a], [0.44, 0.26, -a], [-0.44, -0.4, -a], [0.44, -0.4, a]]) part(x, 0.1 + Math.max(0, f) * 0.05, z + f * 0.1, 0.12, 0.11, 0.13, C.moss);
        part(0, 0.18, -0.62, 0.06, 0.05, 0.08, C.moss);
      }
      break;
    }
    case 'owl': {
      const f = p.flap || 0;
      part(0, 0.56, 0, 0.45, 0.5, 0.38, C.plum);
      part(0, 0.4, 0.31, 0.3, 0.28, 0.1, C.lilac);
      for (const [x, y] of [[-0.12, 0.46], [0.12, 0.46], [0, 0.34]]) part(x, y, 0.42, 0.05, 0.03, 0.015, C.plum);
      for (const k of [-1, 1]) {
        part(k * 0.32, 1.12, 0, 0.09, 0.1, 0.08, C.plum, { rot: -k * 0.5 });
        part(k * (0.52 + f * 0.22), 0.56 + f * 0.24, -0.03, 0.09 + f * 0.24, 0.3 - f * 0.16, 0.22, C.plum, { rot: k * (0.12 + f * 0.6) });
        if (inked) continue;
        part(k * 0.19, 0.76, 0.38, 0.17, 0.17, 0.03, C.gold, { face: true });
      }
      eyes(0.19, 0.76, 0.42, inked ? 0.1 : 0.085, 0.11);
      part(0, 0.64, 0.42, 0.05, 0.07, 0.06, C.beak);
      if (p.mouth) mouth(0.54, 0.42);
      part(-0.17, 0.04, 0.12, 0.09, 0.04, 0.14, C.beak); part(0.17, 0.04, 0.12, 0.09, 0.04, 0.14, C.beak);
      break;
    }
    case 'cub': {
      part(0, 0.5, 0, 0.49, 0.45, 0.42, C.cub);
      part(0, 0.27, 0.35, 0.27, 0.16, 0.1, C.lilac);
      for (const k of [-1, 1]) {
        part(k * 0.35, 0.99, -0.03, 0.155, 0.14, 0.1, C.cub, { rot: -k * 0.18 });
        part(k * 0.35, 0.99, 0.06, 0.08, 0.07, 0.03, C.lilac, { rot: -k * 0.18 });
        if (!inked) part(k * 0.32, 0.46, 0.42, 0.055, 0.03, 0.018, C.pink, { face: true });
      }
      eyes(0.18, 0.6, 0.42, 0.066, 0.1);
      mouth(0.45, 0.42);
      feet(C.night, 0.135, 0.21, 0.19); paws(C.cub, 0.4, 0.52);
      break;
    }
    case 'dot': default: {
      // One of theirs, once. It kept the ink and got rid of the rest.
      const was = p.ink; p.ink = true;
      part(0, 0.4, 0, 0.4, 0.36, 0.36, C.night);
      part(-0.2, 0.84, -0.05, 0.06, 0.12, 0.06, C.night, { rot: 0.3 });
      p.ink = was;
      for (const k of [-1, 1]) {
        part(k * 0.15, 0.46, 0.36, 0.095, 0.11 * open, 0.03, C.white, { glow: 0.9 * wake, face: true });
        if (open > 0.4) part(k * 0.15 + 0.03, 0.44, 0.39, 0.04, 0.055, 0.015, C.night, { face: true });
      }
      part(0.2, 0.84, 0.02, 0.022, 0.1, 0.022, C.leaf);
      for (let i = 0; i < 5; i++) { const q = i * 1.2566; part(0.2 + Math.cos(q) * 0.1, 0.99 + Math.sin(q) * 0.1, 0.03, 0.055, 0.055, 0.04, C.bloom, { rot: q }); }
      part(0.2, 0.99, 0.07, 0.045, 0.045, 0.035, C.gold);
      break;
    }
  }
}

/**
 * The neutral ones, drawn round the box that Cubby stands on.
 * @param {object} m the mover, @param {number} d which way it is facing
 */
export function drawGiant(out, m, x, y, d, t, walk) {
  const w = m.hw, h = m.hh, top = y + h;
  const box = (lx, ly, z, hx, hy, hz, col, opt) => out.box(x + lx * d, ly, z, hx, hy, hz, col, opt);
  if (m.creature === 'whale') {
    const sway = Math.sin(t * 1.3) * 0.12;
    box(0, top - h * 0.9 - 0.25, -0.35, w, h * 0.9 + 0.25, 0.98, C.slate, { bevel: 0.32, gloss: 0.4 });
    box(0.25, top - h * 1.75 - 0.35, -0.33, w * 0.84, 0.5, 0.9, C.mist, { bevel: 0.26 });
    for (let k = -3; k <= 3; k++) box(w * 0.32 + k * 0.3, top - h * 1.75 - 0.5, 0.57, 0.045, 0.24, 0.02, C.slate);
    box(w - 0.1, top - h * 1.05, -0.33, 0.3, h * 0.72, 0.86, C.slate, { bevel: 0.24, gloss: 0.4 });
    box(w - 0.5, top - h * 0.95, 0.65, 0.13, 0.18, 0.03, C.dark, { bevel: 0.04 });
    box(w - 0.45, top - h * 0.95 + 0.07, 0.68, 0.045, 0.055, 0.02, C.white, { glow: 0.5 });
    box(w - 0.28, top - h * 1.32, 0.64, 0.1, 0.05, 0.02, C.pink, { bevel: 0.02 });
    box(w - 0.5, top - h * 1.5, 0.64, 0.42, 0.028, 0.02, C.stone);
    box(w * 0.2, top - h * 1.7 + sway, 0.85, 0.5, 0.09, 0.34, C.stone, { rot: -0.35 * d + sway, bevel: 0.08 });
    box(-w - 0.35, top - h * 0.7 + sway * 0.5, -0.35, 0.5, 0.26, 0.4, C.slate, { rot: -0.2 * d, bevel: 0.14 });
    box(-w - 1.0, top - h * 0.35 + sway * 1.6, -0.35, 0.34, 0.11, 0.95, C.stone, { rot: -0.45 * d + sway, bevel: 0.08 });
    for (const [k, z, c] of [[-0.6, -0.9, C.fern], [-0.35, -1.0, C.fern], [0.2, -0.95, C.bloom], [0.5, -1.05, C.fern]]) box(w * k, top + 0.1, z, 0.09, 0.12, 0.09, c, { sway: 1 });
    return;
  }
  // Plodder: as wide as it needs to be, and in no hurry.
  const nod = Math.sin(walk * 2.2) * 0.06, mid = top - h * 0.95;
  box(0, top - 0.13, -0.35, w, 0.14, 0.95, C.fern, { bevel: 0.07 });
  for (const [k, l] of [[-0.75, 0.2], [-0.3, 0.32], [0.15, 0.18], [0.6, 0.28]]) box(w * k, top - 0.2 - l * 0.5, 0.56, 0.2, l, 0.06, C.fern, { bevel: 0.05 });
  box(0, mid, -0.35, w - 0.04, h * 0.86, 0.86, C.slate, { bevel: 0.3 });
  box(0, top - h * 1.5, -0.35, w * 0.74, h * 0.34, 0.8, C.mist, { bevel: 0.2 });
  for (let k = 0; k < 4; k++) {
    const f = Math.sin(walk * 2.2 + k * 1.57), lx = (k % 2 ? 1 : -1) * (w - 0.42), z = k < 2 ? 0.25 : -0.95;
    const lift = Math.max(0, Math.cos(walk * 2.2 + k * 1.57)) * 0.14;
    box(lx + f * 0.16, y - h + lift, z, 0.28, 0.42, 0.26, C.slate, { bevel: 0.1 });
    box(lx + f * 0.16 + 0.04, y - h - 0.36 + lift, z + 0.03, 0.31, 0.08, 0.29, C.stone, { bevel: 0.05 });
  }
  box(w + 0.2, mid + 0.18 + nod, 0.02, 0.52, 0.5, 0.5, C.slate, { bevel: 0.2 });
  box(w + 0.6, mid + 0.02 + nod, 0.02, 0.26, 0.28, 0.42, C.mist, { bevel: 0.13 });
  box(w + 0.78, mid + 0.14 + nod, 0.3, 0.05, 0.04, 0.05, C.stone, { bevel: 0.02 });
  box(w + 0.3, mid + 0.36 + nod, 0.52, 0.075, 0.11, 0.03, C.dark, { bevel: 0.03 });
  box(w + 0.33, mid + 0.41 + nod, 0.55, 0.028, 0.032, 0.015, C.white, { glow: 0.5 });
  box(w + 0.42, mid + 0.18 + nod, 0.53, 0.07, 0.035, 0.02, C.pink, { bevel: 0.015 });
  for (const z of [-0.3, 0.34]) box(w + 0.05, mid + 0.76 + nod, z, 0.09, 0.2, 0.09, C.mist, { rot: -0.45 * d, bevel: 0.05 });
  box(-w - 0.12, mid + 0.1, -0.35, 0.22, 0.07, 0.07, C.stone, { rot: 0.6 * d });
  for (const [k, z, c] of [[-0.7, -0.95, C.bloom], [-0.4, -1.05, C.fern], [0.45, -1.0, C.fern], [0.65, -0.9, C.bloom]]) box(w * k, top + 0.1, z, 0.07, 0.13, 0.07, c, { sway: 1 });
}

/** The Hush's other foot soldier. `wind` runs 0 to 1 as it gets ready to spit. */
export function drawSpitter(out, x, y, d, t, wind) {
  const puff = wind > 0.7 ? (wind - 0.7) / 0.3 : 0, w = 0.34 + puff * 0.09, h = 0.36 - puff * 0.05;
  out.box(x, y + h - 0.35, 0, w, h, 0.33, KEY.ink, { ink: 1, bevel: 0.12 });
  out.box(x + d * 0.2, y + h * 2 - 0.3, 0.02, 0.17 + puff * 0.05, 0.13, 0.17, KEY.ink, { ink: 1, rot: -d * 0.5, bevel: 0.05 });
  out.box(x + d * 0.27, y + h * 2 - 0.18, 0.02, 0.1 + puff * 0.04, 0.03, 0.1, rgb('#8f6bff'), { rot: -d * 0.5, glow: 0.5 + puff * 2 });
  for (const e of [-0.12, 0.12]) {
    out.box(x + e + d * 0.07, y + 0.02, 0.33, 0.075, 0.08 * (1 - puff * 0.5), 0.03, C.white, { glow: 0.9, bevel: 0.02 });
    out.box(x + e + d * 0.1, y + 0.02, 0.36, 0.03, 0.04, 0.02, KEY.ink, {});
  }
}
