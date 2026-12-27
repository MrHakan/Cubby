/**
 * The cast of one level: the friend waiting on the road in, the neighbours
 * asleep in the scenery, whatever large animals are passing through, and the
 * boss. Only the last two exist in the simulation. The others are company.
 */
import { guarded } from '../sim/boss.js';
import { T } from '../sim/level.js';
import { FRIENDS, FREED } from '../levels/friends.js';
import { drawCreature, drawGiant, drawSpitter, BOSS_SCALE } from './creatures.js';
import { drawStork, storkAtRest } from './stork.js';
import { KEY } from './themes.js';
import { rgb, rng, clamp, damp, lerp, smooth, scalec } from './math.js';

const CREW = FRIENDS.map((f) => f.kind);

export class Cast {
  constructor(place) {
    this.place = place;
    this.stage = place.stage;
    const { level } = place, r = rng(level.w * 31 + level.h * 7 + level.world);
    this.primer = place.theme.primer;

    // --- the friend on the road
    this.friend = null;
    const who = FRIENDS[level.world], line = who?.lines[level.data.nth];
    if (level.entry.len && line) {
      const home = level.entry.len - 2.6;
      this.friend = { ...body(home, level.entry.y, -1.15, 0.92), kind: who.kind, voice: who.voice, home, said: false, wave: 0, bye: false };
      this.friend.label = this.say(who.name, line, () => this.friend.said && !this._aside && Math.abs(this.px - this.friend.x) < 9, this.friend, 1.75);
    }

    // --- neighbours. Each needs a few level cells to itself and nothing sharp near by.
    this.folk = [];
    if (!level.boss) {
      const at = (x, y) => (x < 0 || x >= level.w || y < 0 || y >= level.h ? 0 : level.tiles[y * level.w + x]);
      const taken = [...level.walkers, ...level.bells, ...level.notes, ...level.graces, ...level.signs];
      let last = level.entry.len ? level.entry.len + 6 : 1;
      for (let x = last; x < level.w - 4; x++) {
        if (x < last) continue;
        for (let y = level.h - 1; y > 0; y--) {
          if (at(x, y - 1) !== T.SOLID || at(x, y)) continue;
          let ok = true;
          for (let i = -1; i <= 2 && ok; i++) {
            ok = at(x + i, y - 1) === T.SOLID;
            for (let j = 0; j < 3 && ok; j++) ok = at(x + i, y + j) === 0;
          }
          if (!ok || taken.some((k) => Math.abs(k.x - x) < 3.5 && Math.abs(k.y - y) < 3)) continue;
          if (level.movers.some((m) => x > Math.min(m.x, m.x + m.dx) - m.hw - 3 && x < Math.max(m.x, m.x + m.dx) + m.hw + 3 && Math.abs(m.y - y) < 5)) continue;
          if (r() < 0.45) continue;
          const pair = r() < 0.35 ? 2 : 1;
          for (let k = 0; k < pair; k++) {
            this.folk.push({ ...body(x + 0.4 + k * 0.85, y, -1.45 - k * 0.25, k ? 0.42 : 0.5 + r() * 0.16), kind: level.world === 5 ? CREW[Math.floor(r() * CREW.length)] : CREW[Math.min(level.world, 3)], beat: r(), turn: (r() - 0.5) * 0.9 });
          }
          last = x + 13 + Math.floor(r() * 8);
          break;
        }
        if (this.folk.length > 9) break;
      }
    }

    // --- and at the very end, everybody
    this.party = [];
    if (level.data.last) {
      CREW.forEach((kind, i) => this.party.push({ ...body(level.w + 5.2 + i * 2 + (i > 1 ? 1.2 : 0), level.exit.y, i % 2 ? -1.5 : -0.95, 0.95), kind, beat: i * 0.2, turn: 0 }));
    } else if (level.world === 5 && level.data.nth === 0) {
      // They have been waiting along the road since you went in to face him.
      CREW.slice(0, 5).forEach((kind, i) => this.party.push({ ...body(6 + i * 2.6, level.entry.y, i % 2 ? -1.55 : -1.0, 0.92), kind, beat: i * 0.2, turn: 0, up: true }));
    }

    this.boss = level.boss ? { healed: 0, sq: 0, sqV: 0, yaw: -0.5, lean: 0, eyes: 0, mouth: 0, flash: 0, step: 0, flap: 0, tuck: 0, vy: 0, was: 0, freed: 0 } : null;
    if (this.boss) {
      const kind = level.boss.kind;
      if (level.boss.legs) Object.assign(this.boss, storkAtRest());
      this.boss.label = this.say('', FREED[kind], () => this.boss.freed > 0.9 && this.boss.freed < 7, this.boss, level.boss.legs ? 5.7 : level.boss.h + 1.5);
    }
    this.giants = place.world.movers.map(() => ({ d: 1, walk: 0 }));
  }

  /** A speech bubble that follows whoever is speaking. */
  say(name, text, when, who, up) {
    const el = document.createElement('div');
    el.className = 'say';
    this.stage.host.append(el);
    const label = { x: 0, y: 0, el, show: 0, fixed: true, when, who, up, name, line: text };
    this.stage.speak(label);
    this.place.labels.push(label);
    return label;
  }

  /** A portal needs room, and is a better thing to look at than a speech bubble. */
  get _aside() { return this.place === this.stage.cur && [...this.stage.gates.values()].some((g) => Math.abs(g.x - this.friend.home) < 8); }

  /** The same people, in the same mood, in a level that has been rearranged around them. */
  adopt(other) {
    if (this.friend && other.friend) for (const k of ['said', 'bye', 'x', 'wake', 'wave', 'walk', 'home']) this.friend[k] = other.friend[k];
    if (this.boss && other.boss) { const { label, ...was } = other.boss; Object.assign(this.boss, was); void label; }
  }

  reset() {
    if (this.boss) Object.assign(this.boss, { healed: 0, freed: 0, flash: 0, tuck: 0 });
  }

  /** @param {number} px @param {number} py Cubby, in this level's coordinates */
  draw(B, dt, seen, px, py, alpha) {
    this.px = px; this.py = py;
    const { place, stage } = this, t = stage.time, world = place.world;
    const beat = stage.beat;
    if (this.friend && seen(this.friend.x)) this._friend(B, dt, t, beat);
    for (const f of this.folk) if (seen(f.x)) this._neighbour(B, f, dt, t, beat, this._reached(f));
    for (const f of this.party) if (seen(f.x)) this._neighbour(B, f, dt, t, beat, f.up || world.open);
    this._giants(B, dt, t, seen, alpha);
    this._hushlings(B, t, seen);
    if (this.boss && seen(world.s.boss.x)) this._boss(B, dt, t, beat);
    this._shots(B, t, seen);
  }

  /** Has the paint got as far as this neighbour? */
  _reached(f) {
    const { place } = this, o = place.paintOf(2);
    return place.paintOn[2] && Math.hypot(f.x - o[0], f.y - o[1]) < o[2];
  }

  _friend(B, dt, t, beat) {
    const f = this.friend, d = this.px - f.x, near = Math.abs(d) < 6.5 && Math.abs(this.py - f.y) < 6;
    if (near && !f.said) {
      f.said = true; f.vy = 5.5; f.wave = 1.6;
      this.stage.onTalk?.(f.voice, 7, this.place.level.world);
      this.stage.burstAt(this.place, f.x, f.y + 0.8, 14);
    }
    f.wake = damp(f.wake, f.said ? 1 : 0, 5, dt);
    if (f.said && !f.bye && d > 8) { f.bye = true; f.wave = 1.8; f.vy = 4; }
    // Comes along for a few steps, and then thinks better of it.
    const to = this._aside ? f.home - 2.2 : f.said && !f.bye ? clamp(this.px - Math.sign(d) * 1.5, f.home - 2.5, f.home + 2.6) : f.x;
    const v = Math.abs(to - f.x) > 0.25 ? Math.sign(to - f.x) * 3.6 : 0;
    f.x += v * dt;
    f.walk = damp(f.walk, v ? 1 : 0, 12, dt);
    f.step += Math.abs(v) * dt * 3;
    f.wave = Math.max(0, f.wave - dt);
    if (f.wake > 0.5) f.face = d < 0 ? -1 : 1;
    pose(f, dt, t);
    drawCreature(B, f.kind, {
      ...f, z: f.z, yaw: f.yaw, hop: f.hop + (f.wake > 0.8 && !v ? bounce(beat, 0) * 0.07 : 0), sq: f.sq,
      eyes: f.wake < 0.5 ? 0.1 : blink(t, f.home), wave: smooth(Math.min(1, f.wave * 3)), mouth: f.said && f.wave > 0.2 ? Math.abs(Math.sin(t * 15)) * 0.7 : 0,
      flop: 1 - f.wake, flap: f.wave > 0 ? Math.abs(Math.sin(t * 12)) * 0.7 : 0, primer: this.primer, t,
    });
  }

  _neighbour(B, f, dt, t, beat, awake) {
    if (awake && f.wake < 0.02) { f.vy = 4.5; }
    f.wake = damp(f.wake, awake ? 1 : 0, awake ? 6 : 10, dt);
    f.face = Math.abs(this.px - f.x) < 7 ? Math.sign(this.px - f.x) || 1 : 0;
    pose(f, dt, t);
    const dance = f.wake > 0.8 ? bounce(beat, f.beat) : 0;
    drawCreature(B, f.kind, {
      ...f, yaw: f.yaw + f.turn * (1 - Math.abs(f.face)), hop: f.hop + dance * 0.22 * f.s, sq: f.sq + dance * 0.1 - 0.03,
      lean: f.wake > 0.8 ? Math.sin(beat * Math.PI + f.beat * 6) * 0.09 : 0, eyes: f.wake < 0.5 ? 0.1 : blink(t, f.x), wave: f.wake > 0.8 ? dance : 0,
      flop: 1 - f.wake, flap: dance * 0.8, primer: this.primer, t,
    });
  }

  _giants(B, dt, t, seen, alpha) {
    const { world } = this.place;
    this.place.world.movers.forEach((m, i) => {
      if (!m.creature || !seen(m.x)) return;
      const g = this.giants[i], back = (1 - alpha) / 120;
      // At either end of its beat it has already turned to go back.
      const u = world.beat / m.beats + m.phase, going = (u - Math.floor(u) < 0.5 ? 1 : -1) * (Math.sign(m.dx) || 1);
      g.d = damp(g.d, going, 6, dt);
      g.walk += m.vx * dt * (Math.abs(m.vx) < 60 ? 1 : 0);
      drawGiant(B, m, m.x - m.vx * back, m.y - m.vy * back, g.d < 0 ? -1 : 1, t, g.walk);
    });
  }

  _hushlings(B, t, seen) {
    const world = this.place.world;
    for (const k of world.s.walkers) {
      if (k.dead || !seen(k.x)) continue;
      if (k.kind === 'spitter') { const b = world.beat / 4; drawSpitter(B, k.x, k.y, k.dir, t, world.s.started ? b - Math.floor(b) : 0); continue; }
      const hop = Math.abs(Math.sin(t * 6 + k.y)) * 0.12, x = k.x, y = k.y + hop, d = k.dir;
      const w = 0.36 + hop * -0.25, h = 0.33 + hop * 0.35;
      B.box(x, y, 0, w, h, 0.34, KEY.ink, { ink: 1, bevel: 0.1 });
      for (const e of [-0.13, 0.13]) {
        B.box(x + e + d * 0.09, y + 0.07, 0.34, 0.085, 0.1, 0.03, KEY.white, { glow: 0.9, bevel: 0.03 });
        B.box(x + e + d * 0.13, y + 0.05, 0.37, 0.035, 0.05, 0.02, KEY.ink, {});
      }
      B.box(x - 0.18, y + h + 0.05, -0.05, 0.06, 0.12, 0.06, KEY.ink, { ink: 1, rot: 0.3 });
      B.box(x + 0.18, y + h + 0.05, -0.05, 0.06, 0.12, 0.06, KEY.ink, { ink: 1, rot: -0.3 });
    }
  }

  /** The one with the long legs has a drawing of its own. */
  _stork(B, dt, t, beat) {
    const g = this.boss, { world, level } = this.place, b = world.s.boss, free = b.mode === 'free', coat = this.stage.cubby.coat;
    g.freed = free ? g.freed + dt : 0; g.x = b.x; g.y = b.y;
    const { head, felled } = drawStork(B, g, { b, floor: b.y, dt, t, beat, free, healed: free ? 1.01 : (b.hits / level.boss.hits) * 0.8, spike: this.place.spike, ropes: [KEY.paper, coat.small] });
    if (felled) {
      for (let k = 0; k < 4; k++) { const a = t * 4 + k * 1.571; B.box(head.x + Math.cos(a) * 0.9, head.top + 0.4 + Math.sin(a * 2) * 0.08, Math.sin(a) * 0.7, 0.11, 0.11, 0.05, KEY.note, { rot: a, glow: 1.1, bevel: 0.03 }); }
      this.stage.arrow(head.x, head.top + 1.4 + Math.abs(Math.sin(t * 5)) * 0.35);
    }
    if (!free) this.stage._light(b.x, b.y + (b.mode === 'down' ? 1 : 4), 2.6, 5.5, [0.35, 0.16, 0.8]);
  }

  _boss(B, dt, t, beat) {
    if (this.place.level.boss.legs) { this._stork(B, dt, t, beat); return; }
    const g = this.boss, { world } = this.place, b = world.s.boss, spec = this.place.level.boss;
    const kind = spec.kind, S = BOSS_SCALE[kind], m = b.mode, free = m === 'free';
    g.healed = damp(g.healed, free ? 1.01 : (b.hits / spec.hits) * 0.86, 5, dt);
    g.freed = free ? g.freed + dt : 0;
    g.vy = lerp(g.vy, (b.y - g.was) / Math.max(dt, 1e-3), 0.4);
    g.was = b.y;
    g.x = b.x; g.y = b.y;
    g.flash = Math.max(0, g.flash - dt * 3);

    const air = b.y > spec.y + 0.05, telling = ['leap', 'dash', 'plunge', 'spit', 'rain'].includes(m) && b.stage === 0;
    let sq = 0, lean = 0, eyes = 1, mouth = 0, tuck = 0, walk = 0, flap = 0, shiver = 0, wave = 0;
    if (b.reel > 0) { sq = -0.3 + Math.sin(t * 30) * 0.12; eyes = 0.15; lean = Math.sin(t * 22) * 0.12; mouth = 1; }
    else if (free) { const d = bounce(beat, 0); sq = d * 0.08; eyes = blink(t, 3); wave = g.freed < 6 ? 1 : 0; mouth = g.freed < 6 && g.freed > 0.9 ? Math.abs(Math.sin(t * 11)) * 0.5 : 0; lean = Math.sin(beat * Math.PI) * 0.04; }
    else if (m === 'sleep') { sq = -0.12 + Math.sin(t * 1.6) * 0.03; eyes = 0.1; }
    else if (m === 'roar') { sq = 0.12; mouth = 1.4; shiver = 0.05; eyes = 1.2; wave = 0.6; }
    else if (m === 'rest') { sq = -0.2 + Math.sin(t * 9) * 0.045; eyes = 0.3; mouth = 0.7 + Math.sin(t * 9) * 0.3; }
    else if (telling) { sq = -0.2; shiver = 0.035; eyes = 0.7; tuck = kind === 'tortoise' && m === 'dash' ? smooth(b.t * 2.4) : 0; mouth = m === 'spit' || m === 'rain' ? 1 : 0; }
    else if (m === 'dash' && b.stage === 1) { lean = -b.to * 0.22; walk = 1; g.step += dt * 22; tuck = kind === 'tortoise' ? 1 : 0; }
    if (air) { sq = clamp(g.vy * 0.012, -0.14, 0.2); flap = Math.abs(Math.sin(t * 13)); }
    if (kind === 'tortoise' && tuck > 0.9 && m === 'dash') { g.roll = (g.roll || 0) - b.to * dt * 15; } else g.roll = 0;

    g.sqV += (sq - g.sq) * 380 * dt; g.sqV *= Math.exp(-20 * dt); g.sq = clamp(g.sq + g.sqV * dt, -0.45, 0.35);
    g.yaw = damp(g.yaw, free ? 0.15 : m === 'rest' ? b.face * 0.25 : b.face * 0.75, 9, dt);
    g.lean = damp(g.lean, lean, 14, dt);
    g.eyes = damp(g.eyes, eyes, 18, dt);
    g.mouth = damp(g.mouth, mouth, 16, dt);
    g.tuck = damp(g.tuck, tuck, 16, dt);
    const spin = g.roll ? g.roll : 0;
    // Rolling turns it about its middle, not its feet.
    const mid = 0.42 * S, ox = spin ? Math.sin(spin) * mid : 0, oy = spin ? mid * (1 - Math.cos(spin)) : 0;
    drawCreature(B, kind, {
      x: b.x + Math.sin(t * 80) * shiver + ox, y: b.y + (free ? bounce(beat, 0) * 0.25 : 0) + oy, z: -0.55, s: S, yaw: spin ? 0 : g.yaw, lean: g.lean + spin, sq: spin ? 0 : g.sq,
      eyes: g.eyes, mouth: g.mouth, tuck: g.tuck, walk, step: g.step, flap: Math.max(flap, free ? bounce(beat, 0.5) * 0.7 : 0), wave, flop: m === 'rest' || m === 'sleep' ? 0.8 : 0,
      ink: !free || g.healed < 0.99, healed: g.healed, flash: g.flash, primer: this.primer, t,
    });

    // In company it keeps its ink on, in plates of its own, until everybody is on theirs.
    const shut = spec.guard >= 0 && !free && b.reel <= 0 && guarded(world);
    g.shell = damp(g.shell || 0, shut ? 1 : 0, shut ? 5 : 9, dt);
    if (spec.guard >= 0 && g.shell > 0.02 && !free) {
      const col = KEY.lent[spec.guard % KEY.lent.length], out = 1.18 + (1 - g.shell) * 1.6, size = 0.3 * Math.sqrt(g.shell), cy = b.y + spec.h * 0.52;
      for (let k = 0; k < 22; k++) {
        // Spread evenly over an egg, and slowly turning.
        const v = 1 - ((k + 0.5) / 22) * 2, r = Math.sqrt(1 - v * v), a = k * 2.39996 + t * (m === 'rest' ? 0.5 : 1.3);
        const x = b.x + Math.cos(a) * r * (spec.hw + 0.35) * out, y = cy + v * (spec.h * 0.62 + 0.2) * out, z = -0.5 + Math.sin(a) * r * 1.5 * out;
        B.box(x, y, z, size, size, 0.1, KEY.ink, { ink: 1, rot: a * 0.5 + k, yaw: a, bevel: 0.04 });
        if (z > -0.7) B.box(x, y, z + 0.1, size * 0.5, size * 0.5, 0.03, col, { rot: a * 0.5 + k, glow: (m === 'rest' ? 0.9 : 0.35) * g.shell, bevel: 0.01 });
      }
    }

    if (m === 'rest' && b.reel <= 0) {
      // Seeing stars, and an arrow for anyone who wasn't told.
      const top = b.y + spec.h;
      for (let k = 0; k < 4; k++) { const a = t * 4 + k * 1.571; B.box(b.x + Math.cos(a) * spec.hw * 0.8, top + 0.45 + Math.sin(a * 2) * 0.08, Math.sin(a) * 0.7, 0.11, 0.11, 0.05, KEY.note, { rot: a, glow: 1.1, bevel: 0.03 }); }
      const y = top + 1.5 + Math.abs(Math.sin(t * 5)) * 0.35;
      if (!shut) this.stage.arrow(b.x, y);
    }
    if (!free) this.stage._light(b.x, b.y + spec.h * 0.6, 2.6, 5.5, [0.35, 0.16, 0.8]);
  }

  _shots(B, t, seen) {
    const world = this.place.world, floor = world.level.boss?.y;
    for (const k of world.s.shots) {
      if (!seen(k.x)) continue;
      if (k.kind === 'wave') {
        const h = 0.34 + Math.sin(k.life * 30) * 0.06, d = Math.sign(k.vx);
        for (let i = 0; i < 4; i++) this.place.spike.box(k.x - d * i * 0.24, k.y - 0.3 + h * (1 - i * 0.2), i % 2 ? -0.5 : 0.1, 0.19, h * (1 - i * 0.2), 0.3, KEY.ink, { ink: 1, rot: -d * 0.35, bevel: 0 });
        B.box(k.x + d * 0.1, k.y - 0.22, 0.1, 0.24, 0.05, 0.5, rgb('#8f6bff'), { glow: 0.9, bevel: 0.03 });
        continue;
      }
      B.box(k.x, k.y, 0, 0.2, 0.2, 0.2, KEY.ink, { ink: 1, rot: t * 9 + k.x, yaw: t * 6, bevel: 0.05 });
      B.box(k.x - k.vx * 0.022, k.y - k.vy * 0.022, 0, 0.12, 0.12, 0.12, rgb('#8f6bff'), { glow: 0.9, rot: t * 9, bevel: 0.03 });
      // Rain shows where it is going to land.
      if (floor != null && k.vx === 0) { const n = clamp(1 - (k.y - floor) / 12, 0.15, 1); B.box(k.x, floor + 0.04, 0, 0.32 * n, 0.025, 0.32 * n, rgb('#c9a8ff'), { glow: 0.9 * n, bevel: 0.01 }); }
    }
  }
}

const body = (x, y, z, s) => ({ x, y, z, s, wake: 0, yaw: 0, face: 0, hop: 0, vy: 0, sq: 0, sqV: 0, step: 0, walk: 0 });

/** One hop per beat, off for as long as the music is. */
const bounce = (beat, off) => (beat > 0 ? Math.abs(Math.sin((beat + off) * Math.PI)) : 0);
const blink = (t, seed) => ((t + seed * 1.7) % 3.7 < 0.12 ? 0.1 : 1);

function pose(f, dt, t) {
  if (f.vy || f.hop > 0) {
    f.hop += f.vy * dt; f.vy -= 26 * dt;
    if (f.hop <= 0) { f.hop = 0; if (f.vy < -2) f.sqV = -3; f.vy = 0; }
  }
  f.sqV += (-f.sq + (f.wake < 0.5 ? -0.1 + Math.sin(t * 1.7 + f.x) * 0.025 : 0)) * 300 * dt;
  f.sqV *= Math.exp(-14 * dt);
  f.sq = clamp(f.sq + f.sqV * dt, -0.35, 0.3);
  f.yaw = damp(f.yaw, f.face * 0.6, 8, dt);
}
