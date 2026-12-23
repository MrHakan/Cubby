/**
 * The game loop: fixed steps in, frames out, and the bookkeeping of a run.
 */
import { World, DT } from './sim/world.js';
import { Recorder, decodeInputs } from './sim/replay.js';
import { parseLevel } from './sim/level.js';
import { LEVELS, getLevel } from './levels/index.js';
import { TITLE } from './levels/title.js';
import { PARS } from './levels/pars.js';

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
    this.on = {};                   // level, note, death, win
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
    this.world = new World(level);
    this.prev = { x: this.world.s.x, y: this.world.s.y };
    this.acc = 0;
    this.assisted = false;
    this.recorder = new Recorder();
    this.ghost = null;
    this.demo = mode === 'play' ? null : decodeInputs(PARS[meta.id]?.demo || '');
    this.demoAt = 0;
    this.input.release();
    this.stage.load(level, this.world);
    if (mode === 'play') {
      const best = this.save.level(meta.id);
      if (this.save.settings.ghost && best?.run) {
        this.ghost = { world: new World(level), run: decodeInputs(best.run), at: 0 };
        this.ghost.world.silent = true;
      }
    }
    this.mode = mode;
    this.audio.hush(false);
    this.audio.song(meta, this.world, mode !== 'play');
    this.on.level?.(this);
  }

  restart() { this.load(this.index, 'play'); }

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

  /** Hold the name of the game in the top half, whatever the screen's shape. */
  _titleCamera() {
    const viewH = Math.max(17, 31 / this.renderer.aspect);
    return { x: 26, y: 8 + viewH * 0.035, viewH };
  }

  step() {
    const w = this.world;
    let mask = 0;
    if (this.mode === 'play') { mask = this.input.take(); this.recorder.push(mask); }
    else if (this.mode === 'demo') mask = this.demo[this.demoAt++] || 0;
    else if (this.mode === 'title') {
      // Cubby shows you round until you take over.
      mask = this.input.take();
      if (mask) this.demo = null;
      else if (this.demo) mask = this.demo[this.demoAt++] || 0;
    }
    this.prev.x = w.s.x; this.prev.y = w.s.y;
    w.step(mask);
    if (this.ghost && this.mode === 'play') this.ghost.world.step(this.ghost.run[this.ghost.at++] || 0);

    if (!w.events.length) return;
    this.stage.handle(w.events, w);
    if (this.mode !== 'demo') this.audio.events(w.events, w);
    else this.audio.setProgress(w.notesTaken, w.notesTotal);
    for (const e of w.events) {
      if (e.type === 'spawn') { this.prev.x = w.s.x; this.prev.y = w.s.y; this.on.note?.(this); }
      else if (e.type === 'note' || e.type === 'grace') this.on.note?.(this, e);
      else if (e.type === 'die') this.on.death?.(this, e);
      else if (e.type === 'win') this._win();
    }
  }

  _win() {
    if (this.mode !== 'play') { this.on.through?.(this); return; }
    this.mode = 'won';
    const w = this.world, L = this.meta;
    const time = w.time;
    const grace = w.s.graces !== 0 && w.s.graces === (1 << w.level.graces.length) - 1;
    const news = this.save.record(L.id, this.index, {
      time, grace, deaths: w.s.deaths, run: this.recorder.toString(), assisted: this.assisted,
    });
    this.on.win?.(this, { time, grace, deaths: w.s.deaths, par: this.par, news, assisted: this.assisted, last: this.index === LEVELS.length - 1 });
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
