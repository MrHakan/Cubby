/**
 * A level solver: weighted A* over the real simulation.
 *
 * Each node is a full world state; each edge holds one combination of buttons
 * for a few steps. Distance-to-go comes from a flood fill of the level, so the
 * search is pulled along corridors rather than through walls. What comes out
 * is a list of key presses that finishes the level — a proof, and a par time.
 */
import { World, IN, DT, BIG, SMALL } from '../docs/src/sim/world.js';
import { untilRest } from '../docs/src/sim/boss.js';
import { T } from '../docs/src/sim/level.js';

const { LEFT, RIGHT, JUMP, SHIFT } = IN;
const DIRS = [0, LEFT, RIGHT];

class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(n) {
    const a = this.a; a.push(n);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= n.f) break; a[i] = a[p]; i = p; }
    a[i] = n;
  }
  pop() {
    const a = this.a, top = a[0], n = a.pop();
    if (a.length) {
      let i = 0; const L = a.length;
      for (;;) {
        let c = i * 2 + 1; if (c >= L) break;
        if (c + 1 < L && a[c + 1].f < a[c].f) c++;
        if (a[c].f >= n.f) break;
        a[i] = a[c]; i = c;
      }
      a[i] = n;
    }
    return top;
  }
}

/** Dijkstra flood from a point; thorns are passable but dear. */
function flood(level, tx, ty, doors, on) {
  const { w, h, tiles } = level;
  const H = h + 6;
  const dist = new Float64Array(w * H).fill(Infinity);
  const heap = new Heap();
  const cost = (x, y) => {
    if (x < 0 || x >= w || y < 0 || y >= H) return Infinity;
    if (y >= h) return 1.2;
    const t = tiles[y * w + x];
    if (t === T.SOLID || t === T.SLICK || t === T.SPRING) return Infinity;
    if ((t === T.DOOR_A && !(doors & 1)) || (t === T.DOOR_B && !(doors & 2))) return Infinity;
    if (t >= T.THORN_U && t <= T.THORN_R) return 6;
    if (t >= T.GATE) {
      const held = on[level.chan[y * w + x] - 1];
      if (t === T.SHEATH) return held ? 1 : 40;
      if ((t === T.GATE) !== !!held) return Infinity;
    }
    if (t === T.CRACK) return 1.5;
    return 1;
  };
  const s = Math.floor(ty) * w + Math.floor(tx);
  dist[s] = 0; heap.push({ f: 0, i: s });
  while (heap.size) {
    const { f, i } = heap.pop();
    if (f > dist[i]) continue;
    const x = i % w, y = (i / w) | 0;
    for (const [dx, dy, l] of [[1,0,1],[-1,0,1],[0,1,1],[0,-1,1],[1,1,1.42],[-1,1,1.42],[1,-1,1.42],[-1,-1,1.42]]) {
      const nx = x + dx, ny = y + dy;
      const c = cost(nx, ny);
      if (c === Infinity) continue;
      if (dx && dy && (cost(nx, y) === Infinity || cost(x, ny) === Infinity)) continue;
      const nf = f + l * c;
      const j = ny * w + nx;
      if (nf < dist[j]) { dist[j] = nf; heap.push({ f: nf, i: j }); }
    }
  }
  return dist;
}

export function solve(level, { budget = 300000, hold = 8, greed = 2.2, wantGrace = false, from = null, setup = null, goal = null, post = null, referee = null, done = null, onProgress } = {}) {
  const world = new World(level);
  if (from) world.load(from);
  setup?.(world);                       // who else is there, and what is open
  world.silent = true;
  const { w, h } = level;
  const H = h + 6;
  const N = goal ? 0 : level.notes.length;
  const targets = goal ? [] : [...level.notes];
  const there = done ? () => done(world) : goal?.test ? () => goal.test(world) : () => { const s = world.s; return s.ground && Math.abs(s.x - goal.x) < 0.45 && Math.abs(s.y - (s.big ? BIG : SMALL).hh - goal.y) < 0.2; };
  const gr = wantGrace ? level.graces : [];
  const plates = [];
  level.tiles.forEach((t, i) => {
    if (t === T.PLATE_A) plates.push({ x: i % w + 0.5, y: ((i / w) | 0) + 0.5, bit: 1 });
    if (t === T.PLATE_B) plates.push({ x: i % w + 0.5, y: ((i / w) | 0) + 0.5, bit: 2 });
  });
  const cache = new Map();
  const field = (key, t, doors) => {
    const k = key + ':' + doors;
    let f = cache.get(k);
    if (!f) cache.set(k, f = flood(level, t.x, t.y, doors, world.on));
    return f;
  };
  const timed = level.movers.length > 0 || level.walkers.length > 0 || level.horns.length > 0 || level.tiles.some((t) => t === T.BEAT_A || t === T.BEAT_B || t === T.PISTON || t === T.DRUM);

  // Rough length of the tour still to do: nearest remaining note, then on.
  // In a fight there is no map to follow. Survive until it rests, be near it
  // when it does, and pick up what it drops.
  const fight = (s) => {
    if (post) {
      // Holding, not hitting: be on the plate by the time it needs to be held.
      const wait = untilRest(world), d = Math.abs(post.x - s.x) + Math.abs(post.y - (s.y - (s.big ? BIG.hh : SMALL.hh)));
      return (s.boss.mode === 'sleep' ? 250 : 12 + wait * 11) + d * (wait < 1.6 ? 2.5 : 0.3) + (level.boss.hits - s.boss.hits) * 140;
    }
    let left = 0, best = Infinity;
    for (let i = 0; i < N; i++) {
      if (s.notes & (1 << i)) continue;
      left++;
      const n = s.loose[i];
      if (n) best = Math.min(best, Math.abs(n.x - s.x) + Math.abs(n.y - s.y));
    }
    const owed = N - s.boss.hits;
    if (best === Infinity) {
      const b = s.boss, wait = untilRest(world), dx = Math.abs(b.x - s.x), feet = s.y - (s.big ? BIG.hh : SMALL.hh);
      const over = Math.max(0, b.y + level.boss.h + 0.3 - feet);
      // Somebody has to wake it up.
      best = b.mode === 'sleep' ? 250 + dx : 12 + wait * 11 + dx * (wait < 1 ? 0.9 : 0.12) + (wait < 0.6 && !(s.vy < 0 && over === 0) ? over * 0.8 : 0)
        // Standing on a ledge right above it is close, and no use at all.
        + (wait < 0.6 && over === 0 && s.ground ? 14 : 0);
    }
    return best + owed * 70 + left * 70;
  };

  const hfun = (s) => {
    if (s.boss && s.notes !== (1 << N) - 1) return fight(s);
    const cx = Math.min(w - 1, Math.max(0, Math.floor(s.x)));
    const cy = Math.min(H - 1, Math.max(0, Math.floor(s.y)));
    const idx = cy * w + cx;
    let best = Infinity, left = 0;
    for (let i = 0; i < N; i++) {
      if (s.notes & (1 << i)) continue;
      left++;
      const d = field('n' + i, targets[i], s.doors)[idx];
      if (d < best) best = d;
    }
    for (let i = 0; i < gr.length; i++) {
      if (s.graces & (1 << i)) continue;
      left++;
      const d = field('g' + i, gr[i], s.doors)[idx];
      if (d < best) best = d;
    }
    if (goal) best = field('goal', goal, 0)[idx];
    else if (left === 0) best = field('exit', { x: w - 0.5, y: level.exit.y + 0.5 }, s.doors)[idx];
    if (best === Infinity) {
      for (const p of plates) if (!(s.doors & p.bit)) best = Math.min(best, 30 + field('p' + p.bit, p, s.doors)[idx]);
    }
    if (best === Infinity) best = 400;
    // Worth more than any walk to the next one, or the search would rather
    // hover beside a note than take it.
    return best + left * (w + h);
  };

  const seen = new Set();
  const key = (s, tick) => {
    const q = 3;
    let k = `${Math.round(s.x * q)},${Math.round(s.y * q)},${Math.round(s.vx / 5)},${Math.round(s.vy / 5)},` +
      `${s.big ? 1 : 0}${s.charge ? 1 : 0}${s.slam ? 1 : 0}${s.ground ? 1 : 0}${s.g > 0 ? 1 : 0}${s.horn >= 0 ? 'h' + Math.floor(s.hornT * 20) : ''}${s.rail >= 0 ? 'r' + Math.round(s.railV) : ''},${s.notes},${s.doors},${s.graces}`;
    if (s.boss) k += `,${s.boss.hits}${s.boss.mode[0]}${s.boss.i},${Math.floor(s.boss.t * 7)},${Math.round(s.boss.x)},${s.shots.length}`;
    else if (s.shots.length) k += `,s${s.shots.length}`;
    if (world.ropes.length) k += `,${Math.round(s.reel)}`;
    if (timed) k += ',' + (Math.floor(tick * DT * level.bpm / 60 * 1) & 15);
    return k;
  };

  /** Every press worth trying from here, as [first step, the rest, fresh jump]. */
  const choices = (s) => {
    // On a rope the button always does something: it climbs.
    const tied = world.ropes.length > 0 && !s.ground;
    const canJump = tied || s.ground || s.coyote > 0 || s.wall !== 0 || s.wcoyote > 0;
    const jumpHeld = (s.prev & JUMP) !== 0, opts = [];
    for (const d of DIRS) {
      opts.push([d, d]);
      if (jumpHeld && (tied || s.vy * s.g > 0)) opts.push([d | JUMP, d | JUMP]);
      if (canJump) opts.push([d | JUMP, d | JUMP, true]);
      opts.push([d | SHIFT, d]);
      if (jumpHeld && s.vy * s.g > 0) opts.push([d | SHIFT | JUMP, d | JUMP]);
    }
    return opts;
  };
  /** Play one choice from a snapshot. Null if it ends badly. */
  let arrived = false;
  const play = (snap, [first, rest, fresh]) => {
    world.load(snap);
    // A new press needs the button to have come up first.
    const lift = ((fresh ? JUMP : 0) | (first & SHIFT)) & world.s.prev;
    const masks = [];
    if (lift) masks.push(rest & ~lift);
    masks.push(first);
    while (masks.length < hold) masks.push(rest);
    for (let i = 0; i < masks.length; i++) {
      world.step(masks[i]);
      referee?.(world);
      if (world.s.dead > 0) return null;
      if (post && world.s.boss.mode === 'free') { masks.length = i + 1; arrived = true; break; }
      if (goal && there()) { masks.length = i + 1; arrived = true; break; }
      if (world.s.won) {
        if (gr.length && world.s.graces !== (1 << gr.length) - 1) return null;     // left without it
        masks.length = i + 1;
        break;
      }
    }
    return masks;
  };

  if (level.boss && !world.open) return brawl();

  /**
   * Fights are searched by time instead of by distance: at every moment, keep
   * the most promising futures that are still alive, and drop the rest.
   */
  function brawl() {
    const WIDTH = budget >= 100000 ? 260 : 110;
    let layer = [{ snap: world.save(), parent: null, seg: null }], expanded = 0;
    for (let depth = 0; depth < (75 * 120) / hold && layer.length; depth++) {
      const born = new Map();
      for (const node of layer) {
        for (const c of choices(node.snap.s)) {
          const seg = play(node.snap, c);
          if (!seg) continue;
          expanded++;
          // With the fight over, a grace note is only a walk away.
          if (gr.length && world.open) {
            const rest = solve(level, { budget, hold, greed, wantGrace, from: world.save() });
            return { ...rest, expanded: expanded + rest.expanded, inputs: rest.ok ? [...trace({ parent: node, seg }), ...rest.inputs] : null };
          }
          if (world.s.won || arrived) return { ok: true, expanded, inputs: trace({ parent: node, seg }), time: world.tick * DT };
          const k = key(world.s, 0), h = hfun(world.s), was = born.get(k);
          if (!was || h < was.h) born.set(k, { snap: world.save(), parent: node, seg, h });
        }
      }
      // Spread the bets across the floor: if everyone stands in the best spot,
      // one landing ends every future at once.
      const crowd = new Map();
      layer = [];
      for (const n of [...born.values()].sort((a, b) => a.h - b.h)) {
        const spot = Math.floor(n.snap.s.x / 2.5), here = crowd.get(spot) || 0;
        if (here >= WIDTH / 7) continue;
        crowd.set(spot, here + 1);
        layer.push(n);
        if (layer.length >= WIDTH) break;
      }
    }
    const b = layer[0]?.snap.s;
    return { ok: false, expanded, stuckAt: b ? { x: +b.x.toFixed(1), notes: b.notes, hits: b.boss.hits, mode: b.boss.mode } : 'no survivors' };
  }

  const open = new Heap();
  const start = { snap: world.save(), f: hfun(world.s) * greed / 9, t: 0, parent: null, input: 0 };
  open.push(start);
  if (goal && !Number.isFinite(field('goal', goal, 0)[Math.floor(world.s.y) * w + Math.floor(world.s.x)])) return { ok: false, expanded: 0, stuckAt: 'shut in' };
  let expanded = 0, bestH = Infinity, bestNode = start;

  while (open.size && expanded < budget) {
    const node = open.pop();
    expanded++;
    for (const c of choices(node.snap.s)) {
      const seg = play(node.snap, c);
      if (!seg) continue;
      if (world.s.won || arrived) {
        return { ok: true, expanded, inputs: trace({ parent: node, seg }), time: world.tick * DT };
      }
      const k = key(world.s, world.tick);
      if (seen.has(k)) continue;
      seen.add(k);
      const hh = hfun(world.s);
      const t = world.tick * DT;
      const child = { snap: world.save(), t, f: t + hh * greed / 9, parent: node, seg };
      if (hh < bestH) { bestH = hh; bestNode = child; onProgress?.(child, hh, expanded); }
      open.push(child);
    }
  }
  const b = bestNode.snap.s;
  return { ok: false, expanded, stuckAt: { x: +b.x.toFixed(1), y: +b.y.toFixed(1), notes: b.notes, doors: b.doors, big: b.big }, h: bestH, exhausted: open.size === 0 };
}

/** Join the path's segments into one input mask per step. */
function trace(end) {
  const segs = [];
  for (let n = end; n && n.seg; n = n.parent) segs.push(n.seg);
  return segs.reverse().flat();
}

/** Play a list of input masks from the start. */
export function replay(level, inputs) {
  const world = new World(level);
  world.silent = true;
  for (const m of inputs) {
    world.step(m);
    if (world.s.won) break;
  }
  return world;
}

export { BIG, SMALL };
