/**
 * Progress, best runs and settings, in localStorage.
 *
 * Falls back to memory when storage is blocked. The 2021 levels keep their own
 * save under the old key; nothing here touches it.
 */
const KEY = 'cubby.save.v2';

const FRESH = () => ({
  v: 2,
  levels: {},      // id -> { time, grace, clean, run }
  coat: 'blue',
  settings: { lang: null, music: 0.7, sfx: 0.8, speed: 1, shake: true, ghost: true, calm: null, high: null },
});

export class Save {
  constructor() {
    this.data = FRESH();
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw && raw.v === 2) {
        this.data = { ...FRESH(), ...raw, settings: { ...FRESH().settings, ...raw.settings } };
        if (!this.data.levels || typeof this.data.levels !== 'object') this.data.levels = {};
      }
    } catch { /* unreadable: start fresh */ }
  }

  flush() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* full or blocked */ }
  }

  get settings() { return this.data.settings; }
  set(key, value) { this.data.settings[key] = value; this.flush(); }

  level(id) { return this.data.levels[id] || null; }

  /** Open once the one before it is done. `levels` is the campaign, in order. */
  isOpen(index, levels) {
    return index === 0 || !!this.level(levels[index].id) || !!this.level(levels[index - 1].id);
  }

  /**
   * File a finished run.
   * @returns what was new about it, for the results screen
   */
  record(id, { time, grace, deaths, run, assisted }) {
    const was = this.data.levels[id];
    const now = was ? { ...was } : { time: null, grace: false, clean: false, run: null };
    const news = { first: !was, best: false, grace: grace && !now.grace, was: now.time };
    // A slowed-down run still opens the next level; it just doesn't set times.
    if (!assisted && (now.time == null || time < now.time)) {
      now.time = Math.round(time * 1000) / 1000;
      now.run = run && run.keys.length < 24000 ? run : null;
      news.best = true;
    }
    now.grace = now.grace || grace;
    now.clean = now.clean || deaths === 0;
    this.data.levels[id] = now;
    this.flush();
    return news;
  }

  get graces() { return Object.values(this.data.levels).filter((l) => l.grace).length; }
  get cleared() { return Object.keys(this.data.levels).length; }

  get coat() { return this.data.coat; }
  set coat(id) { this.data.coat = id; this.flush(); }

  wipe() {
    const settings = this.data.settings;
    this.data = { ...FRESH(), settings };
    this.flush();
  }
}

export function clock(seconds) {
  if (seconds == null || !isFinite(seconds)) return '–';
  const m = Math.floor(seconds / 60), s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
