/**
 * A level solver: weighted A* over the real simulation.
 *
 * Each node is a full world state; each edge holds one combination of buttons
 * for a few steps. Distance-to-go comes from a flood fill of the level, so the
 * search is pulled along corridors rather than through walls. What comes out
 * is a list of key presses that finishes the level — a proof, and a par time.
 */
import { World, IN, DT, BIG, SMALL } from '../docs/src/sim/world.js';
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
function flood(level, tx, ty, doors) {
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

export function solve(level, { budget = 300000, hold = 8, greed = 2.2, wantGrace = false, onProgress } = {}) {
  const world = new World(level);
  world.silent = true;
  const { w, h } = level;
  const H = h + 6;
  const N = level.notes.length;
  const targets = [...level.notes];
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
    if (!f) cache.set(k, f = flood(level, t.x, t.y, doors));
    return f;
  };
  const timed = level.movers.length > 0 || level.tiles.some((t) => t === T.BEAT_A || t === T.BEAT_B || t === T.PISTON);

  // Rough length of the tour still to do: nearest remaining note, then on.
  const hfun = (s) => {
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
    if (left === 0) best = field('exit', { x: w - 0.5, y: level.exit.y + 0.5 }, s.doors)[idx];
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
      `${s.big ? 1 : 0}${s.charge ? 1 : 0}${s.slam ? 1 : 0}${s.ground ? 1 : 0}${s.g > 0 ? 1 : 0},${s.notes},${s.doors},${s.graces}`;
    if (timed) k += ',' + (Math.floor(tick * DT * level.bpm / 60 * 1) & 15);
    return k;
  };

  const open = new Heap();
  const start = { snap: world.save(), f: hfun(world.s) * greed / 9, t: 0, parent: null, input: 0 };
  open.push(start);
  let expanded = 0, bestH = Infinity, bestNode = start;

  while (open.size && expanded < budget) {
    const node = open.pop();
    expanded++;
    const { s } = node.snap;
    // Only consider presses that would do something from here.
    const canJump = s.ground || s.coyote > 0 || s.wall !== 0 || s.wcoyote > 0;
    const jumpHeld = (s.prev & JUMP) !== 0;
    const opts = [];
    for (const d of DIRS) {
      opts.push([d, d]);
      if (jumpHeld && s.vy * s.g > 0) opts.push([d | JUMP, d | JUMP]);
      if (canJump) opts.push([d | JUMP, d | JUMP, true]);
      opts.push([d | SHIFT, d]);
      if (jumpHeld && s.vy * s.g > 0) opts.push([d | SHIFT | JUMP, d | JUMP]);
    }
    for (const [first, rest, fresh] of opts) {
      world.load(node.snap);
      // A new press needs the button to have come up first.
      const lift = ((fresh ? JUMP : 0) | (first & SHIFT)) & world.s.prev;
      const masks = [];
      if (lift) masks.push(rest & ~lift);
      masks.push(first);
      while (masks.length < hold) masks.push(rest);
      let dead = false, i = 0;
      for (; i < masks.length; i++) {
        world.step(masks[i]);
        if (world.s.dead > 0) { dead = true; break; }
        if (world.s.won) { masks.length = i + 1; break; }
      }
      if (dead) continue;
      const seg = masks;
      if (world.s.won) {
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
