/**
 * The game loop: fixed steps in, frames out, and the bookkeeping of a run.
 */
import { World, DT } from './sim/world.js';
import { Recorder, decodeInputs } from './sim/replay.js';
import { parseLevel } from './sim/level.js';
import { LEVELS, getLevel } from './levels/index.js';
import { TITLE } from './levels/title.js';
import { PARS } from './levels/pars.js';
import { requestScenery } from './render/scenery.js';

const MAX_FRAME = 0.1;

export class Game {
  constructor({ stage, renderer, input, audio, save }) {
    Object.assign(this, { stage, renderer, input, audio, save });
    this.mode = 'idle';             // idle | title | demo | play | paused | won
    this.index = 0;
    this.meta = LEVELS[0];
    this.world = null;
    this.prev = { x: 0, y: 0 };
    this.acc = 0;
    this.speed = 1;
    this.on = {};                   // level, note, begin, through, end, frame
    this.first = null;              // where the road out of the title goes
    this._last = 0;
    this._slow = 0; this._fast = 0;
    this._frame = this._frame.bind(this);
  }

  get par() { return PARS[this.meta.id]?.par ?? null; }

  start() {
    this._last = performance.now();
    requestAnimationFrame(this._frame);
  }

  /** @param {'play'|'demo'} mode */
  load(index, mode = 'play') {
    this.index = index;
    this._open(LEVELS[index], getLevel(index), mode);
  }

  /** The title is a level like any other, except that nothing is at stake. */
  title(finished) {
    this._title ||= parseLevel(TITLE);
    this._open(TITLE, this._title, 'title');
    if (finished) {
      // You have already painted this one.
      this.world.s.notes = (1 << this._title.notes.length) - 1;
      this.stage.paintAll();
      this.audio.setProgress(1, 1);
    }
  }

  _open(meta, level, mode) {
    this.meta = meta;
    this.mode = mode;
    this.world = new World(level);
    this.behind = null;
    this._start();
    this.demo = mode === 'play' ? null : decodeInputs(PARS[meta.id]?.demo || '');
    this.demoAt = 0;
    this.input.release();
    this.stage.begin(level, this.world);
    // Hidden by the wipe, so there is no hurry to do this elsewhere.
    this._prepare(true);
    this.audio.hush(false);
    this.audio.song(meta, this.world, mode !== 'play');
    this.on.level?.(this);
  }

  /** Everything that begins afresh with each level, however it was reached. */
  _start() {
    const w = this.world;
    this.prev = { x: w.s.x, y: w.s.y };
    this.assisted = false;
    this.recorder = null;             // both wait for the start line
    this.arrival = null;
    this.ghost = null;
    const best = this.mode === 'play' && this.save.settings.ghost && this.save.level(this.meta.id)?.run;
    if (best?.keys) {
      const g = new World(w.level);
      g.silent = true;
      g.arrive(best.from);
      this.ghost = { world: g, run: decodeInputs(best.keys), at: 0 };
    }
  }

  /** Which level the road out of this one leads to. */
  _after() {
    if (this.meta === TITLE) return this.first?.() ?? 0;
    return this.index + 1 < LEVELS.length ? this.index + 1 : -1;
  }

  /** Get the next level standing before anyone can see that it wasn't. */
  _prepare(now = false) {
    const index = this._after();
    this.ahead = null;
    if (index < 0) { this.stage.close(); return; }
    const level = getLevel(index), world = new World(level);
    const ahead = this.ahead = { index, level, world, up: false };
    const put = (scenery) => {
      if (this.ahead !== ahead || ahead.up) return;
      ahead.up = true;
      this.stage.attach(level, world, scenery);
    };
    ahead.put = put;
    if (now) put();
    else requestScenery(index).then(put);
  }

  /** Out of one level and into the next, mid-stride. */
  _walkOn() {
    const from = this.world, to = this.ahead;
    to.put();                         // only does anything if the worker was too slow
    this.stage.advance();
    to.world.enter(from);
    this.behind = from;
    this.world = to.world;
    this.index = to.index;
    this.meta = LEVELS[to.index];
    this.mode = 'play';
    this.demo = null;
    this._start();
    this._prepare();
    this.audio.walkOn(this.meta, this.world);
  }

  restart() {
    this.world = new World(this.world.level);
    this._start();
    this.input.release();
    this.stage.restart(this.world);
    this.audio.song(this.meta, this.world);
    this.on.level?.(this);
  }

  pause() {
    if (this.mode !== 'play') return false;
    this.mode = 'paused';
    this.input.release();
    this.audio.hush(true);
    return true;
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.mode = 'play';
    this.input.release();
    this.audio.hush(false);
  }

  _frame(now) {
    requestAnimationFrame(this._frame);
    const raw = (now - this._last) / 1000;
    this._last = now;
    const dt = Math.min(MAX_FRAME, Math.max(0, raw));
    this.input.poll();
    if (this.world) this.advance(dt);
    this._adapt(raw);
  }

  /** One displayed frame. Split out so tests can drive it by hand. */
  advance(dt) {
    const running = this.mode !== 'idle' && this.mode !== 'paused';
    const speed = this.mode === 'play' ? this.save.settings.speed : 1;
    if (speed < 1) this.assisted = true;
    if (running) {
      this.acc += dt * speed;
      while (this.acc >= DT) {
        this.acc -= DT;
        this.step();
        if (!this.world) return;
      }
    }
    const paused = this.mode === 'paused';
    this.stage.draw(paused ? 0 : dt * speed, this.world, this.acc / DT, this.prev, {
      ghost: this.mode === 'play' ? this.ghost?.world : null,
      camera: this.mode === 'title' ? this._titleCamera() : null,
    });
    this.audio.frame(this.world, running ? speed : 0);
    this.on.frame?.(this);
  }

  /**
   * Hold the name of the game in the top half, whatever the screen's shape, and
   * come along if Cubby runs off to the right of it.
   */
  _titleCamera() {
    const viewH = Math.max(17, 31 / this.renderer.aspect);
    return { x: 26 + Math.max(0, this.world.s.x - 39), y: 8 + viewH * 0.035, viewH };
  }

  step() {
    const w = this.world;
    let mask = 0;
    // After the last level Cubby walks on by himself, to where everyone is waiting.
    if (this.mode === 'won') mask = w.s.x < w.w + 9 ? 2 : 0;
    else if (this.mode === 'play') { mask = this.input.take(); this.recorder?.push(mask); }
    else if (this.mode === 'demo') mask = this.demo[this.demoAt++] || 0;
    else if (this.mode === 'title') {
      // Cubby shows you round until you take over.
      mask = this.input.take();
      if (mask) this.demo = null;
      else if (this.demo) mask = this.demo[this.demoAt++] || 0;
    }
    this.prev.x = w.s.x; this.prev.y = w.s.y;
    w.step(mask);
    if (this.ghost && this.recorder) this.ghost.world.step(this.ghost.run[this.ghost.at++] || 0);
    this.behind?.step(0);             // lifts in the last level carry on until they are out of sight

    if (!w.events.length) return;
    this.stage.handle(w.events, w);
    if (this.mode !== 'demo') this.audio.events(w.events, w);
    else this.audio.setProgress(w.notesTaken, w.notesTotal);
    for (const e of w.events) {
      if (e.type === 'spawn') { this.prev.x = w.s.x; this.prev.y = w.s.y; this.on.note?.(this); }
      else if (e.type === 'note' || e.type === 'grace') this.on.note?.(this, e);
      else if (e.type === 'start' && this.mode === 'play') {
        this.arrival = w.arrival();
        this.recorder = new Recorder();
        this.on.begin?.(this);
      } else if (e.type === 'win') { this._through(); return; }
    }
  }

  /** Cubby is past the end of the level. */
  _through() {
    if (this.mode === 'demo') { this.mode = 'won'; return; }
    const title = this.mode === 'title', result = title ? null : this._file();
    if (this.ahead) {
      this._walkOn();
      this.on.through?.(this, result);
      this.on.level?.(this);
    } else {
      this.mode = 'won';
      this.stage.cheer();
      this.on.end?.(this, result);
    }
  }

  /** Write the run down. */
  _file() {
    const w = this.world, L = this.meta;
    const time = w.time;
    const grace = w.s.graces !== 0 && w.s.graces === (1 << w.level.graces.length) - 1;
    const news = this.save.record(L.id, {
      time, grace, deaths: w.s.deaths, assisted: this.assisted,
      run: this.recorder ? { from: this.arrival, keys: this.recorder.toString() } : null,
    });
    return { meta: L, time, grace, deaths: w.s.deaths, par: this.par, news, assisted: this.assisted };
  }

  /** Trade resolution for smoothness when a device can't keep up. */
  _adapt(raw) {
    if (document.hidden || raw > 0.4 || raw <= 0) return;
    if (raw > 1 / 45) { this._slow += raw; this._fast = 0; } else { this._slow = Math.max(0, this._slow - raw * 2); this._fast += raw; }
    const r = this.renderer;
    if (this._slow > 0.9 && r.scale > 0.5) {
      this._slow = 0;
      r.scale = Math.max(0.5, r.scale - 0.15);
      if (r.scale <= 0.7 && r.quality && this.save.settings.high !== true) r.quality = 0;
    } else if (this._fast > 14 && r.scale < 1 && raw < 1 / 75) { this._fast = 0; r.scale = Math.min(1, r.scale + 0.1); }
  }
}
