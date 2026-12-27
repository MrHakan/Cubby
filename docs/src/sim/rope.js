/**
 * A rope between two Cubbys, seen from one end.
 *
 * Every player's game only ever pulls its own Cubby. The friend at the other end
 * is a place: where they were a moment ago, as far as anybody here knows. Two
 * games pull on each other over a line that takes a while, and that is why the
 * rope is soft, and why it swallows more than it gives back. The damping along
 * it is measured against the world, not against the friend, and with C squared
 * at least 2K no delay whatever can make the two ends work each other up. Across
 * the rope nothing is damped, so a swing is a swing, as long as the friend at the
 * other end is standing. In a string of people who all hang, it is.
 *
 * It lies round corners. What is measured is the shortest way from one to the
 * other past anything solid, so whoever hangs under a ledge is pulled at the lip
 * of it, and nobody is ever pulled at a wall.
 *
 * Nothing in here but sums and square roots, like the rest of the simulation.
 */
import { T } from './level.js';

export const LENGTH = 7;                // tiles, from middle to middle, hanging loose
const K = 60;                           // how hard it pulls, for each tile too far
const C = 11;                           // and how much it swallows
const MOST = 190;                       // it never pulls harder than this
const LIGHT = 0.55;                     // what a small one weighs, next to a big one
export const HOLD = 150;                // what a big one with its heels dug in stands up to, if somebody hangs from it
export const EASY = 60;                 // and if they stand: then both give a little, until it is no more than tight
export const SLIP = 46;                 // and a small one, before friction gives
export const DOZE = 20 * 120;           // steps without a button before somebody is a sack to be towed
export const SACK = 25;
export const TUG = 112;                 // and what somebody running against it feels at most: a little more than legs
export const LEGS = 0.65;               // and somebody walking off with a weight feels this much of it
export const SWING = 19;                // how hard anybody can lean into a swing
export const FASTEST = 13;
export const STILL = 3;                 // two who hang from each other hear of it too late to swing in time: this settles them
export const HEAVE = 2.1;               // a slam on a tight rope is this much more weight
const CLIMB = 4.6;                      // tiles a second, hand over hand
const SHORTEST = 0.8;
const OFF = 0.04;                       // how far off a corner it lies

/** What it lies round. Things that come and go it passes through. */
const hard = (t) => t === T.SOLID || t === T.SLICK || t === T.KEY;
const solid = (L, x, y) => x >= 0 && y >= 0 && x < L.w && y < L.h && hard(L.tiles[y * L.w + x]);

/** Is there nothing between these two points? Every cell on the way is looked at. */
export function clear(L, ax, ay, bx, by) {
  let x = Math.floor(ax), y = Math.floor(ay);
  const x1 = Math.floor(bx), y1 = Math.floor(by), dx = bx - ax, dy = by - ay, sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const ix = dx ? Math.abs(1 / dx) : Infinity, iy = dy ? Math.abs(1 / dy) : Infinity;
  let tx = dx ? (dx > 0 ? x + 1 - ax : ax - x) * ix : Infinity, ty = dy ? (dy > 0 ? y + 1 - ay : ay - y) * iy : Infinity;
  for (let n = Math.abs(x1 - x) + Math.abs(y1 - y); ; n--) {
    if (solid(L, x, y)) return false;
    if (n <= 0) return true;
    if (tx < ty) { x += sx; tx += ix; } else { y += sy; ty += iy; }
  }
}

/** Corners in this box that a rope could lie round, just clear of the block. */
function corners(L, x0, y0, x1, y1) {
  const out = [];
  for (let y = Math.max(0, y0); y <= Math.min(L.h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(L.w - 1, x1); x++) {
    if (!solid(L, x, y)) continue;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      if (solid(L, x + sx, y) || solid(L, x, y + sy) || solid(L, x + sx, y + sy)) continue;
      out.push({ x: x + (sx > 0 ? 1 + OFF : -OFF), y: y + (sy > 0 ? 1 + OFF : -OFF) });
    }
  }
  return out;
}

const far = (a, b) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));

/**
 * The way a rope lies, pulled straight.
 * @returns {{pts:{x:number,y:number}[], len:number}|null} null if there is no way at all near here
 */
export function lie(L, ax, ay, bx, by, reach = 4) {
  const a = { x: ax, y: ay }, b = { x: bx, y: by };
  if (clear(L, ax, ay, bx, by)) return { pts: [a, b], len: far(a, b) };
  if (solid(L, Math.floor(bx), Math.floor(by)) || solid(L, Math.floor(ax), Math.floor(ay))) return null;
  const nodes = [a, b, ...corners(L, Math.floor(Math.min(ax, bx)) - reach, Math.floor(Math.min(ay, by)) - reach, Math.floor(Math.max(ax, bx)) + reach, Math.floor(Math.max(ay, by)) + reach)];
  const n = nodes.length, dist = new Float64Array(n).fill(Infinity), from = new Int16Array(n).fill(-1), done = new Uint8Array(n), left = nodes.map((k) => far(k, b));
  dist[0] = 0;
  for (;;) {
    let i = -1, best = Infinity;
    for (let k = 0; k < n; k++) if (!done[k] && dist[k] + left[k] < best) { best = dist[k] + left[k]; i = k; }
    if (i < 0) return null;
    if (i === 1) break;
    done[i] = 1;
    const p = nodes[i];
    for (let k = 1; k < n; k++) {
      if (done[k]) continue;
      const d = dist[i] + far(p, nodes[k]);
      if (d < dist[k] && clear(L, p.x, p.y, nodes[k].x, nodes[k].y)) { dist[k] = d; from[k] = i; }
    }
  }
  const pts = [];
  for (let i = 1; i >= 0; i = from[i]) pts.unshift(nodes[i]);
  return { pts, len: dist[1] };
}

/**
 * What the ropes do to this Cubby, this step.
 *
 * `world.ropes` holds { id, x, y, ax, ay, len, firm }: the other end, where it may be by now,
 * how long it is, and whether they stand on something. Each gets a `strain`, for whoever draws it.
 * @returns {{x:number, y:number, taut:boolean, hang:boolean, weight:boolean, scramble:number, leash:number}}
 * a pull, as an acceleration; whether it is somebody hanging; which way there may be a ledge to be pulled over; and how
 * much of a step in the direction `ax` the rope still leaves us
 */
export function tug(world, climbing, ax, dt) {
  const s = world.s, L = world.level, m = s.big ? 1 : LIGHT, out = world._tug || (world._tug = {});
  out.x = out.y = 0; out.taut = out.hang = false; out.scramble = 0; out.leash = 1; out.weight = false;
  if (s.ground) s.reel = 0;
  let most = 0, side = 0;
  for (const r of world.ropes) {
    const way = lie(L, s.x, s.y, r.x, r.y);
    r.strain = 0;
    if (ax && r.firm) out.leash = Math.min(out.leash, leash(L, s, r, ax));
    if (!way || way.len < 1e-6) continue;
    const q = way.pts[1], d = far(way.pts[0], q) || 1, nx = (q.x - s.x) / d, ny = (q.y - s.y) / d;
    // Only the end somebody is hanging from is climbed.
    const above = r.y - s.y > 0.6 && ny > 0.2, len = above || r.y - s.y > -0.6 ? Math.max(SHORTEST, r.len - s.reel) : r.len, over = way.len - len;
    if (over <= 0) continue;
    const pull = Math.min(MOST, K * over - C * (s.vx * nx + s.vy * ny));
    r.strain = Math.min(1, over / 1.9);
    if (pull <= 0) continue;
    out.taut = true;
    if (!r.firm) out.weight = true;
    out.x += (pull * nx) / m; out.y += (pull * ny) / m;
    if (!s.ground && above) out.hang = true;
    if (!s.ground && pull > most && ny > -0.3) { most = pull; side = nx > 0 ? 1 : -1; }
  }
  if (out.hang && climbing) s.reel = Math.min(LENGTH - SHORTEST, s.reel + CLIMB * dt);
  if (climbing || most > 58 * m) out.scramble = side;
  return out;
}

/**
 * Walking away from a friend gets heavier before the rope is tight, and here the
 * guess about where they are going does count: two people running apart would
 * otherwise only hear of each other when it is too late. It can't pull anybody.
 */
function leash(L, s, r, ax) {
  const dx = r.ax - s.x, dy = r.ay - s.y;
  if (dx * dx + dy * dy < (r.len - 1.2) * (r.len - 1.2) || dx * ax > 0) return 1;
  const way = lie(L, s.x, s.y, r.ax, r.ay);
  if (!way || (way.pts[1].x - s.x) * ax > 0) return 1;
  return Math.max(0, Math.min(1, (r.len + 1 - way.len) / 2));
}
