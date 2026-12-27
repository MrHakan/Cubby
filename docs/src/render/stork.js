/**
 * The stork: long legs, a long neck, and a beak that goes in deeper than it
 * comes out. Drawn standing at the origin and facing right, then turned about
 * its feet for as far as it has fallen.
 */
import { FALL, STRIDE, headOf, warning } from '../sim/stork.js';
import { KEY } from './themes.js';
import { clamp, damp, lerp, rgb, smooth } from './math.js';

const C = Object.fromEntries(Object.entries({ white: '#fff6ea', cream: '#ffe6cf', wing: '#2b2f45', leg: '#ff5f4a', beak: '#ff7a3d', tip: '#ffb02e', dark: '#101528', danger: '#ff4d6d' }).map(([k, v]) => [k, rgb(v)]));
/** Which parts come clean first. */
const chip = (i) => ((i * 7) % 19) / 19;
const LYING = 1.47;                     // radians it has turned when it lies

export const storkAtRest = () => ({ turn: 0, vt: 0, head: [1.7, 6.5], feet: [[-0.45, 0], [0.45, 0]], bow: 0, wings: 0, eyes: 1, healed: 0, flash: 0, wound: 0, gulp: 0 });

/**
 * @param {import('./batch.js').Batch} B @param {object} g how it was drawn last: see storkAtRest
 * @param {object} o b the boss, floor, dt, t, beat, free, healed 0..1, ropes two colours for what is wound round it
 */
export function drawStork(B, g, { b, floor, dt, t, beat, free, healed, spike, ropes }) {
  const f = b.face, down = b.mode === 'down', felled = down && b.reel <= 0, up = b.reel > 0 ? smooth((1.25 - b.reel - 0.45) / 0.8) : 0;
  const warn = warning(b), peck = b.mode === 'peck', to = Math.abs(b.from - b.x), shake = Math.sin(t * 38);
  g.healed = damp(g.healed, healed, 5, dt);
  g.flash = Math.max(0, g.flash - dt * 3);

  // --- how far over it is. It gathers speed as it goes, and bounces once.
  let turn = 0;
  if (down) {
    const k = clamp(b.t / FALL, 0, 1);
    turn = LYING * (b.stage === 0 && b.reel <= 0 ? k * k * k : 1) - (b.stage === 1 && b.t < FALL + 0.3 ? Math.sin(((b.t - FALL) / 0.3) * Math.PI) * 0.09 : 0);
    if (b.reel > 0) turn *= 1 - up;
  }
  g.turn = down ? turn : damp(g.turn, 0, 9, dt);
  // Before it goes, it sways.
  const sway = peck && b.stage === 2 ? b.to * 0.16 + Math.sin(t * 9) * 0.03 * b.to : 0, A = -(g.turn + sway), cA = Math.cos(A), sA = Math.sin(A), lift = 0.42 * smooth(g.turn / LYING);

  // --- where its head wants to be, before all that turning
  let head = [1.7 + Math.sin(t * 1.3) * 0.08, 6.5 + Math.sin(t * 1.7) * 0.08], aim = -0.12, quick = 9, bow = 0, wings = 0, eyes = 1, gape = 0, flat = 0;
  if (free && g.freed < 7.5) { head = [2.7, 3.5 + Math.sin(t * 2.2) * 0.12]; aim = -0.15; bow = 0.3; wings = 0.15; gape = g.freed > 0.9 ? Math.abs(Math.sin(t * 11)) * 0.7 : 0; quick = 6; }     // it bows, and says so
  else if (free) { head = [1.6, 6.6 + Math.abs(Math.sin(beat * Math.PI)) * 0.2]; wings = 0.35 + Math.abs(Math.sin(beat * Math.PI)) * 0.5; aim = 0.25 + Math.sin(t * 7) * 0.1; gape = Math.abs(Math.sin(t * 12)) * 0.6; }
  else if (b.mode === 'sleep') { head = [0.75, 5.5]; aim = -1.2; eyes = 0.1; }
  else if (b.mode === 'roar') { head = [1.5, 7]; aim = 0.5; gape = 1; wings = 1; }
  else if (down) { head = b.reel > 0 && up > 0.5 ? [1.5, 6.3] : [0.15, 6.6]; aim = b.reel > 0 ? 0.3 : 1.5; flat = b.reel > 0 ? 1 - up : 1; eyes = b.reel > 0 ? 0.15 : 0.35; wings = felled ? 0.25 + Math.abs(Math.sin(t * 6)) * 0.25 : 0.8; gape = 0.5; quick = 14; }
  else if (peck && b.stage === 0) { const k = smooth(b.t / warn); head = [1.5 - k * 1.3, 6.5 + k * 0.7]; aim = -0.2 - k * 0.5; wings = k * 0.3; quick = 12; }
  else if (peck) { head = [to - 0.75 + (b.stage === 2 ? shake * 0.03 * (Math.sin(t * 5) > 0 ? 1 : 0) : 0), 1.75]; aim = -1.02; bow = 0.42; quick = 42; wings = b.stage === 2 ? 0.2 + Math.abs(Math.sin(t * 8)) * 0.45 : 0; eyes = b.stage === 2 ? 0.8 : 1; }
  else if (b.mode === 'spit') { head = [2.1, 6.3]; aim = 0.1; gape = 1; }
  for (const i of [0, 1]) g.head[i] = damp(g.head[i], head[i], quick, dt);
  g.aim = damp(g.aim ?? aim, aim, quick, dt); g.bow = damp(g.bow, bow, quick * 0.6, dt); g.flat = damp(g.flat || 0, flat, 8, dt); g.wings = damp(g.wings, wings, 12, dt); g.eyes = damp(g.eyes, eyes, 16, dt); g.gape = damp(g.gape || 0, gape, 14, dt);

  // --- its feet: one stands where it came down, the other is on its way
  const want = [[-0.45, 0], [0.45, 0]];
  if (b.mode === 'stalk' && b.stage === 1) {
    const k = Math.abs(b.x - b.from) / STRIDE, n = Math.floor(k), u = k - n, stands = n % 2;
    want[stands] = [0.8 - STRIDE * u, 0]; want[1 - stands] = [-0.7 + STRIDE * u, Math.sin(u * Math.PI) * 1.15];
  }
  g.feet.forEach((p, i) => { p[0] = damp(p[0], want[i][0], 26, dt); p[1] = damp(p[1], want[i][1], 26, dt); });

  // ---------------------------------------------------------------- drawing
  let n = 0;
  /** A block at a place in its own upright world, turned with the rest of it. */
  const part = (x, y, z, hx, hy, hz, col, { rot = 0, glow = 0, clean = false, bevel = null } = {}) => {
    const inked = !free && !clean && chip(n++) >= g.healed, X = x * cA - y * sA, Y = x * sA + y * cA;
    B.box(b.x + X * f, floor + Math.max(0.03, Y + lift), -0.35 + z, hx, hy, hz, inked ? KEY.ink : col, { rot: (rot + A) * f, ink: inked ? 1 : 0, glow: glow + g.flash, gloss: 0.25, bevel: bevel ?? Math.min(0.12, hx * 0.6, hy * 0.6) });
    return inked;
  };
  const limb = (x0, y0, x1, y1, z, thick, col, o) => part((x0 + x1) / 2, (y0 + y1) / 2, z, Math.hypot(x1 - x0, y1 - y0) / 2 + thick * 0.6, thick, thick, col, { ...o, rot: Math.atan2(y1 - y0, x1 - x0) });

  // Felled, it goes on in a line with its legs, and lies on its belly.
  const tilt = -g.bow * 0.75 + g.flat * 1.25, ct = Math.cos(tilt), st = Math.sin(tilt), hipY = 3.55 - g.bow * 0.35;
  /** Something on its body, which bows about the hips. */
  const on = (x, y) => [x * ct - y * st, hipY + x * st + y * ct];
  // Legs, bending the way a stork's do.
  g.feet.forEach(([fx, fy], i) => {
    const z = i ? 0.28 : -0.28, hx = i ? 0.22 : -0.22, mx = (hx + fx) / 2 - 0.3 - fy * 0.25, my = (hipY + fy) / 2 + 0.1 + fy * 0.2;
    limb(hx, hipY + 0.2, mx, my, z, 0.12, C.leg); limb(mx, my, fx, fy + 0.12, z, 0.1, C.leg);
    part(mx, my, z, 0.16, 0.16, 0.15, C.leg);
    part(fx + 0.18, fy + 0.07, z, 0.36, 0.07, 0.2, C.leg);
  });
  // Body, tail and breast.
  const box = (x, y, z, hx, hy, hz, col, rot = 0) => { const [X, Y] = on(x, y); part(X, Y, z, hx, hy, hz, col, { rot: rot + tilt }); };
  box(-0.1, 0.75, 0, 1.15, 0.68, 0.62, C.white, 0.08); box(0.75, 0.95, 0, 0.55, 0.6, 0.5, C.white, 0.35);
  box(-1.35, 0.85, 0, 0.42, 0.2, 0.4, C.wing, -0.25); box(-0.2, 0.2, 0, 0.75, 0.2, 0.45, C.cream);
  // Wings, folded or beating.
  for (const k of [-1, 1]) {
    const w = g.wings * (1 - g.flat * 0.55), beatUp = Math.sin(t * 13 + k * 0.4) * w;
    box(-0.2 - w * 0.2, 0.95 + w * 0.55 + beatUp * 0.45, k * (0.68 + w * 0.5), 0.95, 0.42 - w * 0.18, 0.14 + w * 0.35, C.white, 0.12 + w * 0.25);
    box(-1.05 - w * 0.35, 0.8 + w * 0.95 + beatUp * 0.8, k * (0.72 + w * 0.95), 0.62, 0.24, 0.12 + w * 0.35, C.wing, 0.05 + w * 0.4);
  }
  // Neck: a curve from the breast to the head.
  const [nx, ny] = on(1.05, 1.35), [hx, hy] = g.head, cx = lerp(nx, hx, 0.35) + 0.5 - g.bow * 0.7, cy = Math.max(ny, hy) * 0.55 + Math.min(ny, hy) * 0.45 + 0.45;
  for (let i = 0; i < 7; i++) { const u = i / 7 + 0.05, q = 1 - u, x = q * q * nx + 2 * q * u * cx + u * u * hx, y = q * q * ny + 2 * q * u * cy + u * u * hy, r = lerp(0.36, 0.2, u); part(x, y, 0, r, r, r, i > 5 ? C.cream : C.white, { rot: u }); }
  // Head and beak.
  const ca = Math.cos(g.aim), sa = Math.sin(g.aim), at = (x, y) => [hx + x * ca - y * sa, hy + x * sa + y * ca];
  const h = (x, y, z, w, v, d, col, o = {}) => { const [X, Y] = at(x, y); return part(X, Y, z, w, v, d, col, { ...o, rot: g.aim + (o.rot || 0) }); };
  const inky = h(0, 0, 0, 0.42, 0.36, 0.36, C.white);
  h(1.0, -0.02 + g.gape * 0.14, 0, 0.78, 0.1, 0.13, C.beak, { rot: g.gape * 0.16 }); h(0.92, -0.17 - g.gape * 0.12, 0, 0.68, 0.075, 0.11, C.beak, { rot: -g.gape * 0.2 });
  h(1.72, -0.02 + g.gape * 0.26, 0, 0.14, 0.07, 0.09, C.tip, { rot: g.gape * 0.16 });
  h(-0.36, 0.22, 0, 0.24, 0.07, 0.1, C.wing, { rot: -0.4 });
  for (const z of [0.38, -0.38]) { h(0.12, 0.08, z, inky ? 0.12 : 0.08, (inky ? 0.13 : 0.11) * g.eyes, 0.02, inky ? KEY.white : C.dark, { clean: true, glow: inky ? 0.9 : 0 }); if (inky && g.eyes > 0.4) h(0.17, 0.05, z + Math.sign(z) * 0.02, 0.045, 0.07 * g.eyes, 0.01, KEY.ink, { clean: true }); }

  // --- the rope about its legs, one turn after another
  const wound = b.reel > 0 ? 0 : down ? 1 : peck && b.stage === 2 ? b.to : 0;
  g.wound = damp(g.wound, wound, wound > g.wound ? 14 : 7, dt);
  for (let k = 0; k < Math.floor(g.wound * 40 - 0.5); k++) {
    const a = (k / 10) * 6.283, y = 1.05 + (k / 40) * 1.25, tight = 0.72 - g.wound * 0.16;
    part(Math.cos(a) * tight, y, Math.sin(a) * 0.5 + 0.02, 0.2, 0.075, 0.075, k % 2 ? ropes[0] : ropes[1], { rot: 0.1, clean: true, glow: 0.18 });
  }

  // --- what whoever looks at it should know
  if (peck && b.stage === 0) {
    // There, in a moment.
    const k = clamp(b.t / warn, 0, 1), w = lerp(1.1, 0.5, smooth(k)), hot = 0.6 + Math.abs(Math.sin(t * 16)) * 0.8;
    B.box(b.from, floor + 0.04, 0, w, 0.03, 0.5, C.danger, { glow: hot, bevel: 0.01 });
    for (const s of [-1, 1]) B.box(b.from + s * (w + 0.12), floor + 0.22, 0, 0.05, 0.2, 0.4, C.danger, { glow: hot, bevel: 0.01 });
  }
  if (peck && b.stage === 2) for (const s of [-1, 1]) {
    // Pull, this way and that way.
    const go = (t * 1.5) % 1;
    for (const j of [0, 1]) spike.box(b.x + s * (1.7 + j * 0.62 + go * 0.5), floor + 1.25, 0.75, 0.26, 0.2, 0.12, KEY.note, { rot: -s * Math.PI / 2, glow: 1.1 * (1 - go * 0.6), bevel: 0 });
  }
  return { head: headOf(b), felled: felled && b.stage === 1 };
}
