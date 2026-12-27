/**
 * Two Cubbys and one player, who is one of them at a time.
 *
 * A level that takes two has to be finished before it can be sent to anybody, like
 * every other. Its maker does that alone: leave one of them on a plate, become the
 * other, go through, and so on, until both are at the way out. One player's buttons
 * are one recording, which anybody's game can play back and see for itself. What
 * one can do by turns, two can do together.
 *
 * Each of them has a world of its own, as two players would, and they tell each
 * other what players tell each other, only at once.
 */
import { BIG, World } from './world.js';

export const SWAP = 16;                       // the button that no single world knows
const NEAR = 7;                               // how close to the way out both of them have to be

export class Pair {
  constructor(level) {
    this.level = level;
    this.both = ['a', 'b'].map((id) => Object.assign(new World(level), { id }));
    this.turn = 0;
    this.held = false;
    this.out = false;                         // both are at the way out, and it is open
    this._place(this.both[1]);
  }

  /** Whoever is played just now, and the one who waits. */
  get me() { return this.both[this.turn]; }
  get other() { return this.both[1 - this.turn]; }

  /** A step behind where everybody begins, so that it is not standing in the other. */
  _place(w) { Object.assign(w.s, { x: this.level.spawn.x - 1.4, y: this.level.entry.y + BIG.hh + 0.001, vx: 0, vy: 0, big: true, g: 1, ground: true }); }

  /**
   * The one we play is over the line: from here on it counts. Whatever the other has
   * been up to before does not, so that a recording always begins in the same way.
   */
  begin() {
    const w = this.both[1 - this.turn] = Object.assign(new World(this.level), { id: this.other.id, silent: this.me.silent, help: this.me.help });
    this._place(w);
    w.s.started = true;
    w.tick = this.me.tick;
    this.held = false;
  }

  /** @returns {boolean} whether we have just become the other one */
  step(mask) {
    const press = !!(mask & SWAP) && !this.held;
    this.held = !!(mask & SWAP);
    if (press) this.turn = 1 - this.turn;
    const { me, other } = this;
    // Both look first, and then both move.
    const seen = this.both.map(({ s, id }) => (s.dead > 0 || s.horn >= 0 ? [] : [{ id, x: s.x, y: s.y, big: s.big, ground: (s.ground || s.rail >= 0) && s.g > 0 }]));
    const worn = this.both.map((w) => (w.wear >= 0 ? [{ id: w.id, eye: w.wear, at: w.wornAt }] : []));
    this.both.forEach((w, i) => { w.crowd = seen[1 - i]; w.claims = worn[1 - i]; w.waiting = !this.out; w.released = this.out; });
    me.step(mask & 15);
    other.step(0);
    for (const [w, k] of [[me, other], [other, me]]) { if (w.s.won) continue; w.gift(k.found, k.s.doors); w.settle(k.solved, k.latched); }
    if (!this.out && me.open && this.both.every((w) => this._near(w))) { this.out = true; me.emit('open', { x: this.level.exit.x, y: this.level.exit.y }); }
    return press;
  }

  _near(w) { return w.s.dead <= 0 && w.s.x > w.w - NEAR && Math.abs(w.s.y - this.level.exit.y) < 5; }
}
