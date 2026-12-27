/**
 * The simulation: everything that decides whether a run succeeds.
 *
 * This module is deliberately sealed off from the rest of the game. It knows
 * nothing about canvases, sound or the DOM, it never asks for a random number,
 * and it uses only arithmetic IEEE-754 pins down exactly (no sin, no exp). So
 * the same inputs always produce the same run, on any machine — which is what
 * lets a ghost be a list of key presses, and lets `tools/solve.mjs` prove every
 * level can be finished by playing the real game rather than a model of it.
 *
 * Units are tiles and seconds, y points up, the step is 1/120 s.
 */

import { T } from './level.js';
import { bossAtHome, stepBoss, touchBoss } from './boss.js';
import { DOZE, EASY, FASTEST, HEAVE, HOLD, LEGS, SACK, SLIP, STILL, SWING, TUG, tug } from './rope.js';

export const DT = 1 / 120;

/** Input bits. */
export const IN = { LEFT: 1, RIGHT: 2, JUMP: 4, SHIFT: 8 };

export const BIG = {
  hw: 0.45, hh: 0.47, run: 8.4, jump: 14.2,
  rise: 39, fall: 47, maxFall: 19, slide: 3.6,
};
export const SMALL = {
  hw: 0.225, hh: 0.235, run: 9.4, jump: 13.0,
  rise: 31, fall: 31, maxFall: 12.5, slide: 2.4,
};

const ACCEL_GROUND = 95;
const ACCEL_AIR = 62;
const BRAKE_GROUND = 85;
const BRAKE_AIR = 34;
const OVERSPEED_DRAG = 26;     // how fast a launch bleeds back to run speed

const COYOTE = 0.09;
const BUFFER = 0.12;
const WALL_LOCK = 0.13;
const APEX = 1.9;              // below this rise speed, holding jump hangs

const POP_X = 15.5;
const POP_Y = 10.8;
const POP_UP = 15.6;
const SLAM = 27;
const SLAM_JUMP = 18.6;        // jumping straight out of a slam
const SLAM_WINDOW = 0.16;

const SPRING_BIG = 18.5;
const SPRING_SMALL = 19.5;
const SPRING_SLAM = 24;
const LEAP = 21;               // off the top of a friend

const HORN_SPEED = 22;
const HORN_FLIGHT = 0.26;      // how long a shot from a horn ignores gravity
const ON_BEAT = 0.115;         // seconds either side that count as hitting a drum in time
const SLIDE_PULL = 26;
const SLIDE_MAX = 16.5;

const CREEP = 1.2;              // how fast the Hush comes on while a duet is being worked out, shared between them
const CREEP_FROM = 12;         // and how far short of it that begins

const TEAR = 1.2;               // how long the size button is held to pull a talisman off
const MIST = 1.8;              // how far down into the mist of a hidden course anybody gets

const DEATH_TIME = 0.55;
const PAPER_CREAK = 0.16;
const PAPER_REGROW = 2.6;
const SHELL_REGROW = 2.4;
const WALKER_SPEED = 2.1;
const SKIN = 0.045;
const EPS = 1e-4;

/** What Cubby brings along when one level becomes the next. */
export const CARRIED = ['vx', 'vy', 'big', 'face', 'ground', 'wall', 'coyote', 'wcoyote', 'wdir', 'buf', 'lock', 'lockDir',
  'charge', 'slam', 'boost', 'cut', 'prev'];

/** Ground that is always there, whatever anybody does. */
const FIRM = new Set([T.SOLID, T.SLICK, T.PLANK, T.KEY, T.SLAB_LO]);

const isThorn = (t) => t >= T.THORN_U && t <= T.PISTON;

function approach(v, target, d) {
  return v < target ? Math.min(v + d, target) : Math.max(v - d, target);
}

export class World {
  /** @param {ReturnType<import('./level.js').parseLevel>} level */
  constructor(level) {
    this.level = level;
    this.tick = 0;
    /** What happened this step, for whoever is drawing or making noise. */
    this.events = [];
    this.silent = false;       // the solver has no use for events
    /** Helping hands: `shells` never run out, `safe` means nothing hurts. */
    this.help = null;
    this.safeAt = null;
    /** Company: where the others stand, what is being held, and what is settled for good. */
    this.crowd = [];                                  // { id, x, y, big, ground }
    this.id = '';                                     // who we are, among them
    this.resting = false;                             // somebody has a menu open while the others play on
    this.waiting = false; this.released = false;      // at the way out, for somebody; and not any more
    this.footing = { x: level.spawn.x, y: Math.floor(level.spawn.y) };   // the last firm ground we stood on
    this.on = new Uint8Array(level.channels.length);
    this.latched = 0; this.solved = 0;                // channels, and duets, that stay open
    /** Ropes, to whoever is tied to us: { id, x, y, ax, ay, len }. And where to come back to: beside one of them. */
    this.ropes = [];
    this.row = [];                                    // everybody on it, by name, in the order they are tied in
    this.refuge = null;
    this._slack = 99;                                 // steps since one was last tight
    this.shield = 0;                                  // seconds in which nothing can hurt: the map is changing
    /** Talismans: which one we wear, since when by the level's clock, and what the others say they wear: { id, eye, at }. */
    this.wear = -1; this.wornAt = 0; this.claims = [];
    this.pull = 0; this.shy = -1;                     // how long we have been pulling at it, and the one we have just let go of
    this.broken = 0;                                  // spells whose end has been told

    const { w, h, tiles } = level;
    this.w = w;
    this.h = h;
    this.tiles = tiles;

    // Cells that can change state get a slot in a compact array.
    this.slot = new Int16Array(w * h).fill(-1);
    this.dynCells = [];
    for (let i = 0; i < tiles.length; i++) {
      if (tiles[i] === T.CRACK || tiles[i] === T.PAPER) {
        this.slot[i] = this.dynCells.length;
        this.dynCells.push(i);
      }
    }

    this.movers = level.movers.map((m) => ({ ...m, bx: m.x, by: m.y, vx: 0, vy: 0 }));
    this._rects = [];
    this._n = 0;
    this._placeMovers();

    this.s = this._fresh();
    this.checkpoint = this._copy(this.s);
    this.checkpointIndex = -1;
  }

  /** Mutable state, all of it, in one plain object: snapshots are a copy. */
  _fresh() {
    const { spawn } = this.level;
    return {
      x: spawn.x, y: spawn.y - 0.5 + BIG.hh + EPS, vx: 0, vy: 0,
      big: true, g: 1, face: 1,
      ground: false, wall: 0, mover: -1,
      coyote: 0, wcoyote: 0, wdir: 0, buf: 0, lock: 0, lockDir: 0,
      charge: true, slam: false, boost: 0, cut: false, prev: 0,
      ghostBeat: 0,            // swap block colour we are inside of, if any
      flipCool: 0,
      ghostCh: 0,              // a gate or bridge that closed around us, if any
      horn: -1, hornT: 0, hornCool: 0, fly: 0,   // inside a horn, and just out of one
      rail: -1, railV: 0, railCool: 0,          // sliding down a string
      key: -1,                                  // the piano key last stepped on
      tune: new Uint8Array(this.level.tune.length),
      notes: 0, graces: 0, doors: 0, bell: -1,
      dyn: new Float32Array(this.dynCells.length),   // crack: 1 = gone. paper: >0 load, <0 regrowing
      shells: new Float32Array(this.level.shells.length),
      walkers: this.level.walkers.map((k) => ({ kind: k.kind, x: k.x, y: k.y, dir: k.dir, dead: false, beat: 0 })),
      shots: [],               // drops of ink in the air, and waves along the ground
      boss: this.level.boss ? bossAtHome(this.level.boss, 0) : null,
      loose: [],               // notes knocked out of the boss, and where they landed
      chase: this.level.chase ? { on: false, x: this.level.chase.start ?? -8 } : null,
      fresh: 0,                                 // on a rope, notes not yet brought back to firm ground
      reel: 0, idle: 0,                         // rope climbed, and steps since a button was last touched
      started: false, dead: 0, won: false, deaths: 0,
    };
  }

  _copy(s) {
    return {
      ...s,
      dyn: s.dyn.slice(),
      shells: s.shells.slice(),
      tune: s.tune.slice(),
      walkers: s.walkers.map((k) => ({ ...k })),
      shots: s.shots.map((k) => ({ ...k })),
      boss: s.boss ? { ...s.boss } : null,
      loose: s.loose.map((k) => ({ ...k })),
      chase: s.chase ? { ...s.chase } : null,
    };
  }

  /** Full snapshot including the clock. Used by the solver. */
  save() { return { tick: this.tick, s: this._copy(this.s), cp: this.checkpoint, ci: this.checkpointIndex, at: this.safeAt, on: this.on.slice(), latched: this.latched, solved: this.solved, spell: [this.wear, this.wornAt, this.pull, this.shy, this.broken] }; }

  load(snap) {
    this.tick = snap.tick;
    this.s = this._copy(snap.s);
    this.checkpoint = snap.cp;
    this.checkpointIndex = snap.ci;
    this.safeAt = snap.at || null;
    this.on.set(snap.on); this.latched = snap.latched; this.solved = snap.solved;
    [this.wear, this.wornAt, this.pull, this.shy, this.broken] = snap.spell;
    this._phase = this.swapPhase();      // or the next step would think the blocks just swapped
    this._placeMovers();
  }

  // ------------------------------------------------------------- clock

  get time() { return this.tick * DT; }
  get beat() { return (this.tick * DT * this.level.bpm) / 60; }

  /** 0 while the first swap colour is solid, 1 while the second is. */
  swapPhase(beat = this.beat) { return Math.floor(beat / this.level.swap) & 1; }

  /** 0..1 through the current swap, for telegraphing the next one. */
  swapProgress() { const b = this.beat / this.level.swap; return b - Math.floor(b); }

  get notesTotal() { return this.level.notes.length; }
  get notesTaken() { let n = 0; for (let m = this.s.notes; m; m &= m - 1) n++; return n; }
  get open() { return this.s.notes === (1 << this.level.notes.length) - 1; }

  emit(type, data) { if (!this.silent) this.events.push({ type, ...data }); }

  // ------------------------------------------------------------ solids

  tile(cx, cy) {
    if (cx < 0) return T.SLICK;                          // no way back
    if (cx >= this.w) {                                  // and no way on, until the song is whole
      if (!this.open || this.waiting) return T.SLICK;      // nor before everybody is here
      return cy < this.level.exit.y ? T.SOLID : T.EMPTY;
    }
    if (cy < 0 || cy >= this.h) return T.EMPTY;
    return this.tiles[cy * this.w + cx];
  }

  _push(x0, y0, x1, y1, type, cell, mover) {
    const r = this._rects[this._n] || (this._rects[this._n] = {});
    r.x0 = x0; r.y0 = y0; r.x1 = x1; r.y1 = y1;
    r.type = type; r.cell = cell; r.mover = mover;
    this._n++;
  }

  /** Collect every solid rectangle overlapping the given box into `_rects`. */
  _query(x0, y0, x1, y1) {
    this._n = 0;
    const s = this.s;
    const cx0 = Math.floor(x0), cx1 = Math.floor(x1);
    const cy0 = Math.floor(y0), cy1 = Math.floor(y1);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const t = this.tile(cx, cy);
        if (t === 0) continue;
        let b0 = cy, b1 = cy + 1;
        const cell = cy * this.w + cx;
        switch (t) {
          case T.SOLID: case T.SLICK: case T.PLANK: break;
          case T.CRACK: if (s.dyn[this.slot[cell]] > 0) continue; break;
          case T.PAPER: if (s.dyn[this.slot[cell]] < 0) continue; break;
          case T.SLAB_HI: b0 = cy + 0.5; break;
          case T.SLAB_LO: b1 = cy + 0.5; break;
          case T.SPRING: b1 = cy + 0.4; break;
          case T.DRUM: b1 = cy + 0.5; break;
          case T.KEY: break;
          case T.BEAT_A: if (this._phase !== 0 || s.ghostBeat === 1) continue; break;
          case T.BEAT_B: if (this._phase !== 1 || s.ghostBeat === 2) continue; break;
          case T.DOOR_A: if (s.doors & 1) continue; break;
          case T.DOOR_B: if (s.doors & 2) continue; break;
          case T.GATE: case T.BRIDGE: if (!this._shut(cell, t)) continue; break;
          default: continue;
        }
        if (x1 <= cx || x0 >= cx + 1 || y1 <= b0 || y0 >= b1) continue;
        this._push(cx, b0, cx + 1, b1, t, cell, -1);
      }
    }
    for (let i = 0; i < this.movers.length; i++) {
      const m = this.movers[i];
      if (m.hazard) continue;
      if (x1 <= m.x - m.hw || x0 >= m.x + m.hw || y1 <= m.y - m.hh || y0 >= m.y + m.hh) continue;
      this._push(m.x - m.hw, m.y - m.hh, m.x + m.hw, m.y + m.hh, T.SOLID, -1, i);
    }
    return this._n;
  }

  /** Is this box clear of anything solid? Planks never count. */
  free(x, y, hw, hh) {
    const n = this._query(x - hw, y - hh, x + hw, y + hh);
    for (let i = 0; i < n; i++) if (this._rects[i].type !== T.PLANK) return false;
    return true;
  }

  /** Whether the ground under these feet is there to stay: a place to put a portal, or to come back to. */
  firm(x, feet) { return x >= 0 && x < this.w && FIRM.has(this.tile(Math.floor(x), Math.floor(feet - 0.1))); }

  // -------------------------------------------------------------- step

  /** Advance one 1/120 s step with the given input bits. */
  step(input) {
    this.events.length = 0;
    const s = this.s;
    // Nothing in a level moves until Cubby arrives. That way it is in the same
    // state for everyone who crosses the line, however they got there.
    if (s.started) this.tick++;
    if (s.won) {
      this._placeMovers();
      if (s.boss) stepBoss(this);         // it is still coming round when you leave
      // The last level has an epilogue, so Cubby keeps his legs.
      if (this.level.data.last) { this._player(input); if (s.chase) s.chase.x -= 9 * DT; }
      return;
    }

    const wasPhase = this._phase;
    this._placeMovers();
    this._phase = this.swapPhase();
    if (wasPhase !== undefined && wasPhase !== this._phase) this._onSwap();

    if (s.dead > 0) {
      s.dead -= DT;
      if (s.dead <= 0) this._respawn();
      return;
    }

    if (this.on.length) this._ensemble();
    this.shield = Math.max(0, this.shield - DT);
    if (s.started) {
      this._walkers();
      if (s.boss) stepBoss(this);
      this._shots();
    }
    this._paper();
    for (let i = 0; i < s.shells.length; i++) if (s.shells[i] > 0) s.shells[i] -= DT;

    this._ride();
    if (s.dead > 0) return;
    if (this.level.talismans.length) input = this._spell(input);
    this._player(input);
    this._triggers();
    if (!s.started && s.x > this.level.startX) { s.started = true; this.emit('start', {}); }
  }

  /** Walk in from the level before, keeping every bit of momentum. */
  enter(from) {
    const a = from.s, s = this.s;
    for (const k of CARRIED) s[k] = a[k];
    s.x = a.x - from.w;
    s.y = a.y - from.level.exit.y + this.level.entry.y;
    s.mover = -1;
    if (a.g < 0) { s.g = 1; s.vy = 0; s.ground = false; }
  }

  /** Everything about Cubby at this instant, for the start of a recording. */
  arrival() {
    const out = {};
    for (const k of [...CARRIED, 'x', 'y', 'g']) out[k] = this.s[k];
    return out;
  }

  /** Begin from a recorded arrival instead of from standing still. */
  arrive(state) { Object.assign(this.s, state, { started: true, mover: -1 }); }

  _placeMovers() {
    this._phase = this._phase ?? this.swapPhase();
    for (const m of this.movers) {
      const u0 = this.beat / m.beats + m.phase;
      const u = u0 - Math.floor(u0);
      // Out and back, resting a moment at each end so it can be boarded.
      let k = u < 0.5 ? u * 2 : 2 - u * 2;
      k = Math.min(1, Math.max(0, k * 1.3 - 0.15));
      k = k * k * (3 - 2 * k);
      const x = m.bx + m.dx * k;
      const y = m.by + m.dy * k;
      m.vx = (x - m.x) / DT;
      m.vy = (y - m.y) / DT;
      m.x = x;
      m.y = y;
    }
  }

  // ----------------------------------------------------------- company

  /** Is this gate or bridge in the way just now? */
  _shut(cell, t) {
    const c = this.level.chan[cell];
    return (t === T.BRIDGE) === !!this.on[c - 1] && this.s.ghostCh !== c;
  }

  /** Is somebody with their feet here standing on this plate? */
  _holding(h, x, feet) { return Math.abs(x - h.x) < 0.78 && Math.abs(feet - h.y + 0.5) < 0.35; }

  /** Is anybody standing on this plate? */
  _trodden(h) {
    const s = this.s, hh = (k) => (k.big ? BIG : SMALL).hh;
    return (s.ground && s.dead <= 0 && this._holding(h, s.x, s.y - hh(s))) || this.crowd.some((c) => c.ground && this._holding(h, c.x, c.y - hh(c)));
  }

  /**
   * Whether a plate has nothing left to ask: somebody is on it, or it is settled
   * for good. One that works the same thing from the other side still wants feet.
   */
  isDown(h) {
    const c = this.level.channels[h.ch];
    return this._trodden(h) || !!(this.solved & (1 << c.slot)) || !!(this.latched & (1 << h.ch)) || this.s.boss?.mode === 'free';
  }

  /** Work out what is being held, by us and by everybody else. */
  _ensemble() {
    const L = this.level, s = this.s, b = s.big ? BIG : SMALL, held = new Array(this.on.length).fill(0);
    for (const h of L.holds) if (this._trodden(h)) held[h.ch]++;
    for (const d of L.duets) {
      if (this.solved & (1 << d.slot)) continue;
      // Most are a row of rooms, and settled by whoever gets to the far end. A tower is settled by getting below it.
      const past = (k, ground) => ground && (d.below ? k.y < d.below : k.x > d.x1);
      if (past(s, s.ground && s.dead <= 0) || this.crowd.some((c) => past(c, c.ground))) { this.solved |= 1 << d.slot; this.emit('solved', { x: s.x, y: s.y, slot: d.slot }); }
    }
    for (const t of L.talismans) if (this.wearer(t.eye) !== null) held[t.ch]++;
    for (const k of L.smashes) {
      const bit = 1 << k.slot;
      if (!(this.solved & bit) || this.broken & bit) continue;
      this.broken |= bit;
      const d = L.duets.find((q) => q.slot === k.slot);
      this.emit('uncurse', { x: k.x, y: k.y, slot: k.slot, near: s.x > d.x0 - 14 && s.x < d.x1 + 14, freed: this.wear >= 0 });
      if (this.wear >= 0) this._letGo(6);
    }
    L.channels.forEach((c, i) => {
      if (c.latch && held[i] >= c.need) this.latched |= 1 << i;
      const on = s.boss?.mode === 'free' || this.solved & (1 << c.slot) || this.latched & (1 << i) || (c.need > 0 && held[i] >= c.need) ? 1 : 0;
      if (on === this.on[i]) return;
      this.on[i] = on;
      this.emit('hold', { channel: i, on: !!on, x: s.x, y: s.y });
      // Nothing closes on Cubby. It stays air until he is out of it.
      if (this._inChannel(i + 1, b)) s.ghostCh = i + 1;
    });
    if (s.ghostCh && !this._inChannel(s.ghostCh, b)) s.ghostCh = 0;
  }

  _inChannel(c, b) {
    const s = this.s, { chan } = this.level;
    for (let cy = Math.floor(s.y - b.hh); cy <= Math.floor(s.y + b.hh); cy++) for (let cx = Math.floor(s.x - b.hw); cx <= Math.floor(s.x + b.hw); cx++) {
      if (cx >= 0 && cy >= 0 && cx < this.w && cy < this.h && chan[cy * this.w + cx] === c) return true;
    }
    return false;
  }

  // --------------------------------------------------------- talismans

  /** Who wears this one: a name, or null. If two say so it is whoever took it first, and every game works that out alike. */
  wearer(eye) {
    let best = this.wear === eye ? { id: this.id, at: this.wornAt } : null;
    for (const c of this.claims) if (c.eye === eye && (!best || c.at < best.at || (c.at === best.at && c.id < best.id))) best = c;
    return best && best.id;
  }

  /** Free again. Whatever is held down does not count as pressed. */
  _letGo(hop) {
    const s = this.s;
    this.shy = this.wear; this.wear = -1; this.pull = 0;
    s.vy = hop; s.ground = false; s.coyote = 0; s.prev = 15;
  }

  /** Take the talisman, and stand there. Returns what is left of the input: nothing, for whoever wears one. */
  _spell(input) {
    const s = this.s, L = this.level, b = s.big ? BIG : SMALL, feet = s.y - s.g * b.hh;
    if (this.wear >= 0) {
      const t = L.talismans[this.wear], lost = this.wearer(this.wear) !== this.id;
      this.shield = Math.max(this.shield, 0.5);
      // There is always a way out: hold the size button, and it comes off.
      this.pull = input & IN.SHIFT ? this.pull + DT : 0;
      // And if somebody else had it first, it is theirs.
      if (lost || this.pull >= TEAR) { this.emit('unwear', { x: s.x, y: s.y, eye: this.wear, lost }); this._letGo(5); return input; }
      s.x = approach(s.x, t.x, 3 * DT); s.vx = 0; s.face = 1; s.buf = 0;
      return 0;
    }
    const near = (t) => Math.abs(s.x - t.x) < 0.6 && Math.abs(feet - t.y + 0.5) < 0.35;
    if (this.shy >= 0) { const t = L.talismans[this.shy]; if (!t || Math.abs(s.x - t.x) > 1.4 || Math.abs(feet - t.y + 0.5) > 1.4) this.shy = -1; }
    if (this.resting || !s.ground || s.g < 0) return input;
    for (const t of L.talismans) {
      if (t.eye === this.shy || this.solved & (1 << t.slot) || !near(t) || this.wearer(t.eye) !== null) continue;
      this.wear = t.eye; this.wornAt = this.tick; this.pull = 0;
      if (!s.big && this.free(s.x, feet + BIG.hh + EPS, BIG.hw, BIG.hh)) { s.big = true; s.y = feet + BIG.hh + EPS; }
      s.vx = 0; s.vy = 0;
      this.emit('wear', { x: t.x, y: t.y, eye: t.eye });
      return 0;
    }
    return input;
  }

  /** Come down on what keeps the spell, and that is the end of it. */
  _smash(b, before) {
    const s = this.s;
    if (s.g < 0 || s.vy > -3) return;
    for (const k of this.level.smashes) {
      const top = k.y + 0.4;
      if (this.solved & (1 << k.slot) || Math.abs(s.x - k.x) > b.hw + 0.5 || before - b.hh < top - 0.1 || s.y - b.hh > top) continue;
      s.y = top + b.hh; s.vy = 15; s.slam = false; s.charge = true; s.cut = false; s.ground = false; s.coyote = 0;
      this.solved |= 1 << k.slot;
      return;
    }
  }

  /** Off the hidden course: the mist gives everybody back at the start of the room, with all they had. */
  _mist() {
    const s = this.s;
    for (const d of this.level.duets) {
      if (!d.veil || s.y > d.y - MIST || s.x < d.x0 || s.x > d.x1) continue;
      this.emit('mist', { x: s.x, y: s.y });
      Object.assign(s, { x: d.x0 + 2.5, y: d.y + (s.big ? BIG : SMALL).hh + EPS, vx: 0, vy: 0, slam: false, horn: -1, rail: -1, fly: 0, boost: 0, lock: 0, ground: false, wall: 0, wcoyote: 0, coyote: 0, charge: true, mover: -1 });
      this.emit('back', { x: s.x, y: s.y });
    }
  }

  /** Come down on a friend's head and be thrown up again. */
  _leap(b, before) {
    const s = this.s;
    if (s.g < 0 || s.vy > -3) return;
    for (const c of this.crowd) {
      const k = c.big ? BIG : SMALL, top = c.y + k.hh;
      if (!c.ground || Math.abs(s.x - c.x) > b.hw + k.hw - 0.06 || before - b.hh < top - 0.1 || s.y - b.hh > top) continue;
      s.y = top + b.hh; s.vy = LEAP; s.slam = false; s.charge = true; s.cut = false; s.ground = false; s.coyote = 0;
      this.emit('leap', { x: s.x, y: top, id: c.id });
      return;
    }
  }

  /**
   * One Hush for everybody. Whoever says it is further back is right: it has gone
   * back for somebody. `x` is where it was over there, a moment ago.
   */
  hush(x) {
    const c = this.s.chase;
    if (!c || this.s.dead > 0) return;
    x += this.level.chase.speed * 0.12;
    if (c.on ? x < c.x - 2.5 : x < this.s.x - 3) { c.on = true; c.x = x; }
  }

  /** What somebody else has settled: duets solved, and gates opened for good in the same layout. */
  settle(solved, latched) { this.solved |= solved; this.latched |= latched; }

  /** Notes somebody else has found, for both of you. A boss gives up its own, one player at a time. */
  gift(notes, doors) {
    const s = this.s, L = this.level;
    // Notes are numbered as they are in the level for one, whatever it looks like just now.
    if (L.noteIds) notes = L.noteIds.reduce((m, id, i) => (notes & (1 << id) ? m | (1 << i) : m), 0);
    if (s.dead > 0 || s.won) return;
    if (L.boss) {
      // Its notes are numbered by the hit that shook them loose, for everybody alike.
      for (let i = 0; i < L.notes.length; i++) {
        const n = s.loose[i];
        if (!(notes & (1 << i)) || s.notes & (1 << i) || !n || this.tick < n.at) continue;
        s.notes |= 1 << i;
        this.emit('note', { x: n.x, y: n.y, index: i, count: this.notesTaken, total: L.notes.length });
        if (this.open) this.emit('open', { x: L.exit.x, y: L.exit.y });
        this._keepProgress();
      }
      return;
    }
    for (let i = 0; i < L.notes.length; i++) {
      if (!(notes & (1 << i)) || s.notes & (1 << i)) continue;
      s.notes |= 1 << i;
      this.emit('note', { x: L.notes[i].x, y: L.notes[i].y, index: i, count: this.notesTaken, total: L.notes.length });
      if (this.open) this.emit('open', { x: L.exit.x, y: L.exit.y });
    }
    for (const [bit, type] of [[1, T.PLATE_A], [2, T.PLATE_B]]) {
      if (!(doors & bit) || s.doors & bit) continue;
      const i = this.tiles.indexOf(type);
      if (i < 0) continue;
      s.doors |= bit;
      this.emit('plate', { x: (i % this.w) + 0.5, y: (i / this.w) | 0, door: bit });
    }
  }

  /** The notes we have, numbered so that every layout agrees. */
  get found() { const { noteIds } = this.level, notes = this.s.notes & ~this.s.fresh; return noteIds ? noteIds.reduce((m, id, i) => (notes & (1 << i) ? m | (1 << id) : m), 0) : notes; }

  /** Take up somebody else's clock, so that lifts and swaps are in step for both. */
  join(tick) {
    this.tick = tick;
    this._placeMovers();
    this._placeMovers();                // twice, or everything would seem to have moved at once
  }

  _onSwap() {
    this.emit('swap', { phase: this._phase });
    // A block never closes on Cubby. It stays air for whoever is inside it
    // until they have left.
    const s = this.s;
    const b = s.big ? BIG : SMALL;
    const want = this._phase === 0 ? T.BEAT_A : T.BEAT_B;
    s.ghostBeat = this._touches(s.x, s.y, b.hw, b.hh, want) ? this._phase + 1 : 0;
  }

  _touches(x, y, hw, hh, type) {
    for (let cy = Math.floor(y - hh); cy <= Math.floor(y + hh); cy++) {
      for (let cx = Math.floor(x - hw); cx <= Math.floor(x + hw); cx++) {
        if (this.tile(cx, cy) === type) return true;
      }
    }
    return false;
  }

  _paper() {
    const s = this.s;
    for (let i = 0; i < s.dyn.length; i++) {
      const cell = this.dynCells[i];
      if (this.tiles[cell] !== T.PAPER) continue;
      const v = s.dyn[i];
      if (v < 0) {
        if (v + DT >= 0) {
          const cx = cell % this.w, cy = (cell / this.w) | 0;
          const b = s.big ? BIG : SMALL;
          const inside = s.x + b.hw > cx && s.x - b.hw < cx + 1 && s.y + b.hh > cy && s.y - b.hh < cy + 1;
          if (!inside) { s.dyn[i] = 0; this.emit('regrow', { x: cx + 0.5, y: cy + 0.5, cell }); }
        } else s.dyn[i] = v + DT;
      } else if (v > 0) {
        s.dyn[i] = v + DT;
        if (s.dyn[i] >= PAPER_CREAK) {
          s.dyn[i] = -PAPER_REGROW;
          this.emit('tear', { x: (cell % this.w) + 0.5, y: ((cell / this.w) | 0) + 0.5, cell });
        }
      }
    }
  }

  _walkers() {
    const s = this.s;
    for (const k of s.walkers) {
      if (k.dead) continue;
      if (k.kind === 'spitter') { this._spitter(k); continue; }
      const nx = k.x + k.dir * WALKER_SPEED * DT;
      const ahead = nx + k.dir * 0.42;
      const foot = this._solidCell(Math.floor(ahead), Math.floor(k.y - 0.6));
      const wall = this._solidCell(Math.floor(ahead), Math.floor(k.y));
      const road = ahead < this.level.entry.len;       // they keep to their own level
      if (!foot || wall || road) k.dir = -k.dir;
      else k.x = nx;
    }
  }

  /** Every four beats, one drop, lobbed at where you are standing. */
  _spitter(k) {
    const s = this.s, n = Math.floor(this.beat / 4);
    k.dir = s.x < k.x ? -1 : 1;
    if (n === k.beat) return;
    k.beat = n;
    const dx = s.x - k.x;
    if (Math.abs(dx) > 12 || Math.abs(s.y - k.y) > 8) return;
    this.lob(k.x + k.dir * 0.3, k.y + 0.4, Math.max(-9, Math.min(9, dx / 0.95)), 9.5);
    this.emit('spit', { x: k.x, y: k.y + 0.4 });
  }

  lob(x, y, vx, vy, g = 20) { this.s.shots.push({ kind: 'drop', x, y, vx, vy, g, life: 5 }); }
  wave(x, y, vx) { this.s.shots.push({ kind: 'wave', x, y, vx, vy: 0, g: 0, life: 1.7 }); }

  _shots() {
    const list = this.s.shots;
    if (!list.length) return;
    let n = 0;
    for (const k of list) {
      k.life -= DT;
      k.vy -= k.g * DT;
      k.x += k.vx * DT;
      k.y += k.vy * DT;
      const cx = Math.floor(k.x), cy = Math.floor(k.y);
      let gone = k.life <= 0 || k.y < -2;
      if (!gone && this._solidCell(cx, cy)) {
        gone = true;
        if (k.kind === 'drop') this.emit('splat', { x: k.x, y: k.y });
      }
      if (!gone && k.kind === 'wave' && !this._solidCell(cx, cy - 1)) gone = true;     // runs out of floor
      if (!gone) list[n++] = k;
    }
    list.length = n;
  }

  /** Where note i is right now, or null while something is keeping it. */
  noteAt(i) {
    const { boss, loose } = this.s;
    if (!boss) return this.level.notes[i];
    return loose[i] || null;
  }

  _solidCell(cx, cy) {
    const t = this.tile(cx, cy);
    if (t === T.CRACK) return this.s.dyn[this.slot[cy * this.w + cx]] === 0;
    if (t === T.DOOR_A) return !(this.s.doors & 1);
    if (t === T.DOOR_B) return !(this.s.doors & 2);
    if (t === T.GATE || t === T.BRIDGE) return this._shut(cy * this.w + cx, t);
    return t === T.SOLID || t === T.SLICK || t === T.PLANK || t === T.SLAB_LO || t === T.PAPER || t === T.SPRING || t === T.KEY || t === T.DRUM;
  }

  /** Carried by, and pushed by, platforms. */
  _ride() {
    const s = this.s;
    const b = s.big ? BIG : SMALL;
    if (s.mover >= 0 && s.ground) {
      const m = this.movers[s.mover];
      const nx = s.x + m.vx * DT;
      if (this.free(nx, s.y + s.g * 0.02, b.hw, b.hh - 0.03)) s.x = nx;
      // Stick to the surface exactly; a platform that drops away faster than
      // gravity still leaves you behind, because its speed is capped below it.
      s.y = s.g > 0 ? m.y + m.hh + b.hh + EPS : m.y - m.hh - b.hh - EPS;
    }
    for (let i = 0; i < this.movers.length; i++) {
      const m = this.movers[i];
      if (m.hazard || i === s.mover) continue;
      const ox = m.hw + b.hw - Math.abs(s.x - m.x);
      const oy = m.hh + b.hh - Math.abs(s.y - m.y);
      if (ox <= 0 || oy <= 0) continue;
      if (ox < oy) s.x += (s.x > m.x ? ox + EPS : -ox - EPS);
      else {
        s.y += (s.y > m.y ? oy + EPS : -oy - EPS);
        s.vy = m.vy;
      }
    }
    if (!this.free(s.x, s.y, b.hw - 0.12, b.hh - 0.12)) this._die('crush');
  }

  _player(input) {
    const s = this.s;
    let b = s.big ? BIG : SMALL;
    const pressed = input & ~s.prev;
    const jump = (input & IN.JUMP) !== 0;
    s.prev = input;
    if (this.help?.shells) s.charge = true;
    s.hornCool = Math.max(0, s.hornCool - DT);
    s.railCool = Math.max(0, s.railCool - DT);
    if (s.horn >= 0) { this._wait(b); return; }
    if (s.rail >= 0) { this._slide(b, input, pressed); return; }

    let ax = ((input & IN.RIGHT) ? 1 : 0) - ((input & IN.LEFT) ? 1 : 0);
    if (ax !== 0) s.face = ax;

    // --- timers
    if (s.lock > 0) { s.lock -= DT; ax = s.lockDir; }
    s.coyote = s.ground ? COYOTE : Math.max(0, s.coyote - DT);
    if (s.wall !== 0 && !s.ground) { s.wcoyote = COYOTE; s.wdir = s.wall; }
    else s.wcoyote = Math.max(0, s.wcoyote - DT);
    s.buf = (pressed & IN.JUMP) ? BUFFER : Math.max(0, s.buf - DT);
    s.boost = Math.max(0, s.boost - DT);
    s.flipCool = Math.max(0, s.flipCool - DT);

    // --- the shift
    if (pressed & IN.SHIFT) {
      this._shift(ax);
      b = s.big ? BIG : SMALL;
    }

    // Straight out of a horn there is nothing to steer with.
    if (s.fly > 0) {
      s.fly -= DT;
      const vx = s.vx, vy = s.vy;
      this._moveX(b);
      const landed = this._moveY(b);
      this._probe(b, landed);
      if (s.vx !== vx || s.vy !== vy || landed || pressed & IN.SHIFT) s.fly = 0;
      return;
    }

    // --- the rope
    const tied = this.ropes.length ? tug(this, jump && s.vy * s.g < 7, ax, DT) : null;
    if (tied) {
      s.idle = input ? 0 : s.idle + 1;
      // Heard once each time it goes tight, however much it bounces.
      if (tied.taut) { if (!(this._slack < 24)) this.emit('taut', { x: s.x, y: s.y }); this._slack = 0; } else this._slack++;
    }

    // --- run
    const wind = this._wind();
    let target = ax * b.run;
    if (s.slam) target *= 0.35;
    if (tied) target *= tied.leash;
    if (!s.big) target += wind.x * 6.5;
    const over = Math.abs(s.vx) > b.run + 0.01 && s.vx * target > 0 && Math.abs(target) <= Math.abs(s.vx);
    let rate;
    if (over) rate = s.ground ? OVERSPEED_DRAG * 1.6 : OVERSPEED_DRAG;
    else if (target === 0) rate = s.ground ? BRAKE_GROUND : BRAKE_AIR;
    else rate = s.ground ? ACCEL_GROUND : ACCEL_AIR;
    if (tied?.taut) {
      // With feet on the ground it slows you down and turns you round, but never throws you.
      if (Math.abs(s.vx) > 16) s.vx = approach(s.vx, Math.sign(s.vx) * 16, 400 * DT);
      s.vx += (s.ground ? Math.max(-TUG, Math.min(TUG, tied.x)) * (tied.weight && ax * tied.x < 0 ? LEGS : 1) : tied.x) * DT;
      if (tied.hang) {
        // Nothing to push against but the rope.
        if (Math.abs(s.vx) < FASTEST || s.vx * ax < 0) s.vx += ax * SWING * DT;
        rate = 0.6; target = 0;
        // And if that ends in somebody who is hanging too, it has to die down by itself.
        if (tied.weight) s.vx -= s.vx * STILL * DT;
      } else if (s.ground && ax === 0) rate = !s.big ? SLIP : tied.weight ? HOLD : s.idle > DOZE ? SACK : EASY;
    }
    s.vx = approach(s.vx, target, rate * DT);

    // --- jump
    if (s.buf > 0) {
      if (s.coyote > 0) {
        const hard = s.boost > 0 && s.big;
        s.vy = (hard ? SLAM_JUMP : b.jump) * s.g;
        if (s.mover >= 0) {
          const m = this.movers[s.mover];
          s.vx += m.vx * 0.6;
          if (m.vy * s.g > 0) s.vy += m.vy * 0.6;
        }
        s.buf = 0; s.coyote = 0; s.boost = 0;
        s.ground = false; s.mover = -1; s.slam = false; s.cut = !hard;
        this.emit(hard ? 'slamjump' : 'jump', { x: s.x, y: s.y - s.g * b.hh });
      } else if (s.wcoyote > 0) {
        s.vx = -s.wdir * (s.big ? 8.8 : 9.2);
        s.vy = (s.big ? 13.2 : 12.2) * s.g;
        s.lock = WALL_LOCK; s.lockDir = -s.wdir; s.face = -s.wdir;
        s.buf = 0; s.wcoyote = 0; s.slam = false; s.cut = true;
        this.emit('walljump', { x: s.x + s.wdir * b.hw, y: s.y, dir: s.wdir });
      }
    }

    // --- gravity, in "up" terms so it reads the same upside down
    let up = s.vy * s.g;
    if (s.cut && up > 0 && !jump) { up *= 0.46; s.cut = false; }
    if (up <= 0) s.cut = false;
    if (tied?.taut) {
      // A slam at the end of a rope is weight, and nothing more.
      up += (tied.y * s.g - b.fall * (s.slam ? HEAVE : 1)) * DT;
      if (s.slam && up > -0.5) s.slam = false;
      up = Math.max(-SLAM, Math.min(20, up));
      if (tied.scramble && this._scramble(b, tied.scramble)) { up = Math.max(up, 7); s.vx = approach(s.vx, tied.scramble * 4, 90 * DT); }
    } else if (s.slam) up = -SLAM;
    else {
      let grav = up > 0 ? b.rise : b.fall;
      if (jump && Math.abs(up) < APEX) grav *= 0.55;
      up -= grav * DT;
      const pressing = s.wall !== 0 && ax === s.wall && up < 0;
      const cap = pressing ? b.slide : b.maxFall;
      if (up < -cap) up = pressing ? -cap : Math.min(up + 60 * DT, -cap);
    }
    s.vy = up * s.g;
    // Wind lifts the light and ignores the heavy.
    if (!s.big && wind.y !== 0) s.vy = approach(s.vy, wind.y * 7.4, 88 * DT);

    this._moveX(b);
    const before = s.y, landed = this._moveY(b);
    if (!landed && this.crowd.length) this._leap(b, before);
    if (!landed && this.level.smashes.length) this._smash(b, before);
    this._probe(b, landed);

    if (s.ghostBeat && !this._touches(s.x, s.y, b.hw, b.hh, s.ghostBeat === 1 ? T.BEAT_A : T.BEAT_B)) s.ghostBeat = 0;
  }

  /** Held inside a horn until the beat comes round. */
  _wait(b) {
    const s = this.s, h = this.level.horns[s.horn];
    s.x = h.x; s.y = h.y; s.vx = 0; s.vy = 0;
    s.ground = false; s.wall = 0;
    s.hornT += DT;
    const was = Math.floor(this.beat - (DT * this.level.bpm) / 60);
    if (s.hornT < 0.12 || Math.floor(this.beat) === was) return;
    s.vx = h.dx * HORN_SPEED; s.vy = h.dy * HORN_SPEED;
    if (h.dx) s.face = h.dx < 0 ? -1 : 1;
    s.fly = HORN_FLIGHT; s.horn = -1; s.hornCool = 0.4; s.charge = true; s.cut = false; s.coyote = 0;
    this.emit('toot', { x: h.x, y: h.y, dx: h.dx, dy: h.dy });
    void b;
  }

  /** Riding a string. Gravity does the work; steering only leans on it. */
  _slide(b, input, pressed) {
    const s = this.s, k = this.level.strings[s.rail];
    const lx = k.x1 - k.x0, ly = k.y1 - k.y0, len = Math.sqrt(lx * lx + ly * ly);
    const ux = lx / len, uy = ly / len;
    if (pressed & IN.SHIFT) { this._resize(); b = s.big ? BIG : SMALL; }
    const ax = ((input & IN.RIGHT) ? 1 : 0) - ((input & IN.LEFT) ? 1 : 0);
    s.railV += (-uy * SLIDE_PULL + ax * 9) * DT;
    s.railV = Math.max(-SLIDE_MAX, Math.min(SLIDE_MAX, s.railV));
    if (Math.abs(s.railV) > 0.5) s.face = s.railV < 0 ? -1 : 1;
    const was = s.x;
    s.x += s.railV * ux * DT;
    s.y = k.y0 + ((s.x - k.x0) / lx) * ly + b.hh;
    s.vx = s.railV * ux; s.vy = s.railV * uy;
    s.ground = true; s.wall = 0; s.charge = true; s.coyote = COYOTE; s.slam = false; s.mover = -1;
    if (Math.floor(s.x) !== Math.floor(was)) this.emit('pluck', { x: s.x, y: s.y - b.hh, n: Math.floor(s.x - k.x0), of: Math.floor(lx) });
    if (pressed & IN.JUMP) {
      s.vy = b.jump + Math.max(0, s.vy * 0.4);
      s.rail = -1; s.railCool = 0.22; s.ground = false; s.coyote = 0; s.buf = 0; s.cut = true;
      this.emit('jump', { x: s.x, y: s.y - b.hh });
    } else if (s.x <= k.x0 || s.x >= k.x1 || !this.free(s.x, s.y, b.hw - 0.05, b.hh - 0.05)) {
      s.rail = -1; s.railCool = 0.3; s.ground = false; s.coyote = COYOTE;
    }
  }

  /** Change size in place, without launching or slamming. */
  _resize() {
    const s = this.s;
    s.big = !s.big;
    this.emit(s.big ? 'grow' : 'tuck', { x: s.x, y: s.y });
  }

  /** Average wind over the cells Cubby is in. Only felt when small. */
  _wind() {
    const s = this.s;
    const w = this._w || (this._w = { x: 0, y: 0 });
    w.x = 0; w.y = 0;
    if (s.big) return w;
    const t = this.tile(Math.floor(s.x), Math.floor(s.y));
    if (t === T.WIND_U) w.y = 1;
    else if (t === T.WIND_R) w.x = 1;
    else if (t === T.WIND_L) w.x = -1;
    return w;
  }

  /** The one new verb: be the other size. What that does depends on the air. */
  _shift(ax) {
    const s = this.s;
    const feet = s.y - s.g * (s.big ? BIG.hh : SMALL.hh);

    if (s.big) {
      const inAir = !s.ground && s.coyote <= 0;
      s.big = false;
      s.slam = false;
      if (!inAir) {
        s.y = feet + s.g * (SMALL.hh);
        this.emit('tuck', { x: s.x, y: s.y });
        return;
      }
      if (!s.charge) {
        if (s.vy * s.g < -6) s.vy = -6 * s.g;
        this.emit('tuck', { x: s.x, y: s.y });
        return;
      }
      // Shed the shell: it goes one way, you go the other.
      const dir = ax !== 0 ? ax : (s.wall !== 0 ? -s.wall : 0);
      s.charge = false;
      s.cut = false;
      s.lock = 0;
      if (dir !== 0) { s.vx = dir * POP_X; s.vy = POP_Y * s.g; s.face = dir; }
      else { s.vx *= 0.5; s.vy = POP_UP * s.g; }
      this.emit('pop', { x: s.x, y: s.y, dir });
      return;
    }

    // Growing needs room. Try from the feet, then sideways, then from the head.
    const y0 = feet + s.g * (BIG.hh + EPS);
    const y1 = s.y + s.g * (SMALL.hh - BIG.hh - EPS);
    const hx = BIG.hw, hy = BIG.hh - 0.01;
    let spot = null;
    for (const y of [y0, s.y, y1]) {
      for (const dx of [0, 0.12, -0.12, 0.24, -0.24]) {
        if (this.free(s.x + dx, y, hx, hy)) { spot = [s.x + dx, y]; break; }
      }
      if (spot) break;
    }
    if (!spot) { this.emit('bonk', { x: s.x, y: s.y }); return; }
    const grounded = s.ground || s.coyote > 0;
    s.x = spot[0]; s.y = spot[1];
    s.big = true;
    if (grounded) { this.emit('grow', { x: s.x, y: s.y }); return; }
    s.slam = true;
    s.vx *= 0.35;
    s.vy = -SLAM * s.g;
    s.cut = false;
    this.emit('slam', { x: s.x, y: s.y });
  }

  _moveX(b) {
    const s = this.s;
    s.x += s.vx * DT;
    const n = this._query(s.x - b.hw, s.y - b.hh, s.x + b.hw, s.y + b.hh);
    if (!n) return;
    let hit = null, lip = -Infinity;
    for (let i = 0; i < n; i++) {
      const r = this._rects[i];
      if (r.type === T.PLANK) continue;
      hit = hit || { x0: r.x0, x1: r.x1 };
      hit.x0 = Math.min(hit.x0, r.x0); hit.x1 = Math.max(hit.x1, r.x1);
      lip = Math.max(lip, s.g > 0 ? r.y1 - (s.y - b.hh) : (s.y + b.hh) - r.y0);
    }
    if (!hit) return;
    // Catching a ledge by the toes counts as landing on it.
    if (lip < 0.24 && s.vy * s.g <= 3) {
      const y = s.y + s.g * (lip + EPS);
      if (this.free(s.x, y, b.hw, b.hh)) { s.y = y; if (s.vy * s.g < 0) s.vy = 0; return; }
    }
    if (s.vx > 0 || (s.vx === 0 && s.x < (hit.x0 + hit.x1) / 2)) s.x = hit.x0 - b.hw - EPS;
    else s.x = hit.x1 + b.hw + EPS;
    s.vx = 0;
  }

  /** @returns {boolean} true when this step ended standing on something */
  /**
   * Is there a boss catching its breath right under this plank? Then the plank is
   * no shelter: a slam goes through it, and so does any real fall if there is no
   * room between the plank and the boss's head.
   */
  _breather(top) {
    const s = this.s, b = s.boss;
    if (!b?.open || b.reel > 0 || !s.big || s.g < 0) return false;
    const spec = this.level.boss, gap = top - b.y - spec.h;
    return gap > 0 && gap < 3.5 && Math.abs(s.x - b.x) < BIG.hw + spec.hw - 0.2 && (s.slam || (s.vy < -3 && gap < 0.6));
  }

  _moveY(b) {
    const s = this.s;
    const oldFeet = s.y - s.g * b.hh;
    s.y += s.vy * DT;
    const down = s.vy * s.g <= 0;
    let n = this._query(s.x - b.hw, s.y - b.hh, s.x + b.hw, s.y + b.hh);
    if (!n) return false;

    if (down) {
      let top = -Infinity, best = null;
      for (let i = 0; i < n; i++) {
        const r = this._rects[i];
        const surf = s.g > 0 ? r.y1 : -r.y0;
        // A plank only catches feet that were above it.
        if (r.type === T.PLANK && (oldFeet * s.g < surf - 0.02 || this._breather(surf))) continue;
        // Slams go straight through anything that can break.
        if (s.slam && (r.type === T.CRACK || r.type === T.PAPER)) { this._break(r.cell); continue; }
        if (surf > top || (surf === top && best && best.type === T.SPRING)) {
          top = surf; best = { type: r.type, mover: r.mover, cell: r.cell };
        }
      }
      if (!best) return false;
      const y = s.g > 0 ? top + b.hh + EPS : -top - b.hh - EPS;
      const speed = -s.vy * s.g;
      s.y = y;
      if (best.type === T.SPRING && speed > 0.5) {
        s.vy = (s.slam ? SPRING_SLAM : s.big ? SPRING_BIG : SPRING_SMALL) * s.g;
        this.emit('spring', { x: (best.cell % this.w) + 0.5, y: (best.cell / this.w | 0) + 0.4, cell: best.cell, hard: s.slam });
        s.slam = false; s.charge = true; s.cut = false;
        return false;
      }
      if (best.type === T.DRUM && speed > 0.5) {
        // In time, it throws you for two beats: you land in time again. Out of
        // time it is one and a half, which puts you right for the next one.
        const beats = this.beat, off = Math.abs(beats - Math.round(beats)) * (60 / this.level.bpm);
        const good = off < ON_BEAT, k = s.big ? BIG : SMALL;
        const air = ((good ? 2 : 1.5) * 60) / this.level.bpm;
        let v = air / (1 / k.rise + 1 / Math.sqrt(k.rise * k.fall));
        if (s.slam) v += 3;
        s.vy = Math.min(23, v) * s.g;
        this.emit('drum', { x: (best.cell % this.w) + 0.5, y: ((best.cell / this.w) | 0) + 0.5, cell: best.cell, good, hard: s.slam });
        s.slam = false; s.charge = true; s.cut = false;
        return false;
      }
      if (s.slam && best.mover >= 0 && this.movers[best.mover].creature) {
        // It does not mind being stood on. It does mind that.
        s.vy = SPRING_BIG * s.g;
        s.slam = false; s.charge = true; s.cut = false;
        this.emit('huff', { x: s.x, y: s.y - s.g * b.hh, mover: best.mover });
        return false;
      }
      if (s.slam) {
        s.slam = false;
        s.boost = SLAM_WINDOW;
        this._shock(s.x, s.y - s.g * b.hh);
        this.emit('slamland', { x: s.x, y: s.y - s.g * b.hh });
      } else if (!s.ground && speed > 5) this.emit('land', { x: s.x, y: s.y - s.g * b.hh, speed });
      s.vy = 0;
      this._stand = best;
      return true;
    }

    // Rising: planks do not exist, and a clipped corner slides round.
    let bottom = Infinity, blocked = false;
    for (let i = 0; i < n; i++) {
      const r = this._rects[i];
      if (r.type === T.PLANK) continue;
      blocked = true;
      bottom = Math.min(bottom, s.g > 0 ? r.y0 : -r.y1);
    }
    if (!blocked) return false;
    for (let d = 0.06; d <= 0.3; d += 0.06) {
      if (s.vx >= -0.5 && this.free(s.x + d, s.y, b.hw, b.hh)) { s.x += d; return false; }
      if (s.vx <= 0.5 && this.free(s.x - d, s.y, b.hw, b.hh)) { s.x -= d; return false; }
    }
    s.y = s.g > 0 ? bottom - b.hh - EPS : -bottom + b.hh + EPS;
    if (s.vy * s.g > 6) this.emit('bump', { x: s.x, y: s.y + s.g * b.hh });
    s.vy = 0;
    return false;
  }

  /** What is underfoot, and what is at each shoulder. */
  _probe(b, landed) {
    const s = this.s;
    let stand = landed ? this._stand : null;
    if (!landed && s.vy * s.g <= 0.01) {
      const fy = s.y - s.g * SKIN;
      const n = this._query(s.x - b.hw, fy - b.hh, s.x + b.hw, fy + b.hh);
      const feet = (s.y - s.g * b.hh) * s.g;
      for (let i = 0; i < n; i++) {
        const r = this._rects[i];
        const surf = s.g > 0 ? r.y1 : -r.y0;
        if (surf > feet + 0.03) continue;
        if (r.type === T.SPRING || r.type === T.DRUM) continue;
        stand = { type: r.type, mover: r.mover, cell: r.cell };
      }
    }
    s.ground = !!stand;
    if (stand && stand.type === T.KEY) {
      const at = Math.floor(s.x);
      if (at !== s.key) { s.key = at; this.emit('key', { x: at, y: Math.floor(s.y - s.g * (b.hh + 0.2)) }); }
    } else if (stand) s.key = -1;
    s.mover = stand ? stand.mover : -1;
    if (s.ground) {
      s.fresh = 0;
      s.charge = true;
      s.slam = false;
      // Paper holds the light and gives way under the heavy.
      if (s.big) {
        const cy = Math.floor(s.y - s.g * (b.hh + 0.2));
        for (let cx = Math.floor(s.x - b.hw); cx <= Math.floor(s.x + b.hw); cx++) {
          if (this.tile(cx, cy) !== T.PAPER) continue;
          const i = this.slot[cy * this.w + cx];
          if (s.dyn[i] === 0) { s.dyn[i] = DT; this.emit('creak', { x: cx + 0.5, y: cy + 0.5, cell: cy * this.w + cx }); }
        }
      }
    }

    // Half over the edge still counts, one step back from it.
    if (stand && stand.mover < 0 && s.g > 0) for (const dx of [0, -b.hw, b.hw]) {
      if (!this.firm(s.x + dx, s.y - b.hh)) continue;
      this.footing.x = dx ? Math.floor(s.x + dx) + 0.5 : s.x; this.footing.y = s.y - b.hh;
      break;
    }
    if ((this.help?.safe || this.level.party > 1) && stand && stand.mover < 0 && s.g > 0 && (stand.type === T.SOLID || stand.type === T.KEY)) this.safeAt = { x: s.x, y: s.y };

    s.wall = 0;
    if (!s.ground) {
      for (const dir of [1, -1]) {
        const n = this._query(s.x + dir * SKIN - b.hw, s.y - b.hh * 0.6, s.x + dir * SKIN + b.hw, s.y + b.hh * 0.6);
        for (let i = 0; i < n; i++) {
          const t = this._rects[i].type;
          if (t !== T.PLANK && t !== T.SLICK && t !== T.SPRING && t !== T.DRUM) { s.wall = dir; break; }
        }
        if (s.wall) break;
      }
    }
  }

  /** Break a cracked block and every one joined to it. */
  _break(cell) {
    const s = this.s;
    const type = this.tiles[cell];
    if (type === T.PAPER) {
      s.dyn[this.slot[cell]] = -PAPER_REGROW;
      this.emit('tear', { x: (cell % this.w) + 0.5, y: ((cell / this.w) | 0) + 0.5, cell });
      return;
    }
    const stack = [cell];
    const cells = [];
    while (stack.length) {
      const c = stack.pop();
      const i = this.slot[c];
      if (i < 0 || this.tiles[c] !== T.CRACK || s.dyn[i] > 0) continue;
      s.dyn[i] = 1;
      cells.push(c);
      const cx = c % this.w;
      if (cx + 1 < this.w) stack.push(c + 1);
      if (cx > 0) stack.push(c - 1);
      stack.push(c + this.w, c - this.w);
    }
    if (cells.length) this.emit('break', { cells, x: s.x, y: s.y });
  }

  /** A slam's landing also shakes loose anything cracked beside it. */
  _shock(x, y) {
    for (let cy = Math.floor(y - 1); cy <= Math.floor(y + 1); cy++) {
      for (let cx = Math.floor(x - 1.4); cx <= Math.floor(x + 1.4); cx++) {
        if (this.tile(cx, cy) === T.CRACK) this._break(cy * this.w + cx);
      }
    }
  }

  // ---------------------------------------------------------- triggers

  _triggers() {
    const s = this.s;
    const b = s.big ? BIG : SMALL;
    const L = this.level;

    if (L.smashes.length) this._mist();
    // Fell out of the world, in whichever direction down is.
    if (s.y < -3 || s.y > this.h + 6) return this._die('fall');

    // Thorns. The box is smaller than the drawing: a graze is not a death.
    const x0 = s.x - b.hw + 0.06, x1 = s.x + b.hw - 0.06;
    const y0 = s.y - b.hh + 0.05, y1 = s.y + b.hh - 0.05;
    for (let cy = Math.floor(y0); cy <= Math.floor(y1); cy++) {
      for (let cx = Math.floor(x0); cx <= Math.floor(x1); cx++) {
        const t = this.tile(cx, cy);
        if (t === T.SHEATH ? this.on[this.level.chan[cy * this.w + cx] - 1] : !isThorn(t)) continue;
        if (t === T.PISTON && this._phase !== 1) continue;
        let tx0 = cx + 0.14, tx1 = cx + 0.86, ty0 = cy, ty1 = cy + 0.5;
        if (t === T.THORN_D) { ty0 = cy + 0.5; ty1 = cy + 1; }
        else if (t === T.THORN_L) { tx0 = cx + 0.5; tx1 = cx + 1; ty0 = cy + 0.14; ty1 = cy + 0.86; }
        else if (t === T.THORN_R) { tx0 = cx; tx1 = cx + 0.5; ty0 = cy + 0.14; ty1 = cy + 0.86; }
        if (x1 > tx0 && x0 < tx1 && y1 > ty0 && y0 < ty1) return this._die('thorn');
      }
    }
    for (const m of this.movers) {
      if (!m.hazard) continue;
      if (x1 > m.x - m.hw + 0.12 && x0 < m.x + m.hw - 0.12 && y1 > m.y - m.hh + 0.12 && y0 < m.y + m.hh - 0.12) {
        return this._die('ink');
      }
    }

    for (const k of s.walkers) {
      if (k.dead) continue;
      if (Math.abs(s.x - k.x) > b.hw + 0.34 || Math.abs(s.y - k.y) > b.hh + 0.3) continue;
      const above = (s.y - k.y) * s.g > 0.12 && s.vy * s.g < 0;
      if (s.big && (s.slam || above)) {
        k.dead = true;
        s.vy = (s.slam ? 17 : 13) * s.g;
        s.slam = false; s.charge = true; s.cut = false; s.ground = false;
        this.emit('squash', { x: k.x, y: k.y });
      } else return this._die('ink');
    }

    for (const k of s.shots) {
      const hit = k.kind === 'wave'
        ? Math.abs(s.x - k.x) < b.hw + 0.2 && s.y - b.hh < k.y + 0.3 && s.y + b.hh > k.y - 0.4
        : Math.abs(s.x - k.x) < b.hw + 0.14 && Math.abs(s.y - k.y) < b.hh + 0.14;
      if (hit) return this._die('ink');
    }
    if (s.boss && touchBoss(this, b)) return this._die('boss');

    for (let i = 0; i < L.notes.length; i++) {
      if (s.notes & (1 << i)) continue;
      const n = this.noteAt(i);
      if (!n || (n.at && this.tick < n.at)) continue;
      if (Math.abs(s.x - n.x) < b.hw + 0.42 && Math.abs(s.y - n.y) < b.hh + 0.5) {
        s.notes |= 1 << i;
        if (L.data.rope) s.fresh |= 1 << i;
        this.emit('note', { x: n.x, y: n.y, index: i, count: this.notesTaken, total: L.notes.length });
        if (this.open) this.emit('open', { x: L.exit.x, y: L.exit.y });
        if (s.boss) this._keepProgress();
      }
    }
    for (let i = 0; i < L.tune.length; i++) {
      if (s.tune[i]) continue;
      const n = L.tune[i];
      if (Math.abs(s.x - n.x) < b.hw + 0.34 && Math.abs(s.y - n.y) < b.hh + 0.4) {
        s.tune[i] = 1;
        let left = 0;
        for (const k of s.tune) if (!k) left++;
        this.emit('tune', { x: n.x, y: n.y, index: i, left });
      }
    }
    // Horns only have room for somebody small.
    if (!s.big && s.horn < 0 && s.hornCool <= 0) {
      for (let i = 0; i < L.horns.length; i++) {
        const h = L.horns[i];
        if (Math.abs(s.x - h.x) < 0.62 && Math.abs(s.y - h.y) < 0.62) {
          s.horn = i; s.hornT = 0; s.fly = 0; s.slam = false; s.rail = -1;
          this.emit('inhale', { x: h.x, y: h.y });
          break;
        }
      }
    }
    // A string catches feet coming down on it.
    if (s.rail < 0 && s.horn < 0 && s.railCool <= 0 && s.fly <= 0 && s.g > 0 && s.vy <= 0.5) {
      for (let i = 0; i < L.strings.length; i++) {
        const k = L.strings[i];
        if (s.x < k.x0 + 0.1 || s.x > k.x1 - 0.1) continue;
        const line = k.y0 + ((s.x - k.x0) / (k.x1 - k.x0)) * (k.y1 - k.y0), feet = s.y - b.hh;
        if (feet > line + 0.12 || feet < line - 0.34) continue;
        const lx = k.x1 - k.x0, ly = k.y1 - k.y0, len = Math.sqrt(lx * lx + ly * ly);
        s.rail = i;
        s.railV = (s.vx * lx + s.vy * ly * 0.5) / len;
        s.slam = false; s.cut = false;
        this.emit('string', { x: s.x, y: line });
        break;
      }
    }
    for (let i = 0; i < L.graces.length; i++) {
      if (s.graces & (1 << i)) continue;
      const n = L.graces[i];
      if (Math.abs(s.x - n.x) < b.hw + 0.38 && Math.abs(s.y - n.y) < b.hh + 0.4) {
        s.graces |= 1 << i;
        this.emit('grace', { x: n.x, y: n.y });
      }
    }
    for (let i = 0; i < L.shells.length; i++) {
      if (s.shells[i] > 0) continue;
      if (s.big && s.charge) continue;       // nothing to gain, so leave it there
      const o = L.shells[i];
      if (Math.abs(s.x - o.x) < b.hw + 0.42 && Math.abs(s.y - o.y) < b.hh + 0.42) {
        s.shells[i] = SHELL_REGROW;
        s.charge = true; s.slam = false;
        if (!s.big && this.free(s.x, s.y, BIG.hw, BIG.hh)) s.big = true;
        else if (!s.big && this.free(o.x, o.y, BIG.hw, BIG.hh)) { s.big = true; s.x = o.x; s.y = o.y; }
        s.vy = Math.max(s.vy * s.g, 5) * s.g;
        this.emit('shell', { x: o.x, y: o.y, index: i });
      }
    }
    if (s.flipCool <= 0) {
      for (const f of L.flips) {
        if (Math.abs(s.x - f.x) < b.hw + 0.36 && Math.abs(s.y - f.y) < b.hh + 0.36) {
          s.g = -s.g;
          s.flipCool = 0.45;
          s.vy *= 0.35; s.slam = false; s.ground = false; s.coyote = 0; s.charge = true;
          this.emit('flip', { x: f.x, y: f.y, g: s.g });
          break;
        }
      }
    }

    // Plates want weight.
    if (s.big && s.ground) {
      const t = this.tile(Math.floor(s.x), Math.floor(s.y - s.g * b.hh * 0.8));
      if (t === T.PLATE_A && !(s.doors & 1)) { s.doors |= 1; this.emit('plate', { x: s.x, y: s.y - b.hh, door: 1 }); }
      if (t === T.PLATE_B && !(s.doors & 2)) { s.doors |= 2; this.emit('plate', { x: s.x, y: s.y - b.hh, door: 2 }); }
    }

    for (let i = 0; i < L.bells.length; i++) {
      if (i === s.bell) continue;
      const c = L.bells[i];
      if (s.ground && Math.abs(s.x - c.x) < 0.7 && Math.abs(s.y - c.y) < 0.9 && i > s.bell) {
        s.bell = i;
        this.checkpoint = this._copy(s);
        Object.assign(this.checkpoint, { vx: 0, vy: 0, prev: 0, buf: 0, lock: 0, slam: false });
        this.checkpointIndex = i;
        this.emit('bell', { x: c.x, y: c.y, index: i });
      }
    }

    if (s.chase) this._chase();

    // Through, once all of Cubby is past the edge.
    if (s.x - b.hw > this.w && this.open) {
      s.won = true;
      this.emit('win', { x: s.x, y: s.y });
    }
  }

  /** The Hush: a front that follows you, and hurries if you get away from it. */
  _chase() {
    const s = this.s;
    const c = this.level.chase;
    if (!s.chase.on) {
      if (s.x > (c.trigger ?? 6)) { s.chase.on = true; this.emit('chase', {}); }
      return;
    }
    // In company it is after whoever is last.
    let last = s.x;
    for (const k of this.crowd) if (k.x < last) last = k.x;
    // A room that needs somebody to stand still slows it down, but it does not stop.
    const slow = this.level.duets.some((d) => !(this.solved & (1 << d.slot)) && s.chase.x > d.x0 - CREEP_FROM);
    const gap = s.x - s.chase.x;
    s.chase.x += (slow ? CREEP / this.level.party : c.speed + Math.max(0, last - s.chase.x - (c.leash ?? 13)) * 1.5) * DT;
    if (gap < 0.2 && !this.resting) this._die('hush');         // it goes by whoever is away
  }

  /** Each note won back from a boss stays won. The fight picks up from there. */
  _keepProgress() {
    const c = this._copy(this.s), home = this._fresh();
    for (const k of [...CARRIED, 'x', 'y', 'g', 'mover', 'flipCool', 'ghostBeat']) c[k] = home[k];
    c.boss = bossAtHome(this.level.boss, c.boss.hits);
    c.shots = [];
    this.checkpoint = c;
  }

  _die(cause) {
    const s = this.s;
    if (s.dead > 0) return;
    if (this.help?.safe || this.shield > 0) { this._rescue(cause); return; }
    s.dead = DEATH_TIME;
    s.deaths++;
    this.emit('die', { x: s.x, y: s.y, cause });
  }

  /** With a helping hand, nothing hurts. A fall ends where you last stood. */
  _rescue(cause) {
    const s = this.s;
    if (cause === 'hush') { s.chase.x = s.x - 2.5; return; }
    if (cause !== 'fall' && cause !== 'crush') return;
    const p = this.safeAt || { x: this.level.spawn.x, y: this.level.spawn.y };
    s.x = p.x; s.y = p.y + 0.3; s.vx = 0; s.vy = 0; s.g = 1; s.slam = false; s.horn = -1; s.rail = -1; s.fly = 0;
    this.emit('rescue', { x: s.x, y: s.y });
  }

  _respawn() {
    const deaths = this.s.deaths;
    if (this.level.data.rope) { this._backOnTheRope(); return; }
    this.s = this._copy(this.checkpoint);
    this.s.deaths = deaths;
    this.s.started = true;                // the clock does not wait twice
    if (this.s.chase && this.s.chase.on) this.s.chase.x = this.s.x - (this.level.chase.lead ?? 9);
    this.emit('spawn', { x: this.s.x, y: this.s.y });
  }

  /** Is there a ledge right here, on that side, that somebody being pulled up could get over? */
  _scramble(b, side) {
    const { x, y } = this.s;
    if (this.free(x + side * 0.12, y, b.hw, b.hh)) return false;
    for (const up of [0.3, 0.65, 1]) if (this.free(x + side * 0.5, y + up, b.hw, b.hh)) return this.free(x, y + up, b.hw, b.hh);
    return false;
  }

  /** Tied together, nothing is lost once somebody has stood on firm ground with it. Back beside a friend who is standing, or at the last bell. */
  _backOnTheRope() {
    const s = this.s, bell = this.level.bells[s.bell], home = bell ? { x: bell.x, y: bell.y - 0.5 } : { x: this.level.spawn.x, y: this.level.entry.y };
    const at = [this.refuge, home].find((k) => k && this.free(k.x, k.y + SMALL.hh + 0.03, SMALL.hw, SMALL.hh)) || home;
    const b = this.free(at.x, at.y + BIG.hh + 0.03, BIG.hw, BIG.hh) ? BIG : SMALL, fresh = this._fresh();
    s.notes &= ~s.fresh; s.fresh = 0;
    for (const k of [...CARRIED, 'g', 'mover', 'flipCool', 'ghostBeat', 'ghostCh', 'horn', 'rail', 'fly', 'reel', 'idle', 'dead']) s[k] = fresh[k];
    Object.assign(s, { x: at.x, y: at.y + b.hh + 0.03, big: b === BIG, vy: at === home ? 0 : 6, started: true });
    this.shield = Math.max(this.shield, 1.2);
    this.emit('spawn', { x: s.x, y: s.y });
  }

  /** A bell somebody else has reached. */
  hearBell(i) {
    const s = this.s, c = this.level.bells[i];
    if (!c || i <= s.bell) return;
    s.bell = i;
    this.emit('bell', { x: c.x, y: c.y, index: i });
  }
}

/** Shapes that differ from a full cell, for the renderer. */
export const SPRING_HEIGHT = 0.4;
