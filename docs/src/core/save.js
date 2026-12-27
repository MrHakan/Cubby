/**
 * Progress, best runs and settings, in localStorage.
 *
 * Falls back to memory when storage is blocked. The 2021 levels keep their own
 * save under the old key; nothing here touches it.
 */
import { doorsOf } from './doors.js';

const KEY = 'cubby.save.v2';

const FRESH = () => ({
  v: 2,
  levels: {},      // id -> { time, grace, clean, friend, run }
  coat: 'blue',
  runs: {},        // world runs: id -> { time, splits }
  teams: {},       // level, or d and a day -> { 2, 3, 4: the best time of that many }
  daily: { log: {}, run: null },          // day -> { first, tries, best, grace }, and the best run of the latest
  ropes: {},       // levels for people tied together: id -> { times, 2, 3, 4: the best time of that many }
  knots: {},       // the rope of the day: k and the day -> { times, 2, 3, 4 }, like those above
  made: [],        // levels from the workshop
  posts: {},       // levels other people made: its place -> the best time
  stickers: {},    // id -> day it was earned
  tally: {},       // things worth counting across visits
  doors: { all: false, seen: {} },        // what there is besides playing on, and what has been told of it
  settings: { lang: null, music: 0.7, sfx: 0.8, speed: 1, shake: true, ghost: 'best', calm: null, high: null, rumble: true, shells: false, safe: false, portals: true, clips: true, light: false, look: null },
});

export class Save {
  constructor() {
    this.data = FRESH();
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw && raw.v === 2) {
        this.data = { ...FRESH(), ...raw, doors: doorsOf(raw), settings: { ...FRESH().settings, ...raw.settings } };
        if (!this.data.levels || typeof this.data.levels !== 'object') this.data.levels = {};
        if (!this.data.teams || typeof this.data.teams !== 'object') this.data.teams = {};
        if (!this.data.ropes || typeof this.data.ropes !== 'object') this.data.ropes = {};
        if (!this.data.knots || typeof this.data.knots !== 'object') this.data.knots = {};
        if (!this.data.posts || typeof this.data.posts !== 'object') this.data.posts = {};
        // It used to be a tick box.
        const s = this.data.settings;
        if (typeof s.ghost === 'boolean') s.ghost = s.ghost ? 'best' : 'off';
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
  record(id, { time, grace, deaths, run, assisted, friend }) {
    const was = this.data.levels[id];
    const now = was ? { ...was } : { time: null, grace: false, clean: false, run: null };
    const news = { first: !was, best: false, grace: grace && !now.grace, friend: !!friend && !now.friend, was: now.time };
    // A slowed-down run still opens the next level; it just doesn't set times.
    if (!assisted && (now.time == null || time < now.time)) {
      now.time = Math.round(time * 1000) / 1000;
      now.run = run && run.keys.length < 24000 ? run : null;
      news.best = true;
    }
    now.grace = now.grace || grace;
    now.clean = now.clean || deaths === 0;
    if (friend) now.friend = true;
    this.data.levels[id] = now;
    this.flush();
    return news;
  }

  /** The first finish of the day is kept for good. The best can keep improving. */
  recordDaily(day, { time, grace, tries, run, assisted }) {
    const { daily } = this.data, was = daily.log[day], now = was ? { ...was } : { first: assisted ? null : time, tries, best: null, grace: false };
    const news = { first: !was, best: false, was: now.best };
    if (!assisted && (now.best == null || time < now.best)) {
      now.best = time;
      news.best = true;
      daily.run = { day, ...run };
    }
    now.grace = now.grace || grace;
    daily.log[day] = now;
    this.flush();
    return news;
  }

  /** A level on the rope, finished. */
  recordRope(id) {
    const now = (this._teams(id)[id] ||= {});
    now.times = (now.times || 0) + 1;
    this.flush();
    return { first: now.times === 1 };
  }
  rope(id) { return this.data.ropes[id] || null; }
  /** Open once the one before it is done. */
  ropeOpen(i, ropes) { return i === 0 || !!this.rope(ropes[i].id) || !!this.rope(ropes[i - 1].id); }

  /** The rope of a day, if we have finished it. */
  knot(day) { return this.data.knots[`k${day}`]?.times ? this.data.knots[`k${day}`] : null; }

  /** Where the times of teams are kept: those on a rope have a place of their own. */
  _teams(id) { return /^r\d/.test(id) ? this.data.ropes : /^k\d/.test(id) ? this.data.knots : this.data.teams; }

  /** The best time of a team of `n`. */
  team(id, n) { return this._teams(id)[id]?.[n] ?? null; }
  recordTeam(id, n, time) {
    const was = this.team(id, n), best = was === null || time < was;
    if (best) { (this._teams(id)[id] ||= {})[n] = Math.round(time * 1000) / 1000; this.flush(); }
    return { was, best };
  }

  /** The best time in a level somebody else made. */
  post(place) { return this.data.posts[place] ?? null; }
  recordPost(place, time) {
    if (this.post(place) !== null && this.post(place) <= time) return;
    const { posts } = this.data, all = Object.keys(posts);
    // There is no end to the levels people make. The oldest time makes room.
    if (all.length >= 500 && !(place in posts)) delete posts[all[0]];
    posts[place] = Math.round(time * 1000) / 1000;
    this.flush();
  }

  dailyRun(day) { const r = this.data.daily.run; return r?.day === day ? r : null; }

  /** Days in a row, up to today or, if today's is still to come, yesterday. */
  streak(today, done = (d) => this.data.daily.log[d]) {
    let d = done(today) ? today : today - 1, n = 0;
    while (done(d)) { n++; d--; }
    return n;
  }
  /** And with the rope of the day. */
  knots(today) { return this.streak(today, (d) => this.knot(d)); }

  recordRun(id, time, splits) {
    const was = this.data.runs[id];
    if (was && was.time <= time) return false;
    this.data.runs[id] = { time, splits };
    this.flush();
    return true;
  }

  /** @returns {boolean} whether it is new */
  sticker(id) {
    if (this.data.stickers[id]) return false;
    this.data.stickers[id] = Date.now();
    this.flush();
    return true;
  }

  /** Count something. Written down with whatever is saved next. */
  tally(key, by = 1) { return (this.data.tally[key] = (this.data.tally[key] || 0) + by); }

  get graces() { return Object.values(this.data.levels).filter((l) => l.grace).length; }
  get cleared() { return Object.keys(this.data.levels).length; }

  get coat() { return this.data.coat; }
  set coat(id) { this.data.coat = id; this.flush(); }

  wipe() {
    const settings = this.data.settings;
    // Levels you built are yours, not progress.
    this.data = { ...FRESH(), settings, made: this.data.made, ...(this.data.doors.all ? { doors: this.data.doors } : {}) };
    this.flush();
  }
}

export function clock(seconds) {
  if (seconds == null || !isFinite(seconds)) return '–';
  const m = Math.floor(seconds / 60), s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
