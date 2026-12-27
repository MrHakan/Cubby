/**
 * Cubby: a cub, and a cube. All of the character is in how the box moves, so
 * this keeps its own springs and never feeds anything back to the simulation.
 */
import { KEY } from './themes.js';
import { damp, clamp, mixc, scalec, lerp } from './math.js';

export const COATS = [
  { id: 'blue', name: 'Blue', body: '#2f8fff', small: '#4fb0ff', belly: '#bfe2ff', need: 0 },
  { id: '2021', name: 'The 2021 cube', body: '#c2e3ff', small: '#c2e3ff', belly: '#c2e3ff', plain: true, need: 0 },
  { id: 'honey', name: 'Honey', body: '#ffab1f', small: '#ffd05e', belly: '#fff0c9', need: 5 },
  { id: 'panda', name: 'Panda', body: '#f4f4f8', small: '#ffffff', belly: '#ffffff', ears: '#23222e', need: 10 },
  { id: 'rose', name: 'Rose', body: '#ff5c8a', small: '#ff93b3', belly: '#ffe0ea', need: 15 },
  { id: 'moss', name: 'Moss', body: '#2fae6b', small: '#69d695', belly: '#dbf7e2', need: 20 },
  { id: 'ink', name: 'Ink', body: '#1b1726', small: '#3a3350', belly: '#8f6bff', ears: '#8f6bff', need: 25 },
  { id: 'velvet', name: 'Velvet', body: '#b3264a', small: '#e0567a', belly: '#f0b429', need: 30 },
  { id: 'star', name: 'Starlight', body: '#2a2f7a', small: '#5a63d6', belly: '#ffe9a8', ears: '#ffe9a8', need: 36 },
];

/** For company in the same outfit as you, or as each other: there are no names to go by. */
export const SPARE = [
  { id: 'spare-1', body: '#ff8a3d', small: '#ffb27a', belly: '#ffe9d2' },
  { id: 'spare-2', body: '#35b56e', small: '#74dba0', belly: '#ddf8e6' },
  { id: 'spare-3', body: '#c264ff', small: '#dba0ff', belly: '#f4e3ff' },
];

export class CubbyView {
  constructor() { this.reset(); this.coat = null; }

  reset(s) {
    this.size = s && !s.big ? 0.5 : 1; this.sizeV = 0;
    this.sq = 0; this.sqV = 0;
    this.yaw = 0.3; this.roll = s && s.g < 0 ? Math.PI : 0; this.lean = 0; this.spin = 0;
    this.step = 0; this.walk = 0;
    this.blink = 2; this.ear = 0; this.earV = 0; this.lookY = 0;
    this.idle = 0; this.flash = 0; this.cheer = 0;
    this.awe = 0; this.tug = 0;
  }

  /** @param {{r:number[]}} coat colours in linear light */
  setCoat(c) { this.coat = c; }

  kick(v) { this.sqV += v; }

  /** @param {boolean} [awed] whether a talisman is showing them something they can't look away from */
  update(dt, s, awed = false) {
    this.awe = damp(this.awe, awed ? 1 : 0, awed ? 5 : 11, dt);
    const target = s.big ? 1 : 0.5;
    this.sizeV += (target - this.size) * 900 * dt;
    this.sizeV *= Math.exp(-26 * dt);
    this.size = clamp(this.size + this.sizeV * dt, 0.35, 1.25);

    this.sqV += -this.sq * 420 * dt;
    this.sqV *= Math.exp(-17 * dt);
    this.sq = clamp(this.sq + this.sqV * dt, -0.42, 0.42);

    const moving = Math.abs(s.vx) > 0.6;
    const yaw = s.wall && !s.ground ? s.wall * -0.6 : s.face * (moving ? 0.62 : 0.32);
    this.yaw = damp(this.yaw, this.cheer > 0 ? 0 : awed ? 0.42 : yaw, 13, dt);
    this.roll = damp(this.roll, s.g < 0 ? Math.PI : 0, 13, dt);
    const lean = s.ground ? -s.vx * 0.012 : s.slam ? 0 : clamp(-s.vx * 0.017, -0.28, 0.28);
    this.lean = damp(this.lean, lean, 12, dt);
    this.spin = damp(this.spin, 0, 7.5, dt);

    this.walk = damp(this.walk, s.ground && moving ? 1 : 0, 16, dt);
    this.step += Math.abs(s.vx) * dt * (s.big ? 2.7 : 4.2);

    this.earV += (clamp(-s.vy * s.g * 0.02, -0.5, 0.5) - this.ear) * 260 * dt;
    this.earV *= Math.exp(-11 * dt);
    this.ear += this.earV * dt;
    this.lookY = damp(this.lookY, clamp(s.vy * s.g * 0.006, -0.09, 0.09), 10, dt);

    this.face = s.face;
    this.blink -= dt;
    if (this.blink < -0.11) this.blink = 1.4 + (Math.sin(this.step + this.idle * 3) + 1) * 1.8;
    this.idle += dt;
    this.flash = Math.max(0, this.flash - dt * 5);
    this.cheer = Math.max(0, this.cheer - dt);
  }

  /**
   * @param {import('./batch.js').Batch} out
   * @param {number} x @param {number} y world position of the hitbox centre
   * @param {object} s simulation state
   * @param {number} hh current half height of the hitbox
   * @param {number} back how far behind the front to stand
   */
  draw(out, x, y, s, hh, back = 0) {
    const c = this.coat;
    const S = this.size;
    const sy = 1 + this.sq, sx = 1 - this.sq * 0.55;
    const breathe = s.ground && this.walk < 0.2 ? Math.sin(this.idle * 2.6) * 0.012 : 0;
    const awe = this.awe, roll = this.roll + this.lean + this.spin + awe * Math.sin(this.idle * 1.3) * 0.07 + this.tug * Math.sin(this.idle * 55) * 0.12;
    const hop = Math.abs(Math.sin(this.step)) * 0.05 * this.walk + (this.cheer > 0 ? Math.abs(Math.sin(this.idle * 9)) * 0.3 : 0);
    const oy = y - s.g * hh + s.g * (S * 0.5 * (sy + breathe) + hop * S) + awe * (0.5 + Math.sin(this.idle * 1.9) * 0.09);

    const cr = Math.cos(roll), sr = Math.sin(roll), cyw = Math.cos(this.yaw), syw = Math.sin(this.yaw);
    const opt = { quat: null, glow: 0, gloss: 0.35, bevel: 0 };
    const quat = (extra) => {
      const a = (roll + extra) / 2, b = this.yaw / 2;
      const sz = Math.sin(a), cz = Math.cos(a), yy = Math.sin(b), yc = Math.cos(b);
      return [-sz * yy, cz * yy, sz * yc, cz * yc];
    };
    const q0 = quat(0);
    const part = (lx, ly, lz, hx, hy, hz, col, bevel, extra = 0, gloss = 0.35, glow = 0) => {
      const px = lx * S * sx, py = ly * S * (sy + breathe), pz = lz * S;
      const X = px * cyw + pz * syw, Z = -px * syw + pz * cyw;
      opt.quat = extra ? quat(extra) : q0;
      opt.bevel = Math.min(bevel * S, hx * S * 0.98, hy * S * 0.98, hz * S * 0.98);
      opt.gloss = gloss; opt.glow = glow + 0.06 + this.flash * 0.5;
      out.box(x + X * cr - py * sr, oy + X * sr + py * cr, Z - back, hx * S * sx, hy * S * (sy + breathe), hz * S, col, opt);
    };

    const t = clamp((this.size - 0.5) * 2, 0, 1);
    const body = mixc(c.small, c.body, t);
    const dim = s.big && !s.charge ? 0.8 : 1;
    const skin = scalec(body, dim);
    const dark = scalec(c.ears || body, 0.72);

    if (c.plain) {
      // The original: a pale cube with two eyes, and nothing else.
      part(0, 0, 0, 0.5, 0.5, 0.43, skin, 0.1);
      const o = this.blink < 0 ? 0.15 : 1;
      for (const k of [-1, 1]) part(k * 0.17, 0.08 + this.lookY, 0.425, 0.075, 0.075 * o, 0.02, KEY.eye, 0.02, 0, 0.5);
      return;
    }

    part(0, 0.03, 0, 0.5, 0.47, 0.43, skin, 0.13);
    part(0, -0.23, 0.355, 0.27, 0.16, 0.1, c.belly, 0.08, 0, 0.1);
    // Ears, on their own spring.
    const e = this.ear;
    part(-0.35, 0.53 + e * 0.06, -0.04, 0.155, 0.14, 0.1, c.ears || skin, 0.08, 0.18 + e * 0.7);
    part(0.35, 0.53 + e * 0.06, -0.04, 0.155, 0.14, 0.1, c.ears || skin, 0.08, -0.18 - e * 0.7);
    part(-0.35, 0.535 + e * 0.06, 0.05, 0.085, 0.075, 0.035, c.belly, 0.03, 0.18 + e * 0.7, 0);
    part(0.35, 0.535 + e * 0.06, 0.05, 0.085, 0.075, 0.035, c.belly, 0.03, -0.18 - e * 0.7, 0);
    part(0, -0.2, -0.46, 0.1, 0.1, 0.08, c.belly, 0.06);

    // Face.
    let open = this.blink < 0 ? 0.12 : 1;
    if (s.slam) open = 0.35;
    if (this.cheer > 0) open = 0.22;
    // Nobody blinks at a thing like that.
    if (awe > 0.05) open = lerp(open, 1.25, awe);
    const ly = 0.12 + this.lookY, wide = (s.vy * s.g < -9 && !s.slam ? 1.25 : 1) + awe * 0.55;
    for (const k of [-1, 1]) {
      part(k * 0.175, ly, 0.425, 0.066 * wide, 0.1 * open * wide, 0.03, KEY.eye, 0.03, 0, 0.9);
      if (awe > 0.3) for (const [ex, ey, r] of [[-0.03, 0.06, 0.036], [0.035, -0.05, 0.022]]) part(k * 0.175 + ex, ly + ey, 0.465, r * awe, r * awe, 0.014, KEY.white, 0.005, 0.785 + this.idle * 0.8, 0, 1.4);
      else if (open > 0.5) part(k * 0.175 + 0.022, ly + 0.045, 0.45, 0.024, 0.026, 0.014, KEY.white, 0.01, 0, 0, 0.6);
      part(k * 0.32, ly - 0.13, 0.42, 0.055, 0.03, 0.018, KEY.blush, 0.015, 0, 0);
    }
    if (awe > 0.3) part(0, ly - 0.2, 0.425, 0.055 * awe, 0.075 * awe, 0.02, KEY.eye, 0.03, 0, 0.5);
    else if (s.slam || (!s.ground && s.vy * s.g < -9)) part(0, ly - 0.14, 0.425, 0.045, 0.05, 0.02, KEY.eye, 0.02, 0, 0.5);
    else part(0, ly - 0.115, 0.425, 0.05, 0.016, 0.016, KEY.eye, 0.012, 0, 0.2);

    // Feet and paws.
    const a = Math.sin(this.step) * this.walk, b = Math.cos(this.step) * this.walk;
    const air = s.ground ? 0 : 0.05;
    part(-0.21 + a * 0.13, -0.475 + Math.max(0, b) * 0.1 - air, 0.1, 0.135, 0.075, 0.19, dark, 0.05);
    part(0.21 - a * 0.13, -0.475 + Math.max(0, -b) * 0.1 - air, 0.1, 0.135, 0.075, 0.19, dark, 0.05);
    const lift = awe > 0.05 ? 0.24 * awe : s.ground ? 0 : lerp(0.02, 0.2, clamp(-s.vy * s.g / 14 + 0.3, 0, 1));
    part(-0.52, -0.08 + lift + (this.cheer > 0 ? 0.25 : 0), 0.08 + a * 0.12, 0.07, 0.115, 0.1, dark, 0.05, 0.3 + lift);
    part(0.52, -0.08 + lift + (this.cheer > 0 ? 0.25 : 0), 0.08 - a * 0.12, 0.07, 0.115, 0.1, dark, 0.05, -0.3 - lift);
  }
}

/** Twelve edges of a cube: an empty shell, or somebody's ghost. */
export function frame(out, x, y, z, half, t, col, opt) {
  const c = Math.cos(opt.yaw || 0), s = Math.sin(opt.yaw || 0);
  const put = (lx, ly, lz, hx, hy, hz) => out.box(x + lx * c + lz * s, y + ly, z - lx * s + lz * c, hx, hy, hz, col, opt);
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    put(0, a * half, b * half, half, t, t);
    put(a * half, 0, b * half, t, half, t);
    put(a * half, b * half, 0, t, t, half);
  }
}
