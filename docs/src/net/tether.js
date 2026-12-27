/**
 * Who is tied to whom, and where the other end of each rope is.
 *
 * Nobody decides it. Everybody sorts the same names, so everybody gets the same
 * row, and each game holds only the ends of its own Cubby. Whoever opens a menu,
 * falls silent, or goes elsewhere is not in the row: the rope lets go of them and
 * joins up the two on either side.
 *
 * What we know of a friend is old by the time it is here. They are somewhere
 * between where they last said they were and where they were heading, and the rope
 * goes to whichever point between the two is nearest us. So being wrong about
 * them makes it slacker, never tighter, and nobody is tugged by a guess.
 */
import { LENGTH, clear, lie } from '../sim/rope.js';
import { SMALL } from '../sim/world.js';

const SILENT = 3600;                    // ms unheard from before the rope lets go. Somebody standing still speaks up every 1200, and one or two may go missing
const AHEAD = 0.35;                     // seconds at most that anybody is thought ahead
const EASE = 14;                        // how quickly our idea of them follows the news
const REEL = 3;                         // tiles a second a long rope is taken in by
const TOO_FAR = 4;                      // tiles too far for the rope, for this long, and somebody is fetched
const PATIENCE = 2.4;

export class Tether {
  constructor() { this.ends = new Map(); this.long = 0; }

  /** Everybody in the row, in order. `me` stands for us. */
  static row(net, me, now) {
    const all = net.here().filter((f) => !f.resting && now - f.at < SILENT);
    return [...all.map((f) => ({ id: f.id, f })), { id: me, f: null }].sort((a, b) => (a.id < b.id ? -1 : 1));
  }

  /**
   * Once a frame, before the steps.
   * @param {object} o net, world, now, dt, `out` whether we are in the row ourselves, and `fit` from their layout to ours
   * @returns {object|null} a friend to go to, if we are the one who has been left behind
   */
  update({ net, world: w, now, dt, out = false, fit }) {
    const s = w.s, L = w.level, me = net.office.me || '', row = out ? [] : Tether.row(net, me, now), i = row.findIndex((k) => !k.f), kept = new Set();
    w.ropes = [];
    w.row = row.map((k) => k.id);
    w.refuge = this._refuge(w, row, now, fit);
    let lost = null;
    for (const k of [row[i - 1], row[i + 1]]) {
      if (!k) continue;
      const p = k.f.ahead(now, this._lag(net, k.f), (n) => w.movers[n] || null), x = p.dead || p.hidden || s.dead > 0 || s.horn >= 0 || s.won ? null : fit(p, L);
      if (x === null) continue;
      // Not through a wall, nor into the ground.
      let hx = x + p.dx, hy = p.y + p.dy;
      if (!clear(L, x, p.y, hx, hy)) { hx = x; hy = p.y; }
      const vx = hx - x, vy = hy - p.y, vv = vx * vx + vy * vy, u = vv < 1e-6 ? 0 : Math.max(0, Math.min(1, ((s.x - x) * vx + (s.y - p.y) * vy) / vv));
      const tx = x + vx * u, ty = p.y + vy * u;
      let e = this.ends.get(k.id);
      if (!e || e.level !== L) {
        // Tied afresh: as long as it has to be, and then taken in.
        const way = lie(L, s.x, s.y, tx, ty, 6);
        // But nobody is reeled in across half a level. They are fetched first.
        if (!way || way.len > LENGTH + TOO_FAR) { if (p.ground && this._behind(L, s, { id: k.id, x: tx, y: ty }, me)) { lost = k.f; this.long = Math.max(this.long, PATIENCE - 0.5); } continue; }
        e = { level: L, r: { id: k.id, x: tx, y: ty, ax: hx, ay: hy, firm: p.ground, len: Math.max(LENGTH, way.len + 0.2), strain: 0 } };
        this.ends.set(k.id, e);
      }
      const { r } = e;
      if (Math.abs(tx - r.x) + Math.abs(ty - r.y) > 5) { r.x = tx; r.y = ty; }
      const q = 1 - Math.exp(-EASE * dt);
      r.x += (tx - r.x) * q; r.y += (ty - r.y) * q;
      // Halfway from one place to another it may be inside something. Then it is where they said.
      if (!clear(L, r.x, r.y, r.x, r.y)) { r.x = tx; r.y = ty; }
      r.ax = hx; r.ay = hy; r.firm = p.ground;
      r.len = Math.max(LENGTH, r.len - REEL * dt);
      kept.add(k.id);
      w.ropes.push(r);
      const way = lie(L, s.x, s.y, r.x, r.y, 5);
      if ((!way || way.len > LENGTH + TOO_FAR) && p.ground && this._behind(L, s, r, me)) lost = k.f;
    }
    for (const id of this.ends.keys()) if (!kept.has(id)) this.ends.delete(id);
    this.long = lost ? this.long + dt : 0;
    if (this.long < PATIENCE || !w.refuge) return null;
    this.long = 0;
    return lost;
  }

  /** Of two who are too far apart, the one with further to go is fetched. Both games ask, and get opposite answers. */
  _behind(L, s, r, me) {
    const up = L.data.up ? 1 : 0, mine = up ? s.y : s.x, theirs = up ? r.y : r.x;
    return Math.abs(mine - theirs) > 0.5 ? mine < theirs : me > r.id;
  }

  /** Seconds a message takes from them to us: half their way there and back, and half ours. */
  _lag(net, f) { return Math.min(AHEAD, ((f.line ?? 160) + (net.office.line?.ms ?? 160)) / 2000); }

  /** Where the nearest friend is standing, for whoever falls. */
  _refuge(w, row, now, fit) {
    let best = null, near = Infinity;
    for (const { f } of row) {
      if (!f) continue;
      const p = f.poses.at(-1);
      if (!p || f.down) continue;
      for (const k of f.footings().slice(0, 12)) {
        const x = fit(k, w.level);
        if (x === null || !w.firm(x, k.y) || !w.free(x, k.y + SMALL.hh + 0.03, SMALL.hw, SMALL.hh)) continue;
        const d = Math.abs(x - w.s.x) + Math.abs(k.y - w.s.y);
        if (d < near) { near = d; best = { x, y: k.y, id: f.id }; }
        break;
      }
    }
    return best;
  }
}
