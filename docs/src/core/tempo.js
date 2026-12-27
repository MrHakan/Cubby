/**
 * How much picture a device can be asked for, and how often.
 *
 * Nobody can know beforehand, so it is tried: too slow for a while, and there is
 * a little less of it; smooth for a while, and there is a little more, unless that
 * has just gone wrong. What was found out is kept for the next visit, so a slow
 * phone does not have to stumble every time it starts.
 */
const STEPS = [0.5, 0.6, 0.72, 0.86, 1];        // how much of the picture's width is drawn
const FINE = 3;                                 // from this step on with everything in it
const SLOW = 1 / 45, CRAWL = 1 / 38;            // seconds a frame
const TRY = 12;                                 // seconds of smooth running before more is tried

export class Tempo {
  /** @param {number|null} step what was found out last time */
  constructor(step = null) {
    this.top = STEPS.length - 1;                // as far as it may go
    this.step = Number.isInteger(step) && step >= 0 && step <= this.top ? step : this.top;
    this.slow = 0; this.fast = 0;
    this.wait = TRY; this.since = Infinity;     // how long until more is tried, and since when it last was
    this.half = false;                          // even at the least it is too much: thirty a second, but evenly
    this.crawl = 0; this.gone = 0;
    this.beat = [];                             // the time between two pictures the screen could show
    this.rate = 0;
  }

  get scale() { return STEPS[this.step]; }
  get fine() { return this.step >= FINE; }

  /** Not above this, whatever happens. */
  limit(top) { this.top = top; this.step = Math.min(this.step, top); }

  /**
   * Every time the screen is ready. @param {number} gap seconds since the last time
   * @param {{quick?:boolean, idle?:boolean}} o whether every frame of a quick screen is wanted, and whether nothing is going on
   * @returns {boolean} whether to draw this one
   */
  due(gap, { quick = false, idle = false } = {}) {
    if (gap > 0.002 && gap < 0.05) { this.beat.push(gap); if (this.beat.length > 60) { this.rate = [...this.beat].sort((a, b) => a - b)[20]; this.beat.length = 0; } }
    // A screen of 120 a second takes twice the work of one of 60, and a phone gets twice as warm.
    const pace = this.half || idle ? 1 / 30 : this.rate && this.rate < 1 / 105 && !quick ? 1 / 60 : 0;
    // By the clock and not by turns: a screen that is late already must not be made to wait for another.
    this.gone += gap;
    if (this.gone < pace - 0.004) return false;
    this.gone = 0;
    return true;
  }

  /**
   * After a frame that was drawn. @param {number} raw seconds since the one before
   * @param {() => boolean} [relief] something else that could be given up first, if there is anything left
   * @returns {boolean} whether something has changed
   */
  took(raw, relief = null) {
    if (raw <= 0 || raw > 0.4) return false;
    const bad = raw > (this.half ? SLOW * 2 : SLOW);
    this.since += raw;
    if (bad) { this.slow += raw; this.fast = 0; } else { this.slow = Math.max(0, this.slow - raw * 2); this.fast += raw; }
    this.crawl = this.step === 0 && !this.half && raw > CRAWL ? this.crawl + raw : Math.max(0, this.crawl - raw);
    if (this.slow > 0.9 && this.step > 0) {
      this.slow = 0;
      if (this.step < STEPS.length - 1 && relief?.()) return false;
      this.step--;
      // That was asking too much, then. It takes longer until it is asked again, and in the end it isn't.
      if (this.since < 8) this.wait = this.wait >= TRY * 8 ? Infinity : this.wait * 2;
      return true;
    }
    if (this.crawl > 3) {
      this.half = true; this.crawl = this.slow = this.fast = 0;
      if (this.since < 8) this.wait = this.wait >= TRY * 8 ? Infinity : this.wait * 2;
      return true;
    }
    // It may only have been warm, or busy with something else.
    if (this.half && this.fast > this.wait * 2) { this.half = false; this.fast = this.since = 0; return true; }
    if (this.fast > this.wait && this.step < this.top && !this.half) { this.fast = 0; this.since = 0; this.step++; return true; }
    return false;
  }
}
