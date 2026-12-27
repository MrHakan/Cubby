/**
 * The stage: turns a running simulation into a picture.
 *
 * Up to three levels stand on it side by side: the one being played, the one
 * Cubby came from, and the one the road leads to. The current level is always
 * at the origin. When Cubby walks out of it everything shifts over by one, in
 * a single frame and without a pixel moving.
 *
 * It owns the camera, the paint, the particles and every moving block. It
 * reads the worlds and listens to their events; it never changes them.
 */
import { T } from '../sim/level.js';
import { BIG, SMALL, DT } from '../sim/world.js';
import { LASTS, drawEmote, framed } from './emotes.js';
import { LENGTH, lie } from '../sim/rope.js';
import { Batch } from './batch.js';
import { CubbyView, COATS, SPARE, frame } from './cubby.js';
import { t } from '../core/i18n.js';
import { Cast } from './cast.js';
import { buildDiorama } from './diorama.js';
import { THEMES, KEY, rainbow } from './themes.js';
import { keycap, lesson, shine } from './lessons.js';
import { rgb, clamp, damp, lerp, smooth, mixc, scalec } from './math.js';

const FOV = (25 * Math.PI) / 180;
const MAX_PARTICLES = 640;
const CHANGE = 3.9;                 // seconds for a level to rearrange itself
const REVEAL = 3.2;                 // and for a hidden course to come into the light

/** Which paint each note releases, by how many notes the level has. */
const RELEASE = {
  1: [[1, 2, 3, 0]],
  2: [[1, 2], [3, 0]],
  3: [[1], [2, 3], [0]],
  4: [[1], [2], [3], [0]],
  5: [[1], [2], [3], [0], []],
  6: [[1], [2], [], [3], [0], []],
};

/** One level on the stage: its blocks, its paint, and everything mid-motion. */
class Place {
  constructor(stage, level, world, scenery) {
    this.stage = stage;
    this.level = level;
    this.theme = THEMES[level.world] || THEMES[0];
    this.x = 0; this.y = 0;
    this.lamps = scenery.lamps;
    this.scenery = scenery;
    this.block = new Batch(400);
    this.spike = new Batch(120);

    const r = stage.r, g = this.g = r.group();
    r.layer(g, 'far', 'block', scenery.far, { cast: false, sliced: true, wide: true });
    r.layer(g, 'near', 'block', scenery.near, { sliced: true });
    r.layer(g, 'thorns', 'spike', scenery.thorns, { sliced: true });
    r.setOcclusion(g, scenery.occ, level.w, level.h);
    const sink = level.data.sink;
    g.pit = sink ? [14 - sink, -sink, 0, 0] : [this.theme.pit[0], this.theme.pit[1], 0, 0];
    g.carry = [3, Math.max(4, level.entry.len - 5), 0];

    this.sky = new Float32Array(3);
    this.paintOn = [false, false, false, false];     // 0 sky, 1..3 groups
    this._index();
    this._labels();
    this.wall = 1;                                   // blocks behind the way in
    this.world = world;
    this.cast = new Cast(this);
    this.reset(world);
  }

  /** Back to how the level is found. */
  reset(world) {
    this.world = world;
    this.cast.reset();
    this.spr = new Map();
    this.swing = this.level.bells.map(() => 0);
    this.fade = new Float32Array(world.dynCells.length);
    this.doorT = [0, 0];
    this.struck = new Map();                         // keys and drums, still ringing
    this.ring = this.level.strings.map(() => ({ t: 0, x: 0 }));
    this.blow = this.level.horns.map(() => 0);
    this.lent = Float32Array.from(world.on);         // gates and bridges, part way there
    this.sunkIn = this.level.holds.map(() => 0);
    this.seeing = 0;                                 // seconds since we put on a talisman
    this.told = world.broken ? 99 : -1;              // and since a spell was broken, for whoever was there
    this.from = this.level.smashes[0] || null;
    this.swapT = world.swapPhase();
    this.sunk = 0;                                   // blocks in front of the way out
    this.paintOn.fill(false);
    this.g.paint.fill(0);
    this.sky.fill(0);
  }

  /** Show what lies past an end that has no neighbour. */
  edge(side) {
    const p = this.scenery[side];
    this.stage.r.layer(this.g, `${side}Far`, 'block', p.far, { cast: false, sliced: true, wide: true });
    this.stage.r.layer(this.g, `${side}Near`, 'block', p.near, { sliced: true });
  }

  /** Stand this level at an offset from the current one. */
  at(x, y) { this.x = this.g.x = x; this.y = this.g.y = y; }

  /** Line up with the level whose way out leads here. */
  follow(from) {
    const drop = from.level.exit.y - this.level.entry.y;
    this.at(from.x + from.level.w, from.y + drop);
    this.g.pit[2] = drop;
    this.g.pit[3] = this.level.entry.len;
  }

  release() {
    this.stage.r.release(this.g);
    for (const l of this.labels) l.el.remove();
  }

  paintOf(g) { return g === 0 ? this.sky : this.g.paint.subarray((g - 1) * 3, g * 3); }

  paintAll(on = true) {
    this.paintOn.fill(on);
    for (let g = 0; g < 4; g++) this.paintOf(g)[2] = on ? 500 : 0;
  }

  spread(dt) {
    for (let g = 0; g < 4; g++) {
      const o = this.paintOf(g);
      if (this.paintOn[g]) o[2] = Math.min(600, o[2] + (13 + o[2] * 1.5) * dt);
      else if (o[2] > 0) { o[2] = Math.min(o[2], 34); o[2] = Math.max(0, o[2] - 70 * dt); }
    }
  }

  /** Cells with moving parts, gathered once. */
  _index() {
    const { level } = this;
    const pickCells = (...types) => {
      const out = [];
      level.tiles.forEach((t, i) => { if (types.includes(t)) out.push({ x: i % level.w, y: (i / level.w) | 0, t, i }); });
      return out;
    };
    this.cells = {
      swap: pickCells(T.BEAT_A, T.BEAT_B),
      piston: pickCells(T.PISTON),
      spring: pickCells(T.SPRING),
      plate: pickCells(T.PLATE_A, T.PLATE_B),
      door: pickCells(T.DOOR_A, T.DOOR_B),
      wind: pickCells(T.WIND_U, T.WIND_R, T.WIND_L),
      key: pickCells(T.KEY),
      drum: pickCells(T.DRUM),
      held: pickCells(T.GATE, T.BRIDGE, T.SHEATH).filter((c) => !level.veil?.[c.i]),
      veiled: pickCells(T.BRIDGE).filter((c) => level.veil?.[c.i]),
    };
    // Where the mist lies: over every column between the islands.
    this.mist = level.duets.filter((d) => d.veil).flatMap((d) => {
      const out = [];
      for (let x = d.x0; x < d.x1; x++) if (![T.SOLID, T.SLICK].includes(level.tiles[(d.y - 3) * level.w + x])) out.push({ x, y: d.y });
      return out;
    });
  }

  _labels() {
    this.labels = this.level.signs.map((g) => {
      const el = document.createElement('div');
      el.className = 'sign';
      this.stage.host.append(el);
      // What is acted out stands clear of whoever reads it, however low the sign was put.
      let floor = Math.floor(g.y);
      while (floor > 0 && !this.level.tiles[(floor - 1) * this.level.w + Math.floor(g.x)]) floor--;
      return { ...g, el, show: 0, of: this.level.data.id, over: Math.max(g.y - 1, floor + 2) };
    });
  }
}

/** Everything about the light, part way from one place to the next. */
function blend(a, b, t) {
  if (t <= 0 || a === b) return a;
  if (t >= 1) return b;
  const out = { ...b };
  for (const k of ['sunCol', 'ambUp', 'ambDown', 'sky', 'glowCol', 'primer', 'primerSky', 'edge', 'fog']) {
    out[k] = Float32Array.from(b[k], (v, i) => lerp(a[k][i], v, t));
  }
  for (const k of ['sunDir', 'glowDir']) {
    const v = [0, 1, 2].map((i) => lerp(a[k][i], b[k][i], t)), l = Math.hypot(...v);
    out[k] = v.map((c) => c / l);
  }
  for (const k of ['bloom', 'vignette', 'exposure', 'stars', 'night']) out[k] = lerp(a[k] || 0, b[k] || 0, t);
  return out;
}

export class Stage {
  constructor(renderer, labelHost) {
    this.r = renderer;
    this.host = labelHost;
    this.fine = new Batch(80);
    this.fx = new Batch(700);
    this.front = renderer.group();      // Cubby and the particles
    this.cubby = new CubbyView();
    this.saying = new Map();
    this.company = new Map();           // the others: id -> { view, coat, was }
    this.ropes = new Map();             // ropes, and how each of them hangs: id -> { sag, v, tight }
    this.gates = new Map();             // portals, and how open each one is
    this.setCoat('blue');
    this.friends = ['#fff0dc', '#ff9a3d', '#8fce6d', '#5c7cff', '#9883ea', '#c79bff'].map(rgb);
    this.morph = null;                  // a change of layout under way
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({ life: 0 }));
    this.cursor = 0;
    this.time = 0;
    this.shakeOn = true;
    this.calm = false;                  // reduced motion
    this.cam = { x: 0, y: 0, lx: 0, ly: 0, zoom: 1, shake: 0, viewH: 0, min: -Infinity };
    /** The current level, its neighbours, and nothing else. */
    this.cur = this.back = this.next = null;
    this.view = {
      eye: [0, 0, 0], at: [0, 0], fov: FOV, theme: null, dist: 30, viewH: 15, time: 0,
      skyPaint: new Float32Array(3), skyBack: [0, 0, 0, 0], origin: [0, 0], lightN: 0, ripple: [0, 0, 0, 0], hush: [0, 0, 0, 0],
    };
  }

  setCoat(id) {
    const c = COATS.find((k) => k.id === id) || COATS[0];
    this.coat = c;
    this.cubby.setCoat(this._cloth(c));
    for (const v of this.company.values()) v.coat = null;
  }

  _cloth(c) { return { body: rgb(c.body), small: rgb(c.small), belly: rgb(c.belly), ears: c.ears ? rgb(c.ears) : null, plain: !!c.plain }; }

  /** What somebody else wears here. Never the same as you, or as anybody else in sight. */
  coatOf(f) {
    let v = this.company.get(f.id);
    if (!v) this.company.set(f.id, v = { view: new CubbyView(), coat: null, was: null });
    const own = COATS[f.coat];
    if (!v.coat || v.own !== own) {
      const taken = [this.coat, ...[...this.company.values()].filter((k) => k !== v).map((k) => k.coat)];
      v.own = own;
      v.coat = [own, ...SPARE].find((c) => !taken.includes(c)) || SPARE[0];
      v.view.setCoat(this._cloth(v.coat));
    }
    return v.coat;
  }

  // --------------------------------------------------------------- staging

  /** Clear the stage and set up one level. */
  begin(level, world, scenery = buildDiorama(level)) {
    this._settled();
    for (const p of [this.cur, this.back, this.next]) p?.release();
    this.back = this.next = null;
    this._alone();
    this.cur = new Place(this, level, world, scenery);
    this.cur.edge('left');
    this.view.origin = [0, 0];
    this.relabel();
    this._settle(world);
  }

  /** Same level, from the top. The neighbours stay where they are. */
  restart(world) {
    this._alone();
    this.cur.reset(world);
    this._settle(world);
  }

  /** Whoever we were by turns, from here on we are ourselves again. */
  _alone() { if (this.company.delete('twin')) this.cubby.setCoat(this._cloth(this.coat)); }

  _settle(world) {
    const s = world.s, c = this.cam;
    this.cubby.reset(s);
    this.gust = 0;
    this.ripple = 0;
    this.rippleAt = [0, 0];
    this.winT = 0;
    for (const p of this.particles) p.life = 0;
    c.lx = 2; c.ly = 0; c.shake = 0; c.viewH = 0;
    c.zoom = this.calm ? 1 : 0.82;
    c.min = -Infinity;
    this._camera(0, s, s.x, s.y, true);
  }

  /** Put up the level at the end of the road. */
  attach(level, world, scenery = buildDiorama(level)) {
    this.next?.release();
    this.next = new Place(this, level, world, scenery);
    this.next.follow(this.cur);
    this.next.wall = 0;                              // it rises once Cubby is through
    this.relabel();
  }

  /** There is nothing after this one. */
  close() { this.cur.edge('right'); }

  /** Cubby has walked out of one level and into the next. */
  advance() {
    this._settled();
    this.back?.release();
    const from = this.back = this.cur, to = this.cur = this.next;
    this.next = null;
    const dx = to.x - from.x, dy = to.y - from.y;
    from.at(-dx, -dy);
    to.at(0, 0);
    to.wall = 0;
    const c = this.cam;
    c.x -= dx; c.y -= dy;
    c.min = c.x;
    this.rippleAt[0] -= dx; this.rippleAt[1] -= dy;
    this.view.origin[0] += dx; this.view.origin[1] += dy;
    for (const p of this.particles) { p.x -= dx; p.y -= dy; if (p.home) p.life = 0; }
    this.winT = 0;
    this.shake(0.22);
    const y = to.level.entry.y;
    for (let i = 0; i < 3; i++) this.puff(-0.5 - i * 0.5, y, 6, 1, 0, 4);
  }

  /**
   * The same level in another layout, for another number of players. Both stand
   * where Cubby is, and a wave goes out from him: whatever it reaches lets go of
   * the old one and comes down as the new.
   */
  rebuild(level, world, scenery, dx) {
    this._settled();
    const old = this.cur, p = new Place(this, level, world, scenery), s = world.s, c = this.cam;
    p.wall = old.wall;
    p.paintOn = [...old.paintOn];
    for (let g = 0; g < 4; g++) { const a = old.paintOf(g), b = p.paintOf(g); b[0] = a[0] + dx; b[1] = a[1]; b[2] = a[2]; }
    p.g.carry[2] = old.g.carry[2];
    p.swing = p.swing.map((v, i) => old.swing[i] || 0);
    p.cast.adopt(old.cast);
    // The board over the road stays up: the road is the same in every layout.
    for (const l of old.labels) if (l.board) p.labels.push(l); else l.el.remove();
    old.labels = [];
    this.cur = p;
    if (!this.back) p.edge('left');
    if (this.next) this.next.follow(p); else p.edge('right');
    // Everything near Cubby has moved by dx, and must look as if it had not.
    old.at(dx, 0);
    c.x += dx; if (c.min > -1e6) c.min = Math.min(c.min, c.x);
    this.view.origin[0] -= dx;
    this.rippleAt[0] += dx;
    for (const q of this.particles) { q.x += dx; if (q.home && !q.home.big) q.life = 0; }
    for (const g of this.gates.values()) g.place = p;
    for (const v of this.company.values()) v.was = null;
    this.morph = { t: 0, x: s.x, y: s.y, old, dx };
    this.relabel();
    this.cubby.flash = 1; this.cubby.kick(8); if (!this.calm) this.cubby.spin = Math.PI * 2;
    this.shake(0.6);
    this.ripple = 1; this.rippleAt = [s.x, s.y];
    this._morph(0);
  }

  /** One frame of the change. */
  _morph(dt) {
    const m = this.morph;
    if (!m) return;
    m.t += dt;
    // It starts slowly enough to see, and then it is everywhere.
    const r = m.t * 11 + m.t * m.t * 9, kind = this.calm ? 2 : 1, y = m.y;
    this.cur.g.morph = [m.x, y, r, kind];
    m.old.g.morph = [m.x - m.dx, y, r, -kind];
    if (this.next) this.next.g.morph = [m.x - this.next.x, y - this.next.y, r, kind];
    if (this.back) this.back.g.morph = [0, 0, 0, 0];
    // Sparks along the front of it.
    if (dt > 0 && r < this.view.viewH * this.r.aspect) {
      const cols = [KEY.note, KEY.white, KEY.cubbySmall, KEY.grace, KEY.gateGlow];
      for (let i = 0; i < (this.calm ? 2 : 9); i++) {
        const p = this._p(), a = Math.random() * 6.283, q = Math.max(0, r - 6);
        p.x = m.x + Math.cos(a) * q; p.y = m.y + Math.sin(a) * q; p.z = 0.6 + Math.random();
        p.vx = Math.cos(a) * 9; p.vy = Math.sin(a) * 9 + 3; p.max = p.life = 0.5 + Math.random() * 0.5; p.size = 0.06 + Math.random() * 0.1;
        p.col = cols[i % cols.length]; p.glow = 1.4; p.grav = 7; p.drag = 1.4;
      }
    }
    if (m.t > CHANGE) this._settled();
  }

  /** The change is over: the old layout can go. */
  _settled() {
    if (!this.morph) return;
    this.morph.old.release();
    this.morph = null;
    for (const p of [this.cur, this.next]) if (p) p.g.morph = [0, 0, 0, 0];
  }

  /** Hang something in the current level, to be read in passing. */
  post(x, y, el) {
    el.classList.add('sign');
    this.host.append(el);
    this.cur.labels.push({ x, y, el, show: 0, fixed: true, board: true });
  }

  /** Put the words in somebody's bubble, in the language of the moment. */
  speak(l) {
    const b = document.createElement('b');
    b.textContent = t(l.name);
    l.el.replaceChildren(...(l.name ? [b] : []), t(l.line));
  }

  /** Signs name the buttons you are actually using. */
  relabel(names = this.names || { move: '← →', jump: 'Space', shift: 'Shift' }) {
    this.names = names;
    for (const l of [this.cur, this.back, this.next].flatMap((p) => p?.labels || [])) {
      if (l.line) this.speak(l);
      if (l.fixed) continue;
      const shown = l.lesson = lesson(l.text, names, !!this.known?.(l.of));
      l.el.classList.toggle('lesson', !!shown);
      l.asked = 0;
      if (shown) { shown.run(!!l.on); l.el.replaceChildren(...shown.nodes); continue; }
      l.el.replaceChildren(...t(l.text).split(/(\{\w+\})/).filter(Boolean).map((part) => {
        const m = part.match(/^\{(\w+)\}$/);
        if (!m) return document.createTextNode(part);
        return keycap(m[1], names);
      }));
    }
  }

  // ---------------------------------------------------------------- events

  handle(events, world) {
    const s = world.s;
    for (const e of events) {
      switch (e.type) {
        case 'jump': this.cubby.kick(5); this.puff(e.x, e.y, 5, s.g); break;
        case 'slamjump': this.cubby.kick(9); this.puff(e.x, e.y, 14, s.g); this.shake(0.18); this.ringOut(e.x, e.y, KEY.cubbySmall, 14, 7); break;
        case 'walljump': this.cubby.kick(4); this.puff(e.x, e.y, 5, 0, -e.dir); break;
        case 'land': this.cubby.kick(-Math.min(7, e.speed * 0.42)); this.puff(e.x, e.y, Math.min(12, e.speed * 0.6), s.g); break;
        case 'slamland': this.cubby.kick(-9); this.puff(e.x, e.y, 20, s.g, 0, 8); this.shake(0.42); break;
        case 'slam': this.cubby.flash = 0.5; this.shellIn(s); break;
        case 'grow': this.cubby.kick(5); this.shellIn(s); break;
        case 'tuck': this.cubby.kick(-4); this.shed(e.x, e.y, 0, s.g, 0.5); break;
        case 'pop':
          this.shed(e.x, e.y, e.dir, s.g, 1);
          this.cubby.flash = 1; this.cubby.kick(6);
          this.cubby.spin = e.dir ? e.dir * Math.PI * 2 : 0;
          this.shake(0.16);
          break;
        case 'bonk': this.cubby.kick(3); this.shake(0.08); break;
        case 'bump': this.cubby.kick(-3); break;
        case 'spring': this.cur.spr.set(e.cell, 1); this.cubby.kick(8); this.ringOut(e.x, e.y, KEY.spring, e.hard ? 18 : 10, e.hard ? 9 : 6); if (e.hard) this.shake(0.25); break;
        case 'note': this._note(e, world); break;
        case 'open': this.shake(0.3); break;
        case 'grace': this.burst(e.x, e.y, 26, 8, [KEY.grace, KEY.white], { glow: 1 }); this.shake(0.15); this.cubby.flash = 1; break;
        case 'break':
          for (const c of e.cells) this.rubble((c % world.w) + 0.5, ((c / world.w) | 0) + 0.5, 6);
          this.shake(0.3 + Math.min(0.3, e.cells.length * 0.03));
          break;
        case 'tear': this.burst(e.x, e.y, 8, 3.5, [KEY.paper, KEY.paperTrim], { flat: true, grav: 3 }); break;
        case 'regrow': this.ringOut(e.x, e.y, KEY.paper, 6, 2); break;
        case 'squash': this.burst(e.x, e.y, 18, 8, [KEY.ink], { ink: 1 }); this.shake(0.3); this.cubby.kick(7); break;
        case 'shell': this.shellIn(s); this.cubby.flash = 1; this.ringOut(e.x, e.y, KEY.cubbySmall, 16, 6); break;
        case 'flip': this.ringOut(e.x, e.y, KEY.flip, 22, 8); this.shake(0.2); this.cubby.kick(6); break;
        case 'plate': this.shake(0.25); this.ringOut(e.x, e.y, e.door === 1 ? KEY.plate : KEY.plate2, 14, 6); break;
        case 'bell': this.cur.swing[e.index] = 1; this.ringOut(e.x, e.y + 0.7, KEY.brass, 18, 6); break;
        case 'chase': this.shake(0.8); break;
        case 'die':
          this.burst(e.x, e.y, 26, 9, [this.cubby.coat.body, this.cubby.coat.small, this.cubby.coat.belly], {});
          this.burst(e.x, e.y, 10, 5, [KEY.ink], { ink: 1 });
          this.shake(0.55);
          break;
        case 'key': this.cur.struck.set(e.y * world.w + e.x, 1); break;
        case 'drum':
          this.cur.struck.set(e.cell, e.good ? 1.6 : 1); this.cubby.kick(e.good ? 10 : 6);
          this.ringOut(e.x, e.y, e.good ? KEY.note : KEY.white, e.good ? 22 : 8, e.good ? 9 : 5);
          if (e.good) this.shake(0.16);
          break;
        case 'inhale': this.cur.blow[world.s.horn] = 0.2; this.cubby.kick(-6); this.puff(e.x, e.y, 6, 0, 1); break;
        case 'toot': {
          const i = world.level.horns.findIndex((k) => k.x === e.x && k.y === e.y);
          this.cur.blow[i] = 1; this.cubby.spin = -Math.sign(e.dx || 1) * Math.PI * 2; this.shake(0.3);
          this.burst(e.x + e.dx, e.y + e.dy, 18, 9, [KEY.note, KEY.white, KEY.gold], { glow: 0.6, grav: 6 });
          break;
        }
        case 'string': this.cubby.kick(-5); this.ringOut(e.x, e.y, KEY.gold, 8, 4); break;
        case 'pluck': { const k = this.cur.ring[world.s.rail]; if (k) { k.t = 1; k.x = e.x; } break; }
        case 'tune': this.burst(e.x, e.y, 6, 4, [KEY.gold, KEY.white], { glow: 1.2, grav: 4 }); break;
        case 'rescue': this.ringOut(e.x, e.y, KEY.cubbySmall, 16, 6); this.cubby.reset(s); this.shellIn(s); break;
        case 'leap': {
          this.cubby.kick(10); this.puff(e.x, e.y, 10, 1); this.ringOut(e.x, e.y, KEY.cubbySmall, 14, 7); this.shake(0.14);
          this.company.get(e.id)?.view.kick(-10);
          break;
        }
        case 'taut': this.cubby.kick(-3); break;
        case 'solved': this.ringOut(e.x, e.y, KEY.note, 26, 11); this.shake(0.3); break;
        case 'wear':
          this.cur.seeing = 0;
          this.cubby.flash = 1; this.cubby.kick(-7); this.shake(0.3);
          this.ringOut(e.x, e.y + 0.6, KEY.sight[e.eye], 30, 9); this.burst(e.x, e.y + 0.6, 26, 6, [KEY.sight[e.eye], KEY.white], { glow: 1.3, grav: -3 });
          this.ripple = 1; this.rippleAt = [e.x, e.y];
          break;
        case 'unwear': this.cubby.kick(8); this.ringOut(e.x, e.y, KEY.sight[e.eye], 16, 6); this.homing = this.watched && { t: 0.3, ...this.watched }; break;
        case 'mist': this.burst(e.x, e.y, 22, 6, [KEY.mist, KEY.white], { grav: -4 }); break;
        case 'back': this.cubby.reset(s); this.cubby.flash = 1; this.shellIn(s); this.ringOut(e.x, e.y, KEY.mist, 18, 6); break;
        case 'uncurse': this._uncurse(e, world); break;
        case 'huff': this.cubby.kick(9); this.ringOut(e.x, e.y, KEY.white, 12, 6); this.shake(0.15); break;
        case 'spit': this.ringOut(e.x, e.y, KEY.flip, 8, 4); break;
        case 'splat': this.burst(e.x, e.y, 5, 4, [KEY.ink], { ink: 1 }); break;
        case 'roar': this.shake(0.7); this.ringOut(e.x, e.y + 1.5, KEY.flip, 30, 13); break;
        case 'bossjump': this.shake(0.2); this.puff(e.x, e.y, 16, 1, 0, 5); break;
        case 'bossland': this.shake(0.55); this.puff(e.x, e.y, 34, 1, 0, 9); break;
        case 'bossdash': this.shake(0.2); this.puff(e.x, e.y, 14, 1, 0, 5); break;
        case 'bossbump': this.shake(0.5); this.burst(e.x, e.y, 12, 7, [KEY.idle, KEY.white]); break;
        case 'bossstep': this.shake(0.16); this.puff(e.x, e.y, 9, 1, 0, 4); break;
        case 'peck': this.shake(0.5); this.puff(e.x, e.y, 18, 1, 0, 6); this.burst(e.x, e.y + 0.2, 12, 7, [KEY.idle, KEY.white]); break;
        case 'windup': this.ringOut(e.x, e.y, KEY.note, 8 + e.n * 3, 5 + e.n); this.shake(0.08 * e.n); break;
        case 'topple': this.shake(0.35); this.burst(e.x, e.y + 2, 20, 7, [KEY.white, KEY.ink], { grav: 6 }); break;
        case 'unstuck': this.shake(0.15); this.puff(e.x, e.y, 10, 1, 0, 4); this.burst(e.x, e.y + 1, 8, 5, [KEY.white], { grav: 4 }); break;
        case 'clank': this.cubby.kick(8); this.ringOut(e.x, e.y, KEY.flip, 10, 6); break;
        case 'bosshit':
          this.cur.cast.boss.flash = 1.2; this.cubby.kick(9); this.shake(0.7);
          this.burst(e.x, e.y - 0.6, 34, 11, [KEY.ink], { ink: 1 }); this.ringOut(e.x, e.y, KEY.note, 26, 12);
          break;
        case 'freed': this.shake(0.4); this.burst(e.x, e.y + 1.4, 46, 12, [KEY.note, KEY.grace, KEY.gateGlow, KEY.cubbySmall, KEY.white], { glow: 0.6 }); this.burst(e.x, e.y + 1.4, 26, 9, [KEY.ink], { ink: 1 }); break;
        case 'spawn': this.cubby.reset(s); this.cubby.kick(8); this.shellIn(s); this._repaint(world); break;
        case 'win': this.burst(e.x, e.y + 0.8, 40, 11, [KEY.note, KEY.grace, KEY.gateGlow, KEY.cubbySmall, KEY.white], { glow: 0.5 }); break;
        default: break;
      }
    }
  }

  _note(e, world) {
    const steps = RELEASE[world.notesTotal] || RELEASE[5];
    for (const g of steps[Math.min(e.count, steps.length) - 1] || []) this._release(g, e.x, e.y);
    // However many notes there are, the last one finishes the picture.
    if (e.count === e.total) for (let g = 0; g < 4; g++) if (!this.cur.paintOn[g]) this._release(g, e.x, e.y);
    this.burst(e.x, e.y, 24, 8, [KEY.note, KEY.white, KEY.note], { glow: 1.4 });
    this.ringOut(e.x, e.y, KEY.note, 20, 10);
    this.ripple = 1; this.rippleAt = [e.x, e.y];
    this.shake(0.2);
    this.cubby.flash = 1;
  }

  _release(g, x, y) {
    if (this.cur.paintOn[g]) return;
    this.cur.paintOn[g] = true;
    const o = this.cur.paintOf(g);
    o[0] = x; o[1] = y; o[2] = 0.5;
  }

  /** After a respawn some notes may be out in the world again. */
  _repaint(world) {
    const steps = RELEASE[world.notesTotal] || RELEASE[5];
    const have = new Set();
    for (let k = 0; k < world.notesTaken; k++) for (const g of steps[k] || []) have.add(g);
    for (let g = 0; g < 4; g++) this.cur.paintOn[g] = have.has(g) || world.open;
  }

  /** Everything in colour, at once. For the title and for finished levels. */
  paintAll(on = true) { this.cur.paintAll(on); }

  /** The last level is done: stay and celebrate. */
  cheer() { this.cubby.cheer = 9; }

  shake(k) { if (this.shakeOn && !this.calm) this.cam.shake = Math.min(1, this.cam.shake + k); }

  // ------------------------------------------------------------- particles

  _p() {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    p.z = 0; p.vz = 0; p.grav = 0; p.drag = 2.2; p.glow = 0; p.ink = 0; p.group = 0;
    p.rot = Math.random() * 3; p.spin = (Math.random() - 0.5) * 12; p.long = 0; p.flat = false; p.home = null;
    return p;
  }

  burst(x, y, n, speed, cols, { glow = 0, grav = 16, ink = 0, flat = false } = {}) {
    for (let i = 0; i < n; i++) {
      const p = this._p(), a = Math.random() * 6.283, v = speed * (0.3 + Math.random() * 0.8);
      p.x = x; p.y = y; p.z = (Math.random() - 0.3) * 0.6;
      p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v + speed * 0.25; p.vz = (Math.random() - 0.2) * speed * 0.5;
      p.max = p.life = 0.45 + Math.random() * 0.5; p.size = 0.05 + Math.random() * 0.1;
      p.col = cols[i % cols.length]; p.grav = grav; p.glow = glow; p.ink = ink; p.flat = flat;
    }
  }

  ringOut(x, y, col, n, speed) {
    for (let i = 0; i < n; i++) {
      const p = this._p(), a = (i / n) * 6.283;
      p.x = x + Math.cos(a) * 0.3; p.y = y + Math.sin(a) * 0.3; p.z = 0.2;
      p.vx = Math.cos(a) * speed; p.vy = Math.sin(a) * speed;
      p.max = p.life = 0.42; p.size = 0.09; p.col = col; p.drag = 5; p.glow = 0.9; p.spin = 0; p.rot = a;
    }
  }

  puff(x, y, n, g, side = 0, speed = 3) {
    const c = mixc(rgb(this.cur.theme.top[0]), KEY.white, 0.55);
    for (let i = 0; i < n; i++) {
      const p = this._p(), d = side || (i % 2 ? 1 : -1);
      p.x = x + (Math.random() - 0.5) * 0.5; p.y = y; p.z = -0.4 + Math.random() * 0.8;
      p.vx = d * (0.4 + Math.random()) * speed; p.vy = (0.3 + Math.random()) * 1.6 * (g || (Math.random() - 0.5)); p.vz = (Math.random() - 0.5) * 2;
      p.max = p.life = 0.25 + Math.random() * 0.3; p.size = 0.06 + Math.random() * 0.09; p.col = c; p.drag = 4.5; p.group = 1;
    }
  }

  /** The shell breaks into the eight cubes it was made of. */
  shed(x, y, dir, g, power, col = this.cubby.coat.body) {
    for (let i = 0; i < 8; i++) {
      const p = this._p();
      const lx = (i & 1) - 0.5, ly = ((i >> 1) & 1) - 0.5, lz = ((i >> 2) & 1) - 0.5;
      p.x = x + lx * 0.5; p.y = y + ly * 0.5; p.z = lz * 0.5;
      p.vx = lx * 6 - dir * 9 * power * (0.6 + Math.random() * 0.5);
      p.vy = ly * 6 - g * (dir ? 1 : 8) * power + 2 * g; p.vz = lz * 6;
      p.max = p.life = 0.55 + Math.random() * 0.25; p.size = 0.2 * (0.5 + power * 0.5); p.col = col; p.grav = 22 * g; p.drag = 1;
    }
  }

  /** And flies back together. */
  shellIn(s) {
    for (let i = 0; i < 8; i++) {
      const p = this._p(), a = (i / 8) * 6.283 + 0.4;
      p.home = s; p.hx = Math.cos(a) * 1.7; p.hy = Math.sin(a) * 1.7;
      p.x = s.x + p.hx; p.y = s.y + p.hy; p.z = 0.35; p.vx = p.vy = 0;
      p.max = p.life = 0.13; p.size = 0.15; p.col = this.cubby.coat.body;
    }
  }

  rubble(x, y, n) {
    for (let i = 0; i < n; i++) {
      const p = this._p();
      p.x = x + (Math.random() - 0.5) * 0.7; p.y = y + (Math.random() - 0.5) * 0.7; p.z = -0.6 + Math.random();
      p.vx = (Math.random() - 0.5) * 9; p.vy = Math.random() * 7; p.vz = Math.random() * 5;
      p.max = p.life = 0.6 + Math.random() * 0.4; p.size = 0.1 + Math.random() * 0.15; p.col = rgb(this.cur.theme.crack[i % 2]); p.grav = 26; p.drag = 0.6;
    }
  }

  // ----------------------------------------------------------------- frame

  /**
   * @param {number} dt  real seconds
   * @param {import('../sim/world.js').World} world
   * @param {number} alpha how far we are into the next simulation step
   * @param {{x:number,y:number}} prev Cubby at the previous step
   */
  draw(dt, world, alpha, prev, { ghosts = [], camera = null, company = null, doors = null, fit = null } = {}) {
    this.time += dt;
    this.fit = fit;
    this._morph(dt);
    // What the neighbours dance to: the song you can hear, whichever level it is from.
    this.beat = world.s.started ? world.beat : this.back ? this.back.world.beat : 0;
    const s = world.s, t = this.time;
    const px = lerp(prev.x, s.x, alpha), py = lerp(prev.y, s.y, alpha);
    const b = s.big ? BIG : SMALL;
    this.cubby.tug = Math.min(1, world.pull);
    this.cubby.update(dt, s, world.wear >= 0);

    const { cur, back, next } = this, places = [cur, back, next].filter(Boolean);
    for (const p of places) p.spread(dt);
    this.ripple = Math.max(0, this.ripple - dt * 1.1);
    // The song being whole spills over onto the road ahead.
    if (next) next.g.carry[2] = damp(next.g.carry[2], world.open ? 1 : 0, 2.2, dt);
    if (back) cur.g.carry[2] = damp(cur.g.carry[2], 1, 2.2, dt);

    this._camera(dt, s, px, py, !!camera?.snap, camera, camera ? null : this._watch(dt, world, company, px, py));

    const F = this.fine, X = this.fx;
    F.clear(); X.clear();
    const halfW = this.view.viewH * 0.5 * this.r.aspect + 3;
    const vx0 = this.cam.x - halfW, vx1 = this.cam.x + halfW;

    this.lightN = 0;
    if (s.dead <= 0) this._light(px, py + 0.2, 1.5, 4.5, scalec(this.cubby.coat.small, 0.12 + (this._theme().night || 0) * 0.75));
    for (const p of places) {
      const B = p.block, K = p.spike;
      B.clear(); K.clear();
      const seen = (x) => x + p.x > vx0 && x + p.x < vx1;
      this.ox = p.x; this.oy = p.y;
      p.sunk = clamp(p.sunk + (p.world.open && !p.world.waiting ? dt * 1.5 : -dt * 3), 0, 1);
      if (p === cur) p.wall = Math.min(1, p.wall + dt * 2.6);
      if (seen(-2) || seen(p.level.w) || seen(p.level.w + 14) || (p.x < vx0 && p.x + p.level.w > vx1)) {
        this._movers(p, B, K, p === cur ? alpha : 1, seen);
        this._blocks(p, B, K, dt, seen);
        this._pickups(p, B, K, seen);
        this._walls(p, B, seen);
        p.cast.draw(B, dt, seen, px - p.x, py - p.y, p === cur ? alpha : 1);
        if (p === cur) {
          if (s.chase && s.chase.on) this._hush(B, world);
          for (const g of ghosts) this._ghost(B, g);
          this._gates(B, dt, doors || [], seen);
        }
        this._wind(p, dt, seen);
        const night = p.theme.night || 0;
        if (night) {
          const on = p.paintOn[2] ? 1 : 0.15;
          for (const l of p.lamps) if (seen(l.x) && this.lightN < 10) this._light(l.x, l.y, l.z, l.radius, scalec(l.col, on));
        }
      }
      this.r.layer(p.g, 'dyn', 'block', B, { dynamic: true });
      this.r.layer(p.g, 'spikes', 'spike', K, { dynamic: true });
    }
    this.ox = this.oy = 0;
    if (company) this._company(F, dt, places, company);
    this._ropes(F, dt, world, px, py);

    if (s.dead <= 0 && s.horn < 0) this.cubby.draw(F, px, py, s, b.hh);
    if (world.wear >= 0) this._awe(F, X, dt, px, py + this.cubby.awe * 0.5, world.wear);
    this._emotes(X, dt, px, py);
    this._drawParticles(X, dt);
    this.front.paint = cur.g.paint;
    this.front.carry = cur.g.carry;
    this.front.pit = cur.g.pit;
    this.r.layer(this.front, 'cubby', 'fine', F, { dynamic: true });
    this.r.layer(this.front, 'fx', 'block', X, { dynamic: true });

    const v = this.view, th = this._theme();
    v.theme = th; v.time = t; v.lightN = this.lightN;
    v.skyPaint = cur.sky;
    if (back) v.skyBack = [back.sky[0] + back.x, back.sky[1] + back.y, back.sky[2], 1 - this._along()];
    else v.skyBack[3] = 0;
    v.gust = Math.sin(t * 0.7) * 0.02;
    v.saturation = lerp(1.02, 1.1, Math.max(back ? v.skyBack[3] * Math.min(1, back.sky[2] / 60) : 0, cur.paintOn.every(Boolean) ? Math.min(1, cur.sky[2] / 60) : 0));
    if (this.ripple > 0 && !this.calm) {
      const q = this.r.project(this.rippleAt[0], this.rippleAt[1]);
      v.ripple[0] = q[0] / this.r.cw; v.ripple[1] = 1 - q[1] / this.r.ch;
      v.ripple[2] = (1 - this.ripple) * 1.6; v.ripple[3] = Number.isFinite(q[0] + q[1]) ? this.ripple : 0;
    } else v.ripple[3] = 0;
    v.hush[0] = s.chase ? s.chase.x : 0; v.hush[1] = s.chase && s.chase.on ? 1 : 0; v.hush[2] = t;
    this.r.render(v);
    // While we look somewhere else, it is the signs over there that are ours to read.
    const away = !!this.homing || (world.wear >= 0 && !!this.watched);
    for (const p of places) this._placeLabels(p, away ? this.cam.x : px, away ? this.cam.y : py, dt);
  }

  /** A nudge in the right direction. */
  arrow(x, y) {
    this.cur.spike.box(x, y, 0.2, 0.34, 0.3, 0.3, KEY.note, { rot: Math.PI, glow: 1, bevel: 0 });
  }

  burstAt(p, x, y, n) { this.burst(x + p.x, y + p.y, n, 5, [KEY.note, KEY.white, KEY.grace, KEY.gateGlow], { glow: 0.5 }); }

  /** How far along the road in the view is, 0 to 1. The day moves on with it. */
  _along() {
    const len = this.cur.level.entry.len;
    return this.back ? smooth((this.cam.x - 6) / (len - 8)) : 1;
  }

  _theme() { return this.back ? blend(this.back.theme, this.cur.theme, this._along()) : this.cur.theme; }

  _light(x, y, z, radius, col) {
    if (this.lightN >= 10) return;
    const i = this.lightN++;
    this.r.lights.set([x + this.ox, y + this.oy, z, radius], i * 4);
    this.r.lightCols.set(col, i * 3);
  }

  /**
   * What to look at instead of Cubby: whoever is walking, for as long as we can
   * only watch; and when that is over, the way back along the course to us.
   */
  _watch(dt, world, net, px, py) {
    const c = this.cam;
    c.wide = damp(c.wide || 0, world.wear >= 0 ? (this.r.aspect < 1 ? 0.75 : 0.32) : this.cur.told >= 0 && this.cur.told < REVEAL - 1.2 && !this.calm ? 0.55 : 0, 2.6, dt);
    if (world.wear >= 0 && net) {
      const on = [...net.friends.values()].flatMap((f) => { const v = this.company.get(f.id); return !f.wear && v?.was && f.place === world.level.place && !v.was.dead ? [v] : []; });
      this.homing = null;
      if (!on.length) return (this.watched = null);
      // The one furthest along, and the others with them as far as they fit.
      const first = on.reduce((a, b) => (b.x > a.x ? b : a)), last = on.reduce((a, b) => (b.x < a.x ? b : a)), room = this.view.viewH * this.r.aspect * 0.12;
      return (this.watched = { x: Math.max((first.x + last.x) / 2, first.x - room) + 1.6, y: (first.y + last.y) / 2 + (first.y - last.y) * 0.2 });
    }
    if (this.homing) {
      const h = this.homing;
      h.t += dt;
      const k = smooth((h.t - 0.45) / 1.35);
      if (k >= 1) { this.homing = null; return null; }
      return { x: lerp(h.x, px, k), y: lerp(h.y, py, k), quick: true };
    }
    // Whoever did it looks back for a moment, at what they have just come over.
    const { told, from } = this.cur;
    if (told >= 0 && told < 2.6 && !this.calm && Math.abs(px - from.x) < 6) return { x: px - this.view.viewH * this.r.aspect * 0.3 * smooth(told * 2.5) * (1 - smooth((told - 1.7) / 0.9)), y: py, quick: true };
    return null;
  }

  _camera(dt, s, px, py, snap, fixed, focus = null) {
    const c = this.cam, L = this.cur.level, aspect = this.r.aspect;
    let viewH = 13.8 * (L.boss ? 1.18 : L.data.rope ? 1.14 : 1);          // step back for a fight, or for company at arm's length
    if (viewH * aspect < 14) viewH = Math.min(25, 14 / aspect);     // phones held upright
    c.zoom = damp(c.zoom, 1, 2.6, dt);
    if (fixed) viewH = fixed.viewH;
    viewH = c.viewH = snap || !c.viewH ? viewH : damp(c.viewH, viewH, 3, dt);
    viewH *= c.zoom;
    // Step well back while everything is in the air.
    if (this.morph && !this.calm && !fixed) { const k = this.morph.t / CHANGE; viewH *= 1 + 0.62 * smooth(Math.min(1, k * 4.5)) * (1 - smooth((k - 0.5) / 0.5)); }

    viewH *= 1 + (c.wide || 0);
    if (focus) { px = focus.x; py = focus.y; }
    c.lx = damp(c.lx, focus ? 0 : clamp(s.vx * 0.3, -3.2, 3.2) + s.face * 0.9, 2.6, dt);
    c.ly = damp(c.ly, focus ? 0 : clamp(s.vy * 0.12, -2.4, 0.6), 4, dt);
    const halfH = viewH / 2, halfW = halfH * aspect;
    // Whoever is on our rope is worth seeing, too.
    let rx = 0, ry = 0, n = 0;
    for (const id of this.ropes.keys()) { const f = this.company.get(id); if (f?.was) { rx += f.x - px; ry += f.y - py; n++; } }
    c.rx = damp(c.rx || 0, n ? clamp((rx / n) * 0.35, -3, 3) : 0, 3, dt); c.ry = damp(c.ry || 0, n ? clamp((ry / n) * 0.45, -3.4, 3.4) : 0, 3, dt);
    let tx = px + c.lx + c.rx, ty = py + 1.4 + c.ly + c.ry;
    if (fixed) { tx = fixed.x; ty = fixed.y; }
    else {
      // It never shows what is behind the blocks, and it never scrolls back to them.
      const x0 = halfW - 3;
      if (c.min < x0) tx = Math.max(tx, c.min = Math.max(c.min, Math.min(x0, c.x)));
      else tx = Math.max(tx, x0);
      if (snap) tx = Math.max(tx, x0);
      if (!this.next) tx = Math.min(tx, Math.max(x0, L.w - halfW + (L.data.last ? 16 : 5)));
      ty = Math.max(ty, halfH - 3.4);
    }
    if (snap) { c.x = tx; c.y = ty; }
    else {
      c.x = fixed ? tx : damp(c.x, tx, focus && !focus.quick ? 3.4 : 7.5, dt);
      c.y = fixed ? ty : damp(c.y, ty, s.slam ? 9 : 5.2, dt);
    }
    c.shake = Math.max(0, c.shake - dt * 1.9);
    const k = c.shake * c.shake * 0.55, t = this.time;
    const sx = Math.sin(t * 61) * k, sy = Math.sin(t * 73 + 1) * k;

    const v = this.view;
    v.viewH = viewH;
    v.dist = viewH / 2 / Math.tan(FOV / 2);
    v.at[0] = c.x + sx; v.at[1] = c.y + sy;
    v.eye[0] = c.x + sx - (fixed ? 0 : clamp(c.lx * 0.55, -2, 2)); v.eye[1] = c.y + sy + v.dist * 0.135; v.eye[2] = v.dist;
    // Aim at the front of the play plane, square on, so nothing misleads.
    v.at[2] = 0.3;
  }

  /** How big a label is. It hardly ever changes, and asking has the whole page laid out again. */
  _size(l) {
    if (!l.on || !(l.asked-- > 0)) { l.asked = 40; l.w = l.el.offsetWidth / 2; l.h = l.el.offsetHeight / 2; }
    return l;
  }

  /** Where a sign is on the screen: its middle, and half its size. The acted-out ones stand on their lower edge. */
  _spot(l, p) {
    const { w, h } = this._size(l), max = this.r.cw, [qx, qy] = this.r.project(l.x + p.x, (l.lesson ? l.over : l.y) + p.y, 0.2);
    return { x: clamp(qx, w + 10, Math.max(w + 10, max - w - 10)), y: l.lesson ? Math.max(qy - h, h + 46) : qy, w, h };
  }

  _placeLabels(p, px, py, dt) {
    const about = (l) => Math.abs(px - p.x - l.x - 1), close = (l) => about(l) < (l.fixed ? 10 : 8) && Math.abs(py - p.y - l.y) < 7.5;
    // Two signs in each other's way, as they are on a narrow screen: the one we are at is the one to read.
    const signs = p.labels.filter((l) => !l.when && !l.who && close(l)).sort((a, b) => about(a) - about(b)), taken = [], hushed = new Set();
    if (signs.length > 1) for (const l of signs) {
      const { x, y, w, h } = this._spot(l, p);
      if (taken.some((o) => Math.abs(o.x - x) < o.w + w && Math.abs(o.y - y) < o.h + h)) hushed.add(l); else taken.push({ x, y, w, h });
    }
    else if (signs.length) taken.push(this._spot(signs[0], p));
    if (p === this.cur && this.pads) shine(signs.find((l) => l.lesson && !hushed.has(l)) || null);
    for (const l of p.labels) {
      if (l.who) { l.x = l.who.x; l.y = l.who.y + l.up; }
      // Whoever speaks does it over the top of a sign: that is the one to be read first. With no room there, they wait.
      let lift = 0;
      if (l.who && taken.length) {
        const { x, y, w, h } = this._spot(l, p);
        lift = Math.max(0, ...taken.filter((o) => Math.abs(o.x - x) < o.w + w && o.y - o.h < y + 8 && o.y + o.h > y - 2 * h).map((o) => y - (o.y - o.h) + 10));
        if (lift && y - lift - 2 * h < 46) lift = -1;
      }
      const near = l.when ? p === this.cur && l.when() && lift >= 0 : close(l) && !hushed.has(l);
      l.show = damp(l.show, near ? 1 : 0, 7, dt);
      if (l.show < 0.02) { if (l.on) { l.el.style.opacity = 0; l.on = false; l.lesson?.run(false); } continue; }
      if (!l.on) l.lesson?.run(true);
      const { x, y } = this._spot(l, p);
      l.on = true;
      if (l.who && lift >= 0) l.lift = damp(l.lift || 0, lift, 9, dt);
      l.el.style.opacity = l.show.toFixed(3);
      l.el.style.transform = `translate(${x.toFixed(1)}px, ${(y - (l.lift || 0) - (1 - l.show) * -8).toFixed(1)}px) translate(-50%, ${l.who ? -100 : -50}%)`;
    }
  }

  // --------------------------------------------------------------- drawing

  _movers(p, B, K, alpha, seen) {
    const [c0, c1] = p.theme.mover.map(rgb), t = this.time;
    for (const m of p.world.movers) {
      if (m.creature || !seen(m.x)) continue;
      const back = DT * (1 - alpha);
      const x = m.x - m.vx * back, y = m.y - m.vy * back;
      if (m.hazard) {
        const R = Math.min(m.hw, m.hh);
        for (let k = 0; k < 3; k++) B.box(x, y, 0, R * 0.62, R * 0.62, R * 0.62, KEY.ink, { ink: 1, rot: t * (1.3 + k * 0.4) + k, yaw: t * 0.9 + k * 2, bevel: 0.05 });
        for (let k = 0; k < 8; k++) {
          const a = t * 1.1 + (k / 8) * 6.283;
          const l = R * (0.36 + 0.06 * Math.sin(t * 7 + k * 2));
          K.box(x + Math.cos(a) * R * 0.78, y + Math.sin(a) * R * 0.78, 0, R * 0.2, l, R * 0.2, KEY.ink, { ink: 1, rot: a - Math.PI / 2, bevel: 0 });
        }
        B.box(x - R * 0.24, y + R * 0.1, R * 0.66, R * 0.1, R * 0.17, 0.05, KEY.white, { glow: 1.2 });
        B.box(x + R * 0.24, y + R * 0.1, R * 0.66, R * 0.1, R * 0.17, 0.05, KEY.white, { glow: 1.2 });
        continue;
      }
      B.box(x, y, -0.4, m.hw, m.hh, 0.92, c0, { bevel: 0.08, gloss: 0.4 });
      B.box(x, y + m.hh - 0.07, -0.4, m.hw + 0.03, 0.08, 0.97, c1, { bevel: 0.05, gloss: 0.4 });
      for (const k of [-1, 1]) B.box(x + k * (m.hw - 0.16), y - 0.06, 0.52, 0.06, Math.max(0.05, m.hh - 0.2), 0.03, c1, { bevel: 0.02 });
      B.box(x, y - 0.06, -1.42, 0.12, 0.12, 0.2, c1, {});
    }
  }

  _blocks(p, B, K, dt, seen) {
    const { world, cells: C, theme: th } = p, s = world.s, t = this.time;
    const beat = world.beat, phase = world.swapPhase(), prog = world.swapProgress();
    const last = 1 - 1 / world.level.swap;         // the final beat of a swap warns you
    const warn = prog > last ? Math.abs(Math.sin((prog - last) * world.level.swap * Math.PI * 2)) : 0;

    p.swapT = damp(p.swapT, phase, 26, dt);
    for (const c of C.swap) {
      if (!seen(c.x)) continue;
      const a = c.t === T.BEAT_A;
      const on = a ? 1 - p.swapT : p.swapT;
      const live = a ? phase === 0 : phase === 1;
      const col = a ? KEY.swapA : KEY.swapB;
      const z = lerp(-2.05, -0.35, on), half = lerp(0.36, 0.485, on);
      const jig = live ? warn * 0.03 : 0;
      B.box(c.x + 0.5, c.y + 0.5, z, half - jig, half - jig, lerp(0.12, 0.85, on), on > 0.5 ? col : scalec(col, 0.42 + warn * 0.4), { bevel: 0.08, gloss: 0.5, glow: live ? 0.12 + warn * 0.7 : 0 });
      // One pip or two, so the pair never depends on telling pink from teal.
      for (const k of a ? [0] : [-0.15, 0.15]) B.box(c.x + 0.5 + k, c.y + 0.5 + k, z + lerp(0.13, 0.86, on), 0.09, 0.09, 0.03, KEY.white, { bevel: 0.03, glow: on * 0.35 });
    }

    const out = phase === 1;
    for (const c of C.piston) {
      if (!seen(c.x)) continue;
      const peek = !out && prog > last ? 0.3 : 0;
      const k = out ? Math.min(1, 0.35 + prog * world.level.swap * 5) : Math.max(peek, 1 - prog * world.level.swap * 4) * 1;
      B.box(c.x + 0.5, c.y + 0.03, -0.25, 0.47, 0.05, 0.7, KEY.dark, { bevel: 0.03 });
      B.box(c.x + 0.5, c.y + 0.07, 0.42, 0.4, 0.03, 0.05, KEY.swapB, { glow: out || peek ? 0.9 : 0 });
      if (k > 0.03) for (let i = 0; i < 4; i++) K.box(c.x + 0.17 + i * 0.22, c.y + 0.3 * k, i % 2 ? -0.45 : 0.05, 0.11, 0.32 * k, 0.11, KEY.ink, { ink: 1, bevel: 0 });
    }

    // Cracked blocks and paper.
    const cr = th.crack.map(rgb);
    world.dynCells.forEach((cell, i) => {
      const x = cell % world.w, y = (cell / world.w) | 0;
      if (!seen(x)) return;
      const v = s.dyn[i];
      if (world.tiles[cell] === T.CRACK) {
        if (v > 0) return;
        const k = (x * 7 + y * 13) % 4, c = cr[(x + y) & 1];
        const g = 0.035;
        // Four shards that nearly fit together.
        const ax = 0.42 + (k % 2) * 0.14, ay = 0.4 + (k > 1 ? 0.18 : 0);
        for (const [lx, ly, hw, hh, d] of [
          [ax / 2, ay / 2, ax / 2, ay / 2, 0], [ax + (1 - ax) / 2, ay / 2 - 0.02, (1 - ax) / 2, ay / 2 + 0.02, 0.05],
          [ax / 2 + 0.03, ay + (1 - ay) / 2, ax / 2 + 0.03, (1 - ay) / 2, 0.04], [ax + (1 - ax) / 2 + 0.03, ay + (1 - ay) / 2 + 0.02, (1 - ax) / 2 - 0.03, (1 - ay) / 2 - 0.02, -0.02],
        ]) B.box(x + lx, y + ly, -0.85 + d, hw - g, hh - g, 1.3, scalec(c, 1 - d), { bevel: 0.05, rot: (d - 0.02) * 0.5 });
        B.box(x + 0.5, y + 0.5, -0.9, 0.46, 0.46, 1.2, scalec(c, 0.35), { bevel: 0.02 });
      } else {
        const show = p.fade[i] = damp(p.fade[i], v < 0 ? 0 : 1, 14, dt);
        if (show < 0.04) { frame(B, x + 0.5, y + 0.5, -0.2, 0.42, 0.012, KEY.paper, {}); return; }
        const shiver = v > 0 ? Math.sin(t * 90 + x) * 0.05 : 0, h = 0.48 * show;
        B.box(x + 0.5 + shiver, y + 0.5, -0.3, h, h, 0.78 * show, KEY.paper, { bevel: 0.03, glow: th.night ? 0.25 : 0.06 });
        B.box(x + 0.5 + shiver, y + 0.5, -0.3, h + 0.012, 0.045, 0.79 * show, KEY.paperTrim, { bevel: 0.01 });
        B.box(x + 0.5 + shiver, y + 0.5, -0.3, 0.045, h + 0.012, 0.79 * show, KEY.paperTrim, { bevel: 0.01 });
      }
    });

    if (p.level.channels.length) this._ensemble(p, B, K, dt, seen);
    if (p.level.talismans.length) this._spell(p, B, dt, seen);

    for (const c of C.spring) {
      if (!seen(c.x)) continue;
      const k = p.spr.get(c.i) || 0;
      if (k > 0) p.spr.set(c.i, Math.max(0, k - dt * 3.2));
      const up = Math.sin(k * 9) * k * 0.28;
      const x = c.x + 0.5, y = c.y;
      B.box(x, y + 0.06, -0.25, 0.46, 0.07, 0.6, KEY.springBase, { bevel: 0.03 });
      for (let i = 0; i < 2; i++) B.box(x, y + 0.16 + i * 0.09 * (1 + up), -0.25, 0.27 - i * 0.03, 0.028, 0.34, KEY.white, { bevel: 0.02, gloss: 0.8 });
      B.box(x, y + 0.33 + up, -0.25, 0.48, 0.08, 0.64, KEY.spring, { bevel: 0.06, glow: 0.15 + k });
      B.box(x, y + 0.4 + up, -0.25, 0.2, 0.025, 0.3, KEY.white, { bevel: 0.02 });
    }

    // --- the orchestra
    const pulse = Math.max(0, 1 - (beat - Math.floor(beat)) * 2.4);
    for (const c of C.key) {
      if (!seen(c.x)) continue;
      const k = p.struck.get(c.i) || 0;
      if (k > 0) p.struck.set(c.i, Math.max(0, k - dt * 2.2));
      const down = Math.min(1, k * 1.6) * 0.1, hue = rainbow((c.x % 14) / 14);
      B.box(c.x + 0.5, c.y + 0.5 - down, -0.3, 0.482, 0.49, 0.86, k > 0 ? mixc(KEY.ivory, hue, Math.min(1, k)) : KEY.ivory, { bevel: 0.05, gloss: 0.7, glow: k * 0.7 });
      B.box(c.x + 0.5, c.y + 0.2 - down, 0.565, 0.3, 0.035, 0.012, KEY.gold, { gloss: 0.8 });
      if ([0, 1, 3, 4, 5].includes(c.x % 7) && world.tile(c.x + 1, c.y) === T.KEY) B.box(c.x + 1, c.y + 0.94, -0.85, 0.24, 0.14, 0.46, KEY.ebony, { bevel: 0.05, gloss: 0.9 });
    }
    for (const c of C.drum) {
      if (!seen(c.x)) continue;
      const k = p.struck.get(c.i) || 0, x = c.x + 0.5;
      if (k > 0) p.struck.set(c.i, Math.max(0, k - dt * 3));
      const skin = c.y + 0.5 - Math.sin(k * 16) * k * 0.09, on = world.s.started ? pulse : 0;
      B.box(x, c.y + 0.23, -0.25, 0.47, 0.2, 0.62, KEY.drum, { bevel: 0.1, gloss: 0.4 });
      for (const yy of [0.05, 0.42]) B.box(x, c.y + yy, -0.25, 0.5, 0.045, 0.66, KEY.gold, { bevel: 0.03, gloss: 0.9 });
      for (const q of [-0.3, 0, 0.3]) B.box(x + q, c.y + 0.23, 0.38, 0.018, 0.2, 0.012, KEY.gold, { rot: q ? 0.35 * Math.sign(q) : 0 });
      B.box(x, skin, -0.25, 0.44, 0.03, 0.58, KEY.ivory, { bevel: 0.02, glow: on * 0.4 + k * 0.7 });
    }
    p.level.horns.forEach((h, i) => {
      if (!seen(h.x)) return;
      const k = p.blow[i] = Math.max(0, p.blow[i] - dt * 2.4), full = world.s.horn === i, a = Math.atan2(h.dy, h.dx);
      const swell = full ? 1.12 + Math.sin(t * 26) * 0.05 : 1 + k * 0.25 + (world.s.started ? pulse * 0.05 : 0);
      const put = (d, half, wide, col, opt) => B.box(h.x + Math.cos(a) * d, h.y + Math.sin(a) * d, -0.1, half, wide * swell, wide * swell, col, { rot: a, bevel: 0.06, gloss: 0.9, glow: full ? 0.4 : k * 0.5, ...opt });
      put(-0.62, 0.16, 0.12, KEY.gold); put(-0.36, 0.14, 0.2, KEY.gold); put(-0.1, 0.16, 0.3, KEY.gold); put(0.2, 0.16, 0.43, KEY.gold); put(0.46, 0.12, 0.56, KEY.gold); put(0.56, 0.05, 0.62, KEY.ivory);
      put(0.6, 0.03, 0.42, KEY.ebony, { gloss: 0, glow: 0 });
      for (const q of [-0.3, -0.1, 0.1]) B.box(h.x + Math.cos(a) * q - Math.sin(a) * 0.4, h.y + Math.sin(a) * q + Math.cos(a) * 0.4, -0.1, 0.05, 0.12, 0.05, KEY.ivory, { rot: a });
      if (full || k > 0) this._light(h.x, h.y, 1, 4, [1.4, 0.9, 0.3]);
    });
    p.level.strings.forEach((k, i) => {
      if (!seen(k.x0) && !seen(k.x1) && !(seen((k.x0 + k.x1) / 2))) return;
      const g = p.ring[i];
      g.t = Math.max(0, g.t - dt * 1.4);
      const n = Math.max(4, Math.round((k.x1 - k.x0) / 0.9)), lx = (k.x1 - k.x0) / n, ly = (k.y1 - k.y0) / n, a = Math.atan2(ly, lx), half = Math.hypot(lx, ly) / 2 + 0.02;
      const at = (q) => Math.sin((q / n) * Math.PI) * Math.sin(t * 46 + q * 0.8) * g.t * 0.13;
      for (let q = 0; q < n; q++) {
        const mx = k.x0 + lx * (q + 0.5), near = g.t * Math.max(0, 1 - Math.abs(mx - g.x) / 4);
        B.box(mx, k.y0 + ly * (q + 0.5) + at(q + 0.5), 0, half, 0.04, 0.04, KEY.gold, { rot: a, bevel: 0.015, gloss: 1, glow: 0.35 + near * 1.6 });
      }
      for (const [x, y] of [[k.x0, k.y0], [k.x1, k.y1]]) {
        B.box(x, y, 0, 0.2, 0.2, 0.2, KEY.ebony, { rot: 0.785, bevel: 0.05, gloss: 0.8 });
        B.box(x, y, 0.2, 0.09, 0.09, 0.05, KEY.gold, { rot: 0.785, glow: 0.3 });
      }
    });

    for (const c of C.plate) {
      const bit = c.t === T.PLATE_A ? 1 : 2, down = s.doors & bit;
      const col = bit === 1 ? KEY.plate : KEY.plate2;
      B.box(c.x + 0.5, c.y + 0.04, -0.25, 0.5, 0.05, 0.66, KEY.dark, { bevel: 0.03 });
      B.box(c.x + 0.5, c.y + (down ? 0.07 : 0.15), -0.25, 0.4, 0.07, 0.52, col, { bevel: 0.05, glow: down ? 1.1 : 0.2 + 0.15 * Math.sin(beat * Math.PI) });
    }
    for (const bit of [1, 2]) p.doorT[bit - 1] = damp(p.doorT[bit - 1], s.doors & bit ? 1 : 0, 6, dt);
    for (const c of C.door) {
      if (!seen(c.x)) continue;
      const bit = c.t === T.DOOR_A ? 1 : 2, k = p.doorT[bit - 1];
      if (k > 0.985) continue;
      const col = bit === 1 ? KEY.plate : KEY.plate2;
      B.box(c.x + 0.5, c.y + 0.5, -0.35 - k * 2.4, 0.47, 0.47, 0.85, KEY.dark, { bevel: 0.07, gloss: 0.3 });
      B.box(c.x + 0.5, c.y + 0.5, 0.5 - k * 2.4, 0.3, 0.3, 0.04, col, { bevel: 0.05, glow: 0.25 });
    }
  }

  _pickups(p, B, K, seen) {
    const { world, level: L } = p, s = world.s, t = this.time, day = p.theme.night ? 1 : 0.35;
    const pulse = 0.5 + 0.5 * Math.cos(world.beat * Math.PI * 2);
    L.notes.forEach((_, i) => {
      let n = world.noteAt(i);
      if (!n || (s.notes & (1 << i)) || !seen(n.x)) return;
      if (n.at && world.tick < n.at) {
        // On its way from the boss to the floor.
        const k = 1 - (n.at - world.tick) / 45;
        n = { x: lerp(n.from, n.x, k), y: n.y + ((L.boss.low ?? L.boss.h) - 1) * (1 - k) + Math.sin(k * Math.PI) * 2.6 };
      }
      const yaw = Math.sin(t * 1.6 + i) * 0.75, y = n.y + Math.sin(t * 2.1 + i * 1.3) * 0.1;
      const c = Math.cos(yaw), q = Math.sin(yaw), k = 1 + pulse * 0.07;
      const put = (lx, ly, hx, hy, hz, rot = 0) => B.box(n.x + lx * c * k, y + ly * k, 0.05 - lx * q * k, hx * k, hy * k, hz, KEY.note, { yaw, rot, glow: 0.42 + pulse * 0.3, bevel: 0.05, gloss: 0.5 });
      put(-0.12, -0.32, 0.23, 0.17, 0.14, 0.3);         // head
      put(0.07, 0.08, 0.05, 0.42, 0.07);                // stem
      put(0.2, 0.42, 0.16, 0.075, 0.07, -0.35);         // flag
      put(0.3, 0.24, 0.055, 0.14, 0.07, -0.2);
      this._light(n.x, y, 0.9, 5, scalec([1.5, 1.0, 0.25], day * (0.7 + pulse * 0.3)));
    });
    L.graces.forEach((n, i) => {
      if ((s.graces & (1 << i)) || !seen(n.x)) return;
      const y = n.y + Math.sin(t * 2.4) * 0.08, yaw = t * 1.8;
      B.box(n.x, y, 0, 0.19, 0.19, 0.19, KEY.grace, { yaw, rot: 0.785, glow: 0.8 + pulse * 0.5, bevel: 0.05, gloss: 0.8 });
      for (let k = 0; k < 6; k++) {
        const a = t * 1.3 + (k / 6) * 6.283;
        B.box(n.x + Math.cos(a) * 0.42, y + Math.sin(a) * 0.42, 0, 0.045, 0.045, 0.045, KEY.white, { rot: a, glow: 0.7 });
      }
      this._light(n.x, y, 0.8, 3.5, scalec([1.5, 0.3, 0.8], day));
    });
    L.shells.forEach((n, i) => {
      if (!seen(n.x)) return;
      const cool = s.shells[i];
      const y = n.y + Math.sin(t * 1.9 + n.x) * 0.07, yaw = t * 0.8 + n.x;
      if (cool > 0) { B.box(n.x, y, 0, 0.06, 0.06, 0.06, KEY.cubbySmall, { yaw, glow: 0.4 }); return; }
      frame(B, n.x, y, 0, 0.35, 0.055, this.cubby.coat.small, { yaw, glow: 0.45, bevel: 0.03 });
      B.box(n.x, y, 0, 0.08, 0.08, 0.08, KEY.white, { yaw: -yaw * 2, rot: 0.785, glow: 1 });
    });
    // The tune: small, and lighting up in the order it is played.
    if (L.tune.length) {
      let first = -1;
      L.tune.forEach((n, i) => {
        if (s.tune[i]) return;
        if (first < 0) first = i;
        if (!seen(n.x)) return;
        const lead = Math.max(0, 1 - Math.abs(((world.beat * 2) % 8) - ((i - first) % 8)) * 0.8), k = 0.8 + lead * 0.25;
        const y = n.y + Math.sin(t * 2.2 + n.x * 0.6) * 0.07;
        B.box(n.x - 0.07, y - 0.12, 0, 0.12 * k, 0.09 * k, 0.09, KEY.gold, { rot: 0.35, glow: 0.35 + lead * 1.1, bevel: 0.04 });
        B.box(n.x + 0.035, y + 0.08, 0, 0.022, 0.2 * k, 0.03, KEY.gold, { glow: 0.35 + lead * 1.1, bevel: 0.01 });
      });
    }
    for (const f of L.flips) {
      if (!seen(f.x)) continue;
      const y = f.y + Math.sin(t * 1.7 + f.x) * 0.06, yaw = t * 1.4;
      const up = s.g > 0;       // points the way you are about to fall
      K.box(f.x, y + 0.3, 0, 0.27, up ? 0.26 : 0.16, 0.27, KEY.flip, { yaw, glow: up ? 1.1 : 0.2, bevel: 0 });
      K.box(f.x, y - 0.3, 0, 0.27, up ? 0.16 : 0.26, 0.27, KEY.flip, { yaw, rot: Math.PI, glow: up ? 0.2 : 1.1, bevel: 0 });
      B.box(f.x, y, 0, 0.32, 0.035, 0.32, KEY.white, { yaw, glow: 0.4 });
      this._light(f.x, y, 0.9, 3.5, scalec([0.7, 0.35, 1.4], day));
    }
    L.bells.forEach((n, i) => {
      if (!seen(n.x)) return;
      const on = i <= s.bell;
      p.swing[i] = p.swing[i] > 0 ? Math.max(0, p.swing[i] - 1 / 150) : 0;
      const a = Math.sin(t * 9) * p.swing[i] * 0.7;
      const c = on ? KEY.brass : KEY.idle, y = n.y - 0.5;
      B.box(n.x - 0.5, y + 0.95, -0.95, 0.06, 0.95, 0.06, KEY.dark, {});
      B.box(n.x + 0.5, y + 0.95, -0.95, 0.06, 0.95, 0.06, KEY.dark, {});
      B.box(n.x, y + 1.88, -0.95, 0.62, 0.07, 0.1, KEY.dark, {});
      const put = (d, hw, hh, col) => B.box(n.x + Math.sin(a) * d, y + 1.8 - Math.cos(a) * d, -0.95, hw, hh, hw, col, { rot: a, bevel: 0.06, gloss: 0.9, glow: on ? 0.18 + p.swing[i] : 0 });
      put(0.28, 0.17, 0.14, c); put(0.52, 0.25, 0.16, c); put(0.72, 0.33, 0.06, c); put(0.84, 0.07, 0.07, KEY.dark);
      if (on) this._light(n.x, y + 1.2, 0.2, 3, scalec([1.2, 0.7, 0.2], day * 0.7));
    });
  }

  /**
   * The only two things that close a road: blocks in front of the way out until
   * the song is whole, and blocks behind the way in from the moment you are
   * through it. The first carries a lamp for each note still to be found.
   */
  _walls(p, B, seen) {
    const { level: L, world } = p, HIGH = 13;
    if (seen(L.w + 1) && p.sunk < 1) {
      const n = world.notesTotal, got = world.notesTaken, whole = world.open;
      for (let c = 0; c < 2; c++) {
        // Down they go, the near row first.
        const k = smooth(clamp(p.sunk * 1.35 - c * 0.3, 0, 1)), shiver = p.sunk > 0 && !this.calm ? Math.sin(this.time * 70 + c) * 0.03 : 0;
        for (let i = 0; i < HIGH; i++) {
          const y = L.exit.y + 0.5 + i - k * (HIGH + 0.6);
          if (y < L.exit.y - 0.6) continue;
          const tone = 0.86 + ((i * 7 + c * 3) % 5) * 0.05;
          B.box(L.w + 0.5 + c + shiver, y, -0.55, 0.485, 0.485, 0.92, scalec(KEY.idle, tone), { bevel: 0.08 });
          const lamp = i - 1;
          if (c === 0 && lamp >= 0 && lamp < n) {
            const lit = lamp < got;
            B.box(L.w + 0.5, y, 0.4, 0.27, 0.27, 0.04, KEY.dark, { bevel: 0.05 });
            B.box(L.w + 0.5, y, 0.44, 0.17, 0.17, 0.05, lit ? KEY.note : scalec(KEY.idle, 0.55), { bevel: 0.05, glow: lit ? 1.1 : 0 });
          }
        }
      }
      if (!whole && got) this._light(L.w, L.exit.y + 2, 1.2, 4, scalec([1.5, 1.0, 0.25], 0.25 + 0.5 * (got / n)));
    }
    if (seen(-1) && p.wall > 0) {
      const roof = p === this.cur && this.back ? this.back.level : null;
      for (let c = 0; c < 2; c++) {
        const k = smooth(clamp(p.wall * 1.4 - c * 0.35, 0, 1));
        for (let i = 0; i < HIGH; i++) {
          const y = L.entry.y + 0.5 + i - (1 - k) * (HIGH + 0.6);
          if (y < L.entry.y - 0.6) continue;
          if (roof) {
            // Where the last level has a ceiling, stop at it.
            const cx = roof.w - 1 - c, cy = Math.floor(y - this.back.y);
            if (cy >= 0 && cy < roof.h && roof.tiles[cy * roof.w + cx] === T.SOLID) continue;
          }
          const tone = 0.8 + ((i * 5 + c * 3) % 5) * 0.05;
          B.box(-0.5 - c, y, -0.55, 0.485, 0.485, 0.92, scalec(KEY.idle, tone), { bevel: 0.08 });
        }
      }
    }
  }

  /** The front of the Hush: a tide of black blocks, never still. */
  _hush(B, world) {
    const x0 = world.s.chase.x, t = this.time, v = this.view;
    const y0 = Math.floor((this.cam.y - v.viewH * 0.62) / 1.3), y1 = Math.ceil((this.cam.y + v.viewH * 0.62) / 1.3);
    for (let j = y0; j <= y1; j++) {
      for (let k = 0; k < 9; k++) {
        const w = Math.sin(t * 2.1 + j * 1.7 + k) * 0.5 + Math.sin(t * 3.7 + j * 0.9 - k * 2) * 0.35;
        const x = x0 - 0.9 - k * 1.5 + w * (k < 2 ? 1 : 0.4);
        const s = 0.75 + 0.2 * Math.sin(j * 3.1 + k * 5.3 + t);
        B.box(x, j * 1.3 + Math.sin(k * 4 + j) * 0.3, 0.35 + Math.sin(j + k * 2) * 0.5, s, s, s, KEY.ink, { ink: 1, rot: w * 0.5, yaw: w * 0.4, bevel: 0.08 });
      }
    }
    if (Math.random() < 0.5) {
      const p = this._p();
      p.x = x0; p.y = this.cam.y + (Math.random() - 0.5) * v.viewH; p.vx = 5 + Math.random() * 5; p.vy = (Math.random() - 0.5) * 3;
      p.max = p.life = 0.8; p.size = 0.12; p.col = KEY.ink; p.ink = 1;
    }
  }

  _wind(p, dt, seen) {
    const C = p.cells.wind;
    if (!C.length) return;
    p.gusts = (p.gusts || 0) + dt * Math.min(60, C.length * 0.9);
    while (p.gusts > 1) {
      p.gusts--;
      const c = C[Math.floor(Math.random() * C.length)];
      if (!seen(c.x)) continue;
      const q = this._p();
      q.x = p.x + c.x + Math.random(); q.y = p.y + c.y + Math.random(); q.z = -1 + Math.random() * 1.6;
      q.vx = c.t === T.WIND_R ? 8 : c.t === T.WIND_L ? -8 : 0; q.vy = c.t === T.WIND_U ? 7 : 0;
      q.long = 0.26; q.rot = c.t === T.WIND_U ? Math.PI / 2 : 0; q.spin = 0; q.drag = 0;
      q.max = q.life = 0.38; q.size = 0.022; q.col = KEY.wind; q.glow = 0.35;
    }
  }

  /** An empty shell for your own best run, coloured for a friend's; solid for a try that didn't make it. */
  _ghost(B, { world: { s }, who, coat }) {
    if (s.dead > 0 || s.won || s.horn >= 0) return;
    const h = s.big ? 0.46 : 0.23, yaw = s.face * 0.3;
    if (who === -2) {
      const c = this.cubby.coat;
      B.box(s.x, s.y, -0.8, h, h, h, mixc(s.big ? c.body : c.small, KEY.white, 0.35), { yaw, bevel: 0.07 });
      for (const e of [-0.36, 0.36]) B.box(s.x + e * h + s.face * h * 0.3, s.y + h * 0.15, -0.8 + h, h * 0.13, h * 0.22, 0.02, KEY.eye, { yaw });
      return;
    }
    if (who === -3) {
      // Somebody in particular: their colours, and thick enough to keep an eye on.
      const c = rgb(COATS[coat].body);
      frame(B, s.x, s.y, -0.72, h, 0.05, c, { glow: 0.75, yaw });
      for (const e of [-0.36, 0.36]) B.box(s.x + e * h + s.face * h * 0.3, s.y + h * 0.15, -0.72 + h, h * 0.13, h * 0.24, 0.02, c, { yaw, glow: 0.75 });
      return;
    }
    frame(B, s.x, s.y, -0.75, h, who < 0 ? 0.028 : 0.04, who < 0 ? KEY.white : this.friends[who], { glow: 0.5, yaw });
  }

  // --------------------------------------------------------------- company

  /** Everybody who came through, wherever on the stage they are. */
  _company(F, dt, places, net) {
    const now = net.now(), at = (place) => places.find((p) => p.level.place === place);
    for (const id of this.company.keys()) if (!net.friends.has(id)) this._goodbye(id);
    for (const f of net.friends.values()) {
      this.coatOf(f);
      const v = this.company.get(f.id);
      const s = f.pose(now, (i, place) => at(place)?.world.movers[i] || null), p = at(s.place), fx = p ? this.fit(s, p.level) : null;
      if (fx === null) { v.was = null; continue; }
      const x = fx + p.x, y = s.y + p.y, was = v.was, b = s.big ? BIG : SMALL, cloth = v.view.coat;
      v.x = x; v.y = y;
      if (!was && v.hush) v.hush = false;
      else if (!was) { v.view.reset(s); this.ringOut(x, y, cloth.small, 18, 6); v.view.flash = 1; }
      else {
        const dir = Math.abs(s.vx) > 7 ? Math.sign(s.vx) : 0;
        if (was.big && !s.big) {
          if (s.ground) v.view.kick(-4);
          else { v.view.flash = 1; v.view.kick(6); v.view.spin = dir * Math.PI * 2; }
          this.shed(x, y, s.ground ? 0 : dir, s.g, s.ground ? 0.5 : 1, cloth.body);
        } else if (!was.big && s.big) v.view.kick(5);
        if (!was.ground && s.ground) { v.view.kick(was.slam ? -9 : -4); this.puff(x, y - s.g * b.hh, was.slam ? 16 : 6, s.g); }
        else if (was.ground && !s.ground && s.vy * s.g > 3) v.view.kick(5);
        if (!was.dead && s.dead) this.burst(x, y, 16, 8, [cloth.body, cloth.small], {});
        if (was.dead && !s.dead) v.view.reset(s);
      }
      v.was = s;
      v.view.update(dt, s, !!f.wear);
      if (f.resting) v.view.blink = -0.05;              // eyes shut
      if (s.dead || s.hidden) continue;
      this._light(x, y + 0.2, 1, 3.5, scalec(cloth.small, 0.1 + (this._theme().night || 0) * 0.6));
      v.view.draw(F, x, y, s, b.hh, 0.5);
      if (f.wear) this._awe(F, this.fx, dt, x, y + v.view.awe * 0.5, f.wear.eye, 0.5);
      else if (s.ground && p === this.cur) this._underfoot(F, fx, s.y - b.hh);
      // Two bars, as on the button: a menu is open over there.
      if (f.resting && !this.saying.has(f.id)) {
        const up = y + b.hh + 0.62 + Math.sin(this.time * 2) * 0.05;
        for (const k of [-1, 1]) { F.box(x + k * 0.15, up, 0.56, 0.12, 0.27, 0.05, KEY.dark, { bevel: 0.02 }); F.box(x + k * 0.15, up, 0.63, 0.075, 0.215, 0.04, KEY.white, { bevel: 0.02, glow: 0.4 }); }
      }
    }
  }

  /**
   * The rope to each neighbour, from where we are drawn to where they are. Loose, it
   * hangs in a bow and swings about; tight, it is a line, thin and red, and it hums.
   */
  _ropes(F, dt, world, px, py) {
    const L = world.level, s = world.s, t = this.time, h = Math.min(dt, 0.05);
    for (const id of this.ropes.keys()) if (!world.ropes.some((r) => r.id === id)) this.ropes.delete(id);
    if (s.dead > 0) return;
    for (const r of world.ropes) {
      const f = this.company.get(r.id);
      if (!f?.was || f.was.dead) continue;
      const way = lie(L, px, py, f.x, f.y, 5) || { pts: [{ x: px, y: py }, { x: f.x, y: f.y }], len: Math.hypot(px - f.x, py - f.y) };
      let k = this.ropes.get(r.id);
      if (!k) this.ropes.set(r.id, k = { sag: 0, v: 0, tight: 0 });
      // As much as is left over hangs down, and takes a moment to get there.
      const loose = Math.max(0, r.len - way.len), want = Math.min(2.6, Math.sqrt(0.375 * loose * Math.max(0.6, way.len)));
      k.v += ((want - k.sag) * 120 - k.v * 9) * h; k.sag = Math.max(-0.2, k.sag + k.v * h);
      k.tight = damp(k.tight, Math.max(r.strain, clamp((way.len - LENGTH) / 1.9, 0, 1)), 12, dt);
      const mine = this.cubby.coat.small, theirs = f.view.coat.small, hum = this.calm ? 0 : k.tight * k.tight * 0.05, wide = lerp(0.085, 0.055, k.tight);
      const n = Math.max(8, Math.round((way.len + loose * 0.5) / 0.24)), pts = [];
      for (let i = 0; i <= n; i++) {
        // Along the way it lies, with the bow shared out between its corners.
        let d = (i / n) * way.len, j = 1;
        while (j < way.pts.length - 1) { const l = Math.hypot(way.pts[j].x - way.pts[j - 1].x, way.pts[j].y - way.pts[j - 1].y); if (d <= l) break; d -= l; j++; }
        const a = way.pts[j - 1], b = way.pts[j], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, u = Math.min(1, d / l);
        const x = a.x + (b.x - a.x) * u;
        let y = a.y + (b.y - a.y) * u - k.sag * 4 * u * (1 - u) * (l / way.len) + Math.sin(t * 55 + i * 1.9) * hum * Math.sin((i / n) * Math.PI);
        // It lies on the ground, not in it.
        for (let up = 0; up < 4 && [T.SOLID, T.SLICK, T.KEY].includes(world.tile(Math.floor(x), Math.floor(y - 0.06))) && x > 0 && x < L.w; up++) y = Math.floor(y - 0.06) + 1.07;
        pts.push([x, y]);
      }
      for (let i = 0; i < n; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], half = Math.hypot(x1 - x0, y1 - y0) / 2;
        const u = i / (n - 1), cloth = i % 2 ? KEY.paper : mixc(mine, theirs, u);
        F.box((x0 + x1) / 2, (y0 + y1) / 2, 0.36, half + 0.025, wide * (i % 2 ? 0.86 : 1), wide, mixc(cloth, KEY.drum, k.tight * 0.85), { rot: Math.atan2(y1 - y0, x1 - x0), bevel: 0.03, glow: 0.1 + k.tight * 0.55 });
      }
      const near = Math.min(4, n >> 1);
      this._knot(F, px, py, s, pts[near]); this._knot(F, f.x, f.y, f.was, pts[n - near]);
    }
  }

  /** The knot, where the rope comes out from behind somebody. */
  _knot(F, x, y, s, to) {
    const d = Math.hypot(to[0] - x, to[1] - y) || 1, r = (s.big ? BIG : SMALL).hw + 0.05, k = s.big ? 0.13 : 0.1;
    F.box(x + ((to[0] - x) / d) * r, y + ((to[1] - y) / d) * r, 0.36, k, k, k, KEY.paperTrim, { rot: 0.785, bevel: 0.04, glow: 0.12 });
  }

  /** Somebody has something to say. @param {string|null} id whose, or null for us */
  emote(id, what, eye = 0) {
    this.saying.set(id, { what, t: 0, eye });
    const v = id === null ? this.cubby : this.company.get(id)?.view;
    if (v) { v.kick({ cry: -7, here: -6, laugh: 7 }[what] ?? 5); if (what === 'love' || what === 'yes' || what === 'wave') v.cheer = 0.9; }
  }

  /** What is over whose head. If they are out of sight it waits at the edge of the screen, on their side. */
  _emotes(X, dt, px, py) {
    const halfH = this.view.viewH / 2, halfW = halfH * this.r.aspect, { x: cx, y: cy } = this.cam;
    // Clear of the buttons, which are as big as they are on any screen.
    const px1 = this.view.viewH / this.r.ch, edge = 0.9 + 12 * px1, above = 0.9 + 132 * px1, foot = 0.9 + 96 * px1;
    // Signs and speech make way for them.
    this.host.classList.toggle('aside', this.saying.size > 0);
    for (const [id, e] of this.saying) {
      e.t += dt;
      const v = id === null ? null : this.company.get(id);
      if (e.t >= LASTS || (id !== null && !v)) { this.saying.delete(id); continue; }
      if (v && !v.was) continue;
      const far = !v && Math.abs(px - cx) > halfW - 1;             // ours, while we look somewhere else
      // Whoever is awestruck floats. What they say has a frame about it, and is big for whoever has to read it.
      const frame = framed(e.what) ? (v ? 1.9 : 1.2) : 0, wide = frame && frame * 1.05 - 0.75, side = edge + wide, top = above + wide;
      const x = v ? v.x : px, y = (v ? v.y : py) + (v ? v.view : this.cubby).awe * 0.6, face = v ? v.was.face : this.cubby.face || 1;
      const ax = v || far ? clamp(x, cx - halfW + side, cx + halfW - side) : x, ay = v || far ? clamp(y + 1.62, cy - halfH + foot, cy + halfH - top) : y + 1.62;
      const out = Math.abs(ax - x) > 0.6 || Math.abs(ay - y - 1.62) > 1.6;
      if (out) {
        // Theirs, and that way.
        const a = Math.atan2(y - ay, x - ax), col = (v ? v.view : this.cubby).coat.body, k = Math.min(1, e.t * 6) * (0.92 + Math.sin(this.time * 7) * 0.08);
        for (const [d, w] of [[0.78, 0.2], [0.88, 0.13], [0.97, 0.06]]) X.box(ax + Math.cos(a) * (d + wide) * k, ay + Math.sin(a) * (d + wide) * k, 1.15, 0.06, w, 0.05, col, { rot: a, glow: 0.7, bevel: 0 });
      }
      drawEmote(X, e.what, ax, ay, e.t, { face, size: frame || (out ? 1.05 : 1.4), calm: this.calm, col: KEY.sight[e.eye] });
      if (v && e.what === 'laugh' && Math.floor(e.t * 4) !== Math.floor((e.t - dt) * 4)) v.view.kick(4);
    }
  }

  _goodbye(id) {
    const v = this.company.get(id);
    this.company.delete(id);
    if (v.was) this.ringOut(v.x, v.y, v.view.coat.small, 18, 6);
  }

  /** Portals: a door of blocks, turning, and further in than there is room for. */
  _gates(B, dt, doors, seen) {
    const t = this.time;
    for (const d of doors) {
      if (!this.gates.has(d.room)) this.gates.set(d.room, { open: 0, place: this.cur });
      Object.assign(this.gates.get(d.room), { x: d.x, y: d.y, size: d.size, coat: d.coat, on: true });
    }
    for (const [room, g] of this.gates) {
      if (g.place !== this.cur) { this.gates.delete(room); continue; }
      const on = g.on;
      g.on = false;
      g.open = on ? damp(g.open, 1, 5, dt) : g.open - dt * 2.5;
      if (g.open <= 0) { this.gates.delete(room); continue; }
      if (!seen(g.x)) continue;
      const { y } = g, k = Math.min(1, g.open) * g.size * (1 + Math.sin(t * 2.2) * 0.02), body = rgb(g.coat.body), light = rgb(g.coat.small), cx = g.x, cy = y + 1.45 * g.size;
      // The frame: blocks walking round a square.
      for (let i = 0; i < 18; i++) {
        const u = (i / 18 + t * 0.045) % 1 * 4, side = Math.floor(u), v = (u - side) * 2 - 1;
        const [fx, fy] = [[v, 1], [1, -v], [-v, -1], [-1, v]][side], bob = 0.15 + 0.035 * Math.sin(t * 3 + i * 1.7);
        B.box(cx + fx * 1.02 * k, cy + fy * 1.4 * k, -0.85 + Math.sin(t * 1.6 + i) * 0.06, bob * k, bob * k, bob, i % 3 ? body : light, { rot: t * 0.6 + i, bevel: 0.05, glow: i % 3 ? 0.35 : 1.1, gloss: 0.6 });
      }
      // And inside, squares within squares, each a little further round.
      for (let i = 0; i < 6; i++) {
        const z = 1 - i / 6, r = t * (0.35 + i * 0.16) * (i % 2 ? -1 : 1);
        B.box(cx, cy, -1.12 + i * 0.05, 0.86 * z * k, 1.2 * z * k, 0.02, mixc(i % 2 ? body : scalec(body, 0.28), KEY.white, i * 0.07), { rot: Math.sin(r) * 0.5 * (i / 6 + 0.15), bevel: 0.01, glow: 0.25 + i * 0.22 });
      }
      this._light(cx, cy, 1, 5.5, scalec(light, 1.1 * k));
      if (on && Math.random() < dt * 9) {
        const p = this._p(), a = Math.random() * 6.283;
        p.home = { x: cx, y: cy }; p.hx = Math.cos(a) * 1.7; p.hy = Math.sin(a) * 2; p.x = cx + p.hx; p.y = cy + p.hy; p.z = -0.6; p.vx = p.vy = 0;
        p.max = p.life = 0.8; p.size = 0.06; p.col = light;
      }
    }
  }

  /** What it takes company to work: plates, gates, bridges, thorns with manners, and where to stand. */
  _ensemble(p, B, K, dt, seen) {
    const { level: L, world } = p, t = this.time;
    L.channels.forEach((c, i) => { p.lent[i] = damp(p.lent[i], world.on[i], 11, dt); });
    const hue = (i) => KEY.lent[i % KEY.lent.length];
    for (const c of p.cells.held) {
      if (!seen(c.x)) continue;
      const i = L.chan[c.i] - 1, on = p.lent[i], col = hue(i), x = c.x + 0.5, y = c.y + 0.5;
      if (c.t === T.SHEATH) {
        const k = 1 - on;
        B.box(x, c.y + 0.03, -0.25, 0.48, 0.05, 0.7, KEY.dark, { bevel: 0.03 });
        B.box(x, c.y + 0.08, 0.42, 0.42, 0.03, 0.05, col, { glow: 0.3 + on * 0.8 });
        if (k > 0.04) for (let q = 0; q < 4; q++) K.box(c.x + 0.17 + q * 0.22, c.y + 0.34 * k, q % 2 ? -0.45 : 0.05, 0.11, 0.36 * k, 0.11, KEY.ink, { ink: 1, bevel: 0 });
        continue;
      }
      const solid = c.t === T.GATE ? 1 - on : on, half = lerp(0.1, 0.485, solid);
      if (c.t === T.BRIDGE) {
        // An outline of where it would be, so that it can be asked for.
        if (solid < 0.95 && L.channels[i].need) frame(B, x, y, -0.3, 0.44, 0.022, col, { glow: 0.25 + 0.2 * Math.sin(t * 3 + c.x) });
        if (solid > 0.05) B.box(x, y, -0.35, half, half, 0.82 * solid, mixc(col, KEY.white, 0.25), { bevel: 0.08, gloss: 0.7, glow: 0.3 });
      } else if (solid > 0.03) {
        const bob = Math.sin(t * 2.4 + c.y * 1.3) * 0.015;
        B.box(x, y, -0.3, half + bob, 0.5 * Math.min(1, solid * 1.4), 0.6 * solid, col, { bevel: 0.07, gloss: 0.8, glow: 0.35 });
        B.box(x, y, 0.6 * solid - 0.28, half * 0.5, 0.09, 0.03, KEY.white, { glow: 0.9 });
      }
    }
    L.holds.forEach((h, k) => {
      if (!seen(h.x)) return;
      const i = h.ch, col = hue(i), floor = h.y - 0.5, s = world.s, pressed = world._trodden(h);
      const d = p.sunkIn[k] = damp(p.sunkIn[k], world.isDown(h) ? 1 : 0, 16, dt), call = 0.5 + 0.5 * Math.sin(t * 4 + k);
      B.box(h.x, floor + 0.03, -0.25, 0.72, 0.05, 0.62, KEY.dark, { bevel: 0.03 });
      B.box(h.x, floor + 0.13 - d * 0.08, -0.25, 0.6, 0.08, 0.5, col, { bevel: 0.05, gloss: 0.7, glow: 0.3 + d * 0.9 + (1 - d) * call * 0.4 });
      if (d < 0.5) for (const [q, w] of [[0, 0.17], [0.13, 0.1], [0.24, 0.04]]) B.box(h.x, floor + 0.95 - q - call * 0.12, 0.1, w, 0.05, 0.04, col, { glow: 0.9, bevel: 0.01 });
      this._light(h.x, floor + 0.6, 0.8, 3, scalec(col, 0.35 + d * 0.7));
      // What holds a boss is a line of light, straight to it.
      if (L.boss && i === L.boss.guard && pressed && s.boss.mode !== 'free' && s.boss.mode !== 'sleep') {
        const bx = s.boss.x, by = s.boss.y + L.boss.h * 0.55, n = Math.max(3, Math.round(Math.hypot(bx - h.x, by - floor) / 0.55)), a = Math.atan2(by - floor - 0.4, bx - h.x);
        for (let q = 0; q < n; q++) {
          const u = ((q + t * 5) % n) / n;
          B.box(lerp(h.x, bx, u), lerp(floor + 0.4, by, u) + Math.sin(u * 9 - t * 8) * 0.08, -0.95, 0.15, 0.05, 0.05, col, { rot: a, glow: 1.2, bevel: 0.02 });
        }
      }
      // A thread from the plate to whatever it works.
      const to = p.cells.held.find((c) => L.chan[c.i] - 1 === i);
      if (to) {
        const duet = L.duets.find((q) => q.slot === L.channels[i].slot), y = (duet?.below || !(duet || L.boss) ? floor : (duet || L.boss).y) - 0.55 - (i % 3) * 0.16, x1 = to.x + 0.5, n = Math.max(1, Math.round(Math.abs(x1 - h.x) / 0.8));
        for (let q = 0; q < n; q++) {
          const u = (q + 0.5) / n, run = Math.max(0, 1 - Math.abs(((t * 1.6) % 1.4) - u) * 7);
          B.box(lerp(h.x, x1, u), y, 0.53, 0.22, 0.045, 0.02, col, { glow: d > 0.5 ? 1.1 : 0.12 + run * 0.7, bevel: 0.01 });
        }
        // In a tower it may be on another storey.
        const rise = to.y + 0.5 - y, m = Math.abs(rise) > 1.2 ? Math.round(Math.abs(rise) / 0.8) : 0;
        for (let q = 0; q < m; q++) B.box(x1, y + (rise * (q + 0.5)) / m, 0.53, 0.045, 0.22, 0.02, col, { glow: d > 0.5 ? 1.1 : 0.15, bevel: 0.01 });
      }
    });
    for (const m of L.stands) {
      if (!seen(m.x)) continue;
      const floor = m.y - 0.5, call = Math.abs(Math.sin(t * 2.6));
      for (const f of [-0.2, 0.2]) B.box(m.x + f, floor + 0.02, 0.1, 0.13, 0.03, 0.24, KEY.cubbySmall, { glow: 0.7, bevel: 0.02 });
      for (const [q, w] of [[0, 0.06], [-0.12, 0.14], [-0.24, 0.22]]) B.box(m.x, floor + 1.55 + call * 0.35 + q, 0, w, 0.06, 0.05, KEY.cubbySmall, { glow: 1, bevel: 0.01 });
    }
  }

  /** The spell is over: the thing at the far end bursts, a wave goes back along the course, and the talismans crack. */
  _uncurse(e, world) {
    const p = this.cur;
    if (!e.near) { p.told = 99; return; }
    p.told = 0; p.from = e;
    this.shake(0.9);
    this.ripple = 1; this.rippleAt = [e.x, e.y];
    this.burst(e.x, e.y, 60, 13, [KEY.white, ...KEY.sight, KEY.note], { glow: 1.3 });
    this.burst(e.x, e.y, 22, 9, [KEY.ink], { ink: 1 });
    this.ringOut(e.x, e.y, KEY.white, 36, 16); this.ringOut(e.x, e.y, KEY.sight[0], 26, 10);
    for (const t of world.level.talismans) {
      // Off whoever wore it, in two halves and a good many pieces.
      this.burst(t.x, t.y + 1, 30, 9, [KEY.sight[t.eye], KEY.brass, KEY.white], { glow: 0.9 });
      this.ringOut(t.x, t.y + 1, KEY.sight[t.eye], 24, 9);
    }
    for (const v of this.company.values()) if (v.view.awe > 0.3) { v.view.flash = 1; v.view.kick(10); v.view.cheer = 1.6; if (!this.calm) v.view.spin = Math.PI * 2; }
    if (!e.freed) return;
    this.cubby.flash = 1; this.cubby.kick(11); this.cubby.cheer = 1.6; if (!this.calm) this.cubby.spin = Math.PI * 2;
    this.homing = { t: 0, x: e.x, y: e.y + 1 };
  }

  /** A talisman: a ring of brass with an eye in it. `crack` is how far apart the halves are. */
  _amulet(B, x, y, z, size, eye, crack = 0) {
    const t = this.time, col = KEY.sight[eye], live = crack ? 0 : 1, turn = crack ? 0 : Math.sin(t * 1.1 + eye) * 0.25;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.283 + turn + 0.314, half = Math.cos(a) < 0 ? -1 : 1, lean = crack * half * 0.28;
      const lx = Math.cos(a) * 0.42, ly = Math.sin(a) * 0.42, c = Math.cos(lean), q = Math.sin(lean);
      B.box(x + (lx * c + ly * q + half * crack * 0.2) * size, y + (ly * c - lx * q) * size, z, 0.12 * size, 0.09 * size, 0.09 * size, crack ? scalec(KEY.brass, 0.5) : KEY.brass, { rot: a + 1.571 - lean, bevel: 0.03 * size, gloss: 0.9, glow: live * 0.2 });
    }
    for (const half of [-1, 1]) B.box(x + half * (0.09 + crack * 0.2) * size, y - crack * 0.06 * size, z + 0.02, 0.1 * size, 0.2 * size, 0.08 * size, crack ? scalec(col, 0.3) : col, { rot: -half * crack * 0.6, bevel: 0.03 * size, glow: live * (0.8 + 0.3 * Math.sin(t * 3 + eye)), gloss: 0.8 });
    if (live) { B.box(x, y, z + 0.09 * size, 0.055 * size, 0.13 * size, 0.04 * size, KEY.eye, { bevel: 0.02 * size }); B.box(x + 0.03 * size, y + 0.06 * size, z + 0.13 * size, 0.025 * size, 0.025 * size, 0.02 * size, KEY.white, { glow: 1.2, bevel: 0 }); }
  }

  /** Somebody who can't look away: the talisman on their chest, and wonder all about them. */
  _awe(F, X, dt, x, y, eye, back = 0) {
    const t = this.time, col = KEY.sight[eye];
    this._amulet(F, x + 0.12, y - 0.42, 0.62 - back, 0.34, eye);
    for (let i = 0; i < 7; i++) {
      const a = t * 1.1 + (i / 7) * 6.283, z = Math.sin(a) * 0.75;
      F.box(x + Math.cos(a) * 0.95, y + 0.62 + Math.sin(t * 2 + i * 2) * 0.07, z - back, 0.055, 0.055, 0.055, i % 2 ? col : KEY.white, { rot: 0.785 + a, glow: 1.2, bevel: 0 });
    }
    this._light(x, y + 0.4, 1.2, 5, scalec(col, 0.6));
    // What they see streams out of their eyes, that way.
    if (Math.random() < dt * (this.calm ? 5 : 16)) {
      const p = this._p();
      p.x = x + 0.4; p.y = y + 0.14 + (Math.random() - 0.5) * 0.2; p.z = 0.6 - back; p.vx = 7 + Math.random() * 5; p.vy = (Math.random() - 0.4) * 1.8;
      p.max = p.life = 0.9; p.size = 0.045 + Math.random() * 0.04; p.col = Math.random() < 0.5 ? col : KEY.white; p.glow = 1.4; p.drag = 0.7;
    }
  }

  /** There is something under these feet, whether they can see it or not. */
  _underfoot(B, x, feet) {
    const { level: L, told } = this.cur, cx = Math.floor(x), cy = Math.floor(feet - 0.1), eye = told < 0 && L.veil ? L.veil[cy * L.w + cx] : 0;
    if (eye) B.box(x, feet - 0.02, 0, 0.42, 0.025, 0.42, KEY.white, { glow: 0.7, bevel: 0.01 });
  }

  /** Talismans, the course only they show, the mist under it, and what holds the spell. */
  _spell(p, B, dt, seen) {
    const { level: L, world, cells: C } = p, t = this.time, s = world.s, mine = world.wear;
    p.seeing += dt;
    if (p.told >= 0) p.told += dt;
    const told = p.told, broken = told >= 0, reach = told * 13 + told * told * 14;
    for (const c of C.veiled) {
      if (!seen(c.x)) continue;
      const x = c.x + 0.5, y = c.y + 0.5, eye = L.veil[c.i] - 1, col = KEY.sight[eye], cap = L.veil[c.i + L.w] ? 0 : 1, own = ((c.x * 7 + c.y * 13) % 10) / 10;
      const k = broken ? clamp((reach - Math.hypot(x - p.from.x, y - p.from.y) - own * 2) / 7, 0, 1) : 0;
      if (k < 1 && (mine === eye || (broken && p.sawn === eye))) {
        // Ours to see: bright, edged, and laid out before us from here on.
        const d = Math.max(0, p.seeing * 24 - Math.abs(x - L.talismans[eye].x)), up = smooth(d / 5) * (1 - k), firm = broken ? 1 : p.lent[L.chan[c.i] - 1];
        if (up < 0.02) continue;
        const h = 0.47 * up, bob = Math.sin(t * 2 + c.x * 0.7) * 0.02;
        frame(B, x, y + bob, -0.3, h, 0.03, col, { glow: 1.1 });
        if (firm > 0.05) B.box(x, y + bob, -0.3, h * firm, h * firm, 0.72 * firm, scalec(col, 0.55), { bevel: 0.05, glow: 0.35, gloss: 0.9 });
        if (cap) B.box(x, c.y + 0.95 + bob, -0.3, 0.49 * up, 0.06, 0.8, KEY.white, { glow: 0.75, bevel: 0.02 });
        continue;
      }
      if (k <= 0) continue;
      // In it comes, turning, a shade too big, and then just right. In colour, and there for good.
      const q = 1 - k, big = this.calm ? smooth(k) : 1 + 2.70158 * q * q * -q + 1.70158 * q * q, live = this.calm ? 0 : 1, flare = Math.sin(k * Math.PI);
      const hue = mixc(rainbow((c.x % 24) / 24), KEY.white, 0.12), yy = y + q * q * (3 + own * 5) * live, rot = q * q * 3.1 * (own > 0.45 ? 1 : -1) * live;
      B.box(x, yy, -0.35, 0.485 * big, 0.485 * big, 0.82 * big, hue, { bevel: 0.08, gloss: 0.6, glow: 0.12 + flare * 1.1, rot });
      if (cap) B.box(x, yy + 0.43 * big, -0.35, 0.5 * big, 0.08 * big, 0.86 * big, KEY.white, { bevel: 0.04, glow: 0.15 + flare, rot });
    }
    if (mine >= 0) p.sawn = mine; else if (!broken) p.sawn = -1;
    // Sparks along the front of the wave.
    if (broken && told < REVEAL && dt > 0 && p === this.cur) for (let i = 0; i < (this.calm ? 1 : 7); i++) {
      const q = this._p(), a = Math.random() * 6.283;
      q.x = p.from.x + Math.cos(a) * reach; q.y = p.from.y + Math.sin(a) * reach; q.z = 0.5 + Math.random();
      q.vx = Math.cos(a) * 9; q.vy = Math.sin(a) * 9 + 3; q.max = q.life = 0.5 + Math.random() * 0.4; q.size = 0.06 + Math.random() * 0.1;
      q.col = [KEY.white, ...KEY.sight, KEY.note][i % 5]; q.glow = 1.4; q.grav = 7; q.drag = 1.4;
    }

    // The mist: always moving, the same everywhere, and it tells nobody anything.
    const lift = broken ? 1 - smooth(told / REVEAL) * 0.45 : 1;
    p.mist.forEach((m, i) => {
      if (!seen(m.x)) return;
      for (let j = 0; j < 3; j++) {
        const w = Math.sin(t * (0.5 + j * 0.17) + m.x * (0.55 + j * 0.3) + j * 2) * 0.22;
        B.box(m.x + 0.5 + Math.sin(t * 0.4 + i + j) * 0.3, m.y - 2.3 - j * 0.65 + w, 0.3 - j * 0.75, 0.75, 0.42 * lift, 0.5, mixc(KEY.mist, KEY.white, 0.18 - j * 0.09), { bevel: 0.2, glow: 0.06, rot: w * 0.6 });
      }
    });
    if (!broken && p === this.cur && p.mist.length && Math.random() < dt * (this.calm ? 6 : 22)) {
      // Something is up there. Where, only one of you knows.
      const m = p.mist[Math.floor(Math.random() * p.mist.length)], q = this._p();
      q.x = m.x + Math.random(); q.y = m.y - 1.6 + Math.random() * 6.5; q.z = 0.5; q.vy = 0.5 + Math.random() * 0.7; q.vx = (Math.random() - 0.5) * 0.6;
      q.max = q.life = 0.8 + Math.random() * 0.8; q.size = 0.035 + Math.random() * 0.045; q.col = KEY.sight[Math.floor(Math.random() * L.talismans.length)]; q.glow = 1.2; q.drag = 0;
    }

    for (const k of L.talismans) {
      if (!seen(k.x)) continue;
      const floor = k.y - 0.5, who = world.wearer(k.eye), call = Math.abs(Math.sin(t * 2.6));
      B.box(k.x, floor + 0.1, -0.95, 0.5, 0.1, 0.34, KEY.stone, { bevel: 0.05 });
      B.box(k.x, floor + 0.42, -0.95, 0.24, 0.24, 0.24, KEY.stone, { bevel: 0.05 });
      B.box(k.x, floor + 0.7, -0.95, 0.4, 0.08, 0.3, KEY.brass, { bevel: 0.04, gloss: 0.8 });
      if (broken) this._amulet(B, k.x, floor + 1.2, -0.8, 0.85, k.eye, 0.35 + 0.65 * smooth(told * 2));
      else if (who === null) {
        const y = floor + 1.35 + Math.sin(t * 1.8 + k.eye) * 0.09;
        this._amulet(B, k.x, y, -0.35, 1, k.eye);
        this._light(k.x, y, 0.8, 4.5, scalec(KEY.sight[k.eye], 0.9));
        for (const [q, w] of [[0, 0.17], [0.13, 0.1], [0.24, 0.04]]) B.box(k.x, floor + 2.5 - q - call * 0.14, 0, w, 0.05, 0.04, KEY.sight[k.eye], { glow: 0.9, bevel: 0.01 });
      }
    }

    for (const k of L.smashes) {
      if (!seen(k.x)) continue;
      const floor = k.y - 0.5;
      B.box(k.x, floor + 0.05, -0.2, 0.72, 0.06, 0.6, KEY.stone, { bevel: 0.03 });
      if (broken) { for (const [dx, h, r] of [[-0.34, 0.12, 0.3], [0.05, 0.17, -0.2], [0.36, 0.09, 0.5]]) B.box(k.x + dx, floor + 0.1 + h, -0.2, 0.13, h, 0.16, KEY.stone, { rot: r, bevel: 0.04 }); continue; }
      const beat = 0.5 + 0.5 * Math.sin(t * 3.4), call = Math.abs(Math.sin(t * 2.6));
      B.box(k.x, floor + 0.5, -0.2, 0.3 + beat * 0.02, 0.3 + beat * 0.02, 0.3, KEY.ink, { rot: 0.785, ink: 1, bevel: 0.05 });
      L.talismans.forEach((q, i) => B.box(k.x, floor + 0.5 + (i - (L.talismans.length - 1) / 2) * 0.16, 0.14, 0.17 - Math.abs(i - (L.talismans.length - 1) / 2) * 0.05, 0.045, 0.04, KEY.sight[q.eye], { glow: 0.7 + beat * 0.7, bevel: 0.01 }));
      for (let i = 0; i < 8; i++) { const a = -t * 0.9 + (i / 8) * 6.283; B.box(k.x + Math.cos(a) * 0.66, floor + 0.5 + Math.sin(a) * 0.12, Math.sin(a) * 0.6 - 0.2, 0.06, 0.06, 0.06, KEY.sight[i % L.talismans.length], { rot: a, glow: 0.8, bevel: 0.02 }); }
      for (const [q, w] of [[0, 0.24], [0.14, 0.15], [0.27, 0.06]]) B.box(k.x, floor + 1.95 - q - call * 0.3, 0, w, 0.06, 0.05, KEY.note, { glow: 1, bevel: 0.01 });
      this._light(k.x, floor + 0.7, 1, 4.5, scalec(KEY.sight[0], 0.5 + beat * 0.6));
    }
    if (p === this.cur && s.ground && mine < 0 && s.dead <= 0) this._underfoot(B, s.x, s.y - (s.big ? BIG : SMALL).hh);
  }

  /** A level as it was a moment ago, colours and all. */
  rewind(world) { this.restart(world); this._repaint(world); this.arrive(world); }

  /**
   * One player, two Cubbys, and now it is the other's turn. They keep their colours,
   * and the view goes over by itself.
   */
  become(world, id) {
    const v = this.company.get(id), mine = this.cubby;
    this.cur.world = world;
    if (v) { this.cubby = v.view; v.view = mine; v.was = null; v.hush = true; }
    this.cubby.flash = 1; this.cubby.kick(8);
    this.ringOut(world.s.x, world.s.y, KEY.white, 22, 8);
  }

  /** We have just come out somewhere else: beside the others. */
  land(world, far) {
    if (far) { const { min } = this.cam; this._settle(world); this.cam.min = min; }
    this.arrive(world);
  }

  /** We have just come out of one. */
  arrive(world) {
    const s = world.s;
    this.cubby.reset(s); this.cubby.flash = 1; this.cubby.spin = Math.PI * 2; this.cubby.kick(9);
    this.ringOut(s.x, s.y, KEY.cubbySmall, 26, 9);
    this.shake(0.25);
  }

  /** One of the tries in a replay, ending the way it did. */
  fallen(x, y) { this.burst(x, y, 9, 7, [this.cubby.coat.body, this.cubby.coat.small], {}); }

  _drawParticles(B, dt) {
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      const k = p.life / p.max;
      if (p.home) {
        const e = k * k;
        B.box(p.home.x + p.hx * e, p.home.y + p.hy * e, p.z, p.size, p.size, p.size, p.col, { rot: e * 3, glow: 0.4, bevel: 0.04 });
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d - p.grav * dt; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
      const z = p.size * Math.min(1, k * 2.2) * (p.long ? Math.min(1, (1 - k) * 5) : 1);
      if (z < 0.004) continue;
      B.box(p.x, p.y, p.z, p.long ? p.long * Math.min(1, k * 2) : z, p.flat ? z * 0.3 : z, z, p.col,
        { rot: p.rot, yaw: p.long ? 0 : p.rot * 0.7, glow: p.glow * k, ink: p.ink, group: p.group, bevel: z * 0.3 });
    }
  }
}
