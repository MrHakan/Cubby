/**
 * The game loop: fixed steps in, frames out, and the bookkeeping of a run.
 *
 * A run is a starting state and a list of key presses. That one idea is used
 * four times over: the ghost of your best run, the friend you can race, the
 * maker's run inside a shared level, and every try at once.
 */
import { Tempo } from './core/tempo.js';
import { World, DT, BIG, SMALL } from './sim/world.js';
import { Recorder, decodeInputs } from './sim/replay.js';
import { parseLevel } from './sim/level.js';
import { LEVELS, getLevel } from './levels/index.js';
import { TITLE } from './levels/title.js';
import { FRIENDS } from './levels/friends.js';
import { PARS } from './levels/pars.js';
import { requestScenery } from './render/scenery.js';
import { across, locate, partyOf } from './levels/party.js';
import { transplant } from './sim/transplant.js';
import { Pair, SWAP } from './sim/pair.js';
import { ROPES, ROPE_AT, getRope } from './levels/ropes.js';
import { KNOT_AT, getKnot } from './levels/knot.js';
import { MADE_AT } from './levels/workshop.js';
import { Tether } from './net/tether.js';
import { awake, bossView, catchUp, fallen, follow } from './sim/boss.js';

const MAX_FRAME = 0.1;
/** Friends know the way by heart, but they stop to look at things. */
const PACE = 0.87;
/** How many tries are worth keeping. */
const MEMORY = 120;

/** The time a friend takes over a level. */
export const friendTime = (id) => (PARS[id] ? PARS[id].time / PACE : null);
export const friendOf = (meta) => FRIENDS[meta.world];

const AWAY = 90000;                    // ms with a menu open before the others stop waiting for us
const PATIENCE = 10000;                 // ms at the way out before we are asked whether to go on alone
const WAY_OUT = 7;                      // how near the end counts as being there, in tiles

export class Game {
  constructor({ stage, renderer, input, audio, save }) {
    Object.assign(this, { stage, renderer, input, audio, save });
    this.mode = 'idle';             // idle | title | demo | play | paused | won | replay
    this.kind = 'song';             // song (the campaign) | daily | made | post | rope
    this.index = 0;
    this.meta = LEVELS[0];
    this.world = null;
    this.prev = { x: 0, y: 0 };
    this.acc = 0;
    this.speed = 1;
    this.on = {};                   // level, note, begin, through, end, frame, events, replayed
    this.run = null;                // a whole world against the clock
    this.last = null;               // the level just finished, and every try at it
    this.camera = null;             // photo mode's
    this.jam = null;                // the band room's clock
    this.net = null;                // portals, and whoever came through one
    this.holding = null;            // who is waiting for whom at the way out
    this.held = null;               // and since when we have been
    this.alone = null;              // since when nobody else has been in this level
    this.short = null;              // and since when the team has not been whole
    this.round = 0;                 // how often this level has been started over with company
    this.unseen = false;            // nobody is looking at the page
    this.rested = 0;                // since when a menu has been open
    this.synced = 0;                // when we last put our clock right
    this.lived = 0;                 // and when the world last moved on
    this.team = 0;                  // how many have been in this run from the start line on, if it is more than one
    this.mates = [];                // and the others
    this.finish = null;             // a team time that still needs everybody's word
    this.dare = null;               // somebody's run to beat: { index, run, time, coat }
    this.proud = null;              // our own last run that could be sent as one: { index, run, time }
    this.tether = new Tether();     // who we are tied to, in a level for people on a rope
    this.first = null;              // where the road out of the title goes
    this._last = 0;
    this.tempo = new Tempo(save?.settings?.look);
    this.frames = [];               // how long each of the last few hundred took, for whoever reports a problem
    this._frame = this._frame.bind(this);
  }

  get par() { return PARS[this.meta.id]?.par ?? null; }

  start() {
    this._last = performance.now();
    requestAnimationFrame(this._frame);
  }

  /** @param {'play'|'demo'} mode */
  load(index, mode = 'play', round = 0) {
    this.index = index;
    this.kind = 'song';
    this._open(LEVELS[index], getLevel(index), mode, round);
  }

  /** A level from outside the campaign. */
  open(meta, level, kind, round = 0) {
    this.index = -1;
    this.run = null;
    this.kind = kind;
    this._open(meta, level, 'play', round);
  }

  /** A level for people tied together. */
  loadRope(i, round = 0) { this.open(ROPES[i], getRope(i), 'rope', round); }

  /** The one of the day. */
  loadKnot(day, round = 0) { this.open(...getKnot(day), 'rope', round); }

  /** Whether this is one of those, and whether there is a rope at all: in levels people have made there may be one, too. */
  get roped() { return this.kind === 'rope'; }
  get tied() { return !!this.world?.level.data.rope; }

  /** Every level from one to another, against one clock. */
  race(id, from, to) {
    this.net?.leave();
    this.load(from);
    this.run = { id, from, to, sum: 0, lost: 0, splits: [], assisted: false };
  }

  /** The title is a level like any other, except that nothing is at stake. */
  title(finished) {
    this._title ||= parseLevel(TITLE);
    this.kind = 'song';
    this.run = null;
    this._open(TITLE, this._title, 'title');
    if (finished) {
      // You have already painted this one.
      this.world.s.notes = (1 << this._title.notes.length) - 1;
      this.stage.paintAll();
      this.audio.setProgress(1, 1);
    }
  }

  _open(meta, level, mode, round = 0) {
    this.meta = meta;
    this.mode = mode;
    this.round = round;
    // Another level is no reason to part. Going home is.
    if (mode !== 'play' || this.kind === 'made') this.net?.leave();
    this._fill(level);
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
    this._where();
    this.on.level?.(this);
  }

  /** A world of this level, or two if it takes two and we are alone with it: then we are both of them, by turns. */
  _fill(level) {
    this.pair = this.kind === 'made' && level.data.company ? new Pair(level) : null;
    this.world = this.pair ? this.pair.me : new World(level);
    this.turning = false;
    if (this.pair) this.twin = this._twin(this.pair);
  }

  /** The one we are not just now, as something the stage knows how to draw. */
  _twin(pair) {
    const f = { id: 'twin', coat: 2, resting: false, get place() { return pair.level.place; }, get wear() { const w = pair.other; return w.wear >= 0 ? { eye: w.wear, at: w.wornAt } : null; },
      pose: () => { const { s } = pair.other; return { ...s, place: pair.level.place, round: 0, party: pair.level.party, dead: s.dead > 0, hidden: s.horn >= 0 }; } };
    return { now: () => 0, friends: new Map([[f.id, f]]), here: () => [f] };
  }

  /** Be the other one. */
  swap() { if (this.pair && this.mode === 'play') this.turning = true; }

  /** Tell the portals which level this is. Levels still being made are nobody's business. */
  _where() { this.net?.at(this.mode === 'play' && this.kind !== 'made' ? this.world.level.place : null, this.round); }

  /** Everything that begins afresh with each level, however it was reached. */
  _start() {
    const w = this.world;
    this.prev = { x: w.s.x, y: w.s.y };
    this.assisted = false;            // slowed down, or helped
    this.helped = false;
    this.slowed = false;
    this.together = false;            // with somebody else
    this.team = 0;
    this.recorder = null;             // both wait for the start line
    this.arrival = null;
    this.tries = [];
    this.now = null;                  // the try under way
    this.ghosts = [];
    this.show = null;
    this.coming = null;               // how many the level is about to be for
    this.helping();
    this.ghost = this.mode === 'play' ? this._rival() : null;
  }

  /** Whoever you have chosen to race, waiting at the line. */
  _rival() {
    const want = this.save.settings.ghost, g = new World(this.world.level);
    g.silent = true;
    // Somebody who asks for a race gets one, whatever the settings say.
    if (this.kind === 'song' && this.dare?.index === this.index) {
      g.arrive(this.dare.run.from);
      return { world: g, run: decodeInputs(this.dare.run.keys), at: 0, pace: 1, due: 0, who: -3, coat: this.dare.coat };
    }
    if (this.kind === 'song' && want === 'friend' && PARS[this.meta.id]) {
      const run = decodeInputs(PARS[this.meta.id].demo);
      let at = 0;
      while (!g.s.started && at < run.length) g.step(run[at++]);
      return { world: g, run, at, pace: PACE, due: 0, who: this.meta.world };
    }
    // The run of somebody who was two at once is nothing to follow.
    if (this.meta.company) return null;
    const run = this.kind === 'song' ? this.save.level(this.meta.id)?.run : this.kind === 'daily' ? this.save.dailyRun(this.meta.day) : this.meta.run;
    if (!run?.keys || (want === 'off' && this.kind !== 'post')) return null;
    g.arrive(run.from);
    return { world: g, run: decodeInputs(run.keys), at: 0, pace: 1, due: 0, who: -1 };
  }

  /** Put the helping hands on or off, mid-level if need be. */
  helping() {
    const { shells, safe } = this.save.settings;
    if (!this.world) return;
    const play = this.mode === 'play' || this.mode === 'paused';
    this.world.help = play && (shells || safe) ? { shells, safe } : null;
    if (this.world.help) this.assisted = this.helped = true;
    if (this.pair) this.pair.both.forEach((k) => { k.help = this.world.help; });
    if (this.now) this._cut();
  }

  /** Close the try under way, and begin another from exactly here. */
  _cut(start = true) {
    if (this.now) {
      this.now.keys = this.now.rec.toString();
      delete this.now.rec;
      this.tries.push(this.now);
      if (this.tries.length > MEMORY) {
        const spare = this.tries.findIndex((k) => !k.bells.length);
        if (spare >= 0) this.tries.splice(spare, 1);
      }
    }
    this.now = start ? { snap: this.world.save(), rec: new Recorder(), help: this.world.help, bells: [], n: 0 } : null;
  }

  /** Which level the road out of this one leads to. */
  _after() {
    if (this.meta === TITLE) return this.first?.() ?? 0;
    // The rope of the day leads nowhere. There is another one tomorrow.
    if (this.roped) return !this.meta.day && this.meta.nthRope + 1 < ROPES.length ? this.meta.nthRope + 1 : -1;
    if (this.kind !== 'song') return -1;
    return this.index + 1 < LEVELS.length ? this.index + 1 : -1;
  }

  /** Get the next level standing before anyone can see that it wasn't. */
  _prepare(now = false) {
    const index = this._after();
    this.ahead = null;
    if (index < 0) { this.stage.close(); return; }
    // On a rope we go in together, so it can be drawn for all of us at once.
    const party = this.roped ? this.world.level.party : 1, level = this.roped ? partyOf(getRope(index), party) : getLevel(index), world = new World(level);
    const ahead = this.ahead = { index, level, world, up: false };
    const put = (scenery) => {
      if (this.ahead !== ahead || ahead.up) return;
      ahead.up = true;
      this.stage.attach(level, world, scenery);
    };
    ahead.put = put;
    if (now) put();
    else requestScenery(this.roped ? { rope: index, party } : { index }).then(put);
  }

  /** Out of one level and into the next, mid-stride. */
  _walkOn() {
    const from = this.world, to = this.ahead;
    to.put();                         // only does anything if the worker was too slow
    this.stage.advance();
    to.world.enter(from);
    this.behind = from;
    this.world = to.world;
    if (this.roped) this.meta = ROPES[to.index];
    else { this.kind = 'song'; this.index = to.index; this.meta = LEVELS[to.index]; }
    this.mode = 'play';
    this.demo = null;
    this.round = 0;
    this._start();
    this._prepare();
    this._where();
    this.audio.walkOn(this.meta, this.world);
  }

  restart() {
    this.resume();                    // from the menu, too
    if (this.run) this.run.lost += this.world.time;
    // Tries from the start line still count as tries.
    if (this.now) this._cut(false);
    const old = this.tries.filter((k) => k.snap.s.bell < 0);
    const { solved, latched } = this.world, others = this.net?.here() || [];
    this._fill(this.world.level);
    // With others about it is a start of its own, with nothing found and nothing solved. They can come too.
    if (others.length) { this.round = (Math.max(this.round, ...others.map((f) => f.round)) + 1) % 60000; this._where(); }
    else { this.world.settle(solved, latched); this.world.broken = solved; }
    this._start();
    this.tries = old;
    this.input.release();
    this.stage.restart(this.world);
    this.audio.song(this.meta, this.world);
    this.on.level?.(this);
  }

  /** The run we could dare somebody with from here: the one just finished, on the road out of it, or the best in this level. */
  get boast() {
    if (this.kind !== 'song' || this.net?.friends.size) return null;
    if (this.proud && this.proud.index === this.index - 1 && !this.world.s.started) return this.proud;
    const best = this.save.level(this.meta.id);
    return best?.run?.keys && best.run.keys.length < 9000 ? { index: this.index, run: best.run, time: best.time } : null;
  }

  /** Whether a portal could be opened here and now. It stands on the last firm ground there was. */
  get canOpen() { return this.mode === 'play' && this.kind !== 'made' && !this.run && !this.world.s.won; }
  get spot() { return { ...this.world.footing, party: this.world.level.party }; }

  /** Which level this is, as a number others can look up: the campaign's, 1000 and a day, one of those with a rope, the rope of a day, or any that somebody made. */
  get where() { return this.kind === 'post' && this.meta.code ? MADE_AT : this.roped ? (this.meta.day ? KNOT_AT + this.meta.day : ROPE_AT + this.meta.nthRope) : this.kind === 'song' ? this.index : this.kind === 'daily' ? 1000 + this.meta.day : -1; }

  /** Through a portal, to where it was opened. */
  through(door) {
    if (!this.net.through(door.room)) return;
    this.run = null;
    this.round = door.round || 0;
    this._where();
    this.land([door]);
  }

  /**
   * Come out somewhere in this level: at a portal, or beside a friend.
   * @param {{x:number, y:number, party:number}[]} spots ground, each in some layout of the level, the best first
   * @param {object} [friend] whoever we are coming to
   */
  land(spots, friend = null) {
    const w = this.world, L = w.level, s = w.s, was = { x: s.x, y: s.y }, tries = [];
    for (const k of spots) {
      const from = partyOf(L, k.party), at = locate(from, L, k.x, k.y);
      // A door that is open over there may be shut over here.
      for (const dx of [0, -1, 1, -2, 2, -3, 3]) tries.push({ x: at.x + dx, y: at.y });
      // It may be drawn differently here. Then as near as there is room.
      if (L.redrawn || from.redrawn) for (let up = 1; up < 24; up++) tries.push({ x: at.x, y: at.y + up * 0.5 });
      const d = L.duets.find((q) => at.x >= q.x0 && at.x <= q.x1);
      if (d) tries.push({ x: d.x0 + 2.5, y: d.y });
    }
    // Falling brings us back here, so it has to be ground that stays.
    const fits = (k, b) => w.free(k.x, k.y + b.hh + 0.02, b.hw, b.hh - 0.02), good = tries.find((k) => w.firm(k.x, k.y) && fits(k, SMALL)) || { x: L.spawn.x, y: L.entry.y };
    const b = fits(good, BIG) ? BIG : SMALL;
    Object.assign(s, { x: good.x, y: good.y + b.hh + 0.02, big: b === BIG, vx: 0, vy: 7, g: 1, ground: false, slam: false, wall: 0, mover: -1, horn: -1, rail: -1, fly: 0, dead: 0, charge: true });
    if (s.x > L.startX && !s.started) { s.started = true; const theirs = this.net.clock(); if (theirs !== null) w.join(theirs); }
    if (s.chase && friend?.hush != null) { const x = across(partyOf(L, friend.party), L, friend.hush); if (x !== null && x < s.x - 3) s.chase = { on: true, x }; }
    // What is behind us was somebody else's to solve.
    for (const d of L.duets) if (d.below ? s.y < d.below : s.x > d.x1) w.solved |= 1 << d.slot;
    w.broken |= w.solved;
    w.footing = { x: s.x, y: good.y };
    w.safeAt = { x: s.x, y: s.y };
    w.checkpoint = w._copy(s);
    w.shield = 2.6;
    this.prev = { x: s.x, y: s.y };
    this._withCompany();
    this.stage.land(w, Math.abs(s.x - was.x) + Math.abs(s.y - was.y) > 12);
  }

  /** Back in a level we had only just left, as if we never had. */
  again(old) {
    const w = this.world, from = old.level === w.level ? old : transplant(old, w.level).world;
    w.load(from.save());
    w.footing = { ...from.footing };
    w.shield = 2.6;
    this.prev = { x: w.s.x, y: w.s.y };
    this._withCompany();
    this.stage.rewind(w);
  }

  /**
   * Nobody goes on alone: the way out stays shut until everybody in the level is
   * there. `holding` says who is waiting for whom: us for them ('here'), or them for us ('there').
   */
  _wait() {
    const w = this.world, s = w.s, L = w.level, here = this.net.here();
    this.holding = null;
    const held = this.held;
    this.held = null;
    if (w.released) return;
    // Somebody with a quicker line may have seen all of us there first, and be on the road by now.
    const gone = this.net.left(3000);
    if (here.length || gone.length) this.alone = null;
    else {
      // Word that they left can overtake word that we all got there.
      this.alone ??= this.net.now();
      if (!w.waiting || this.net.now() - this.alone > 700) w.waiting = false;
      return;
    }
    const near = (x, y) => x !== null && x > w.w - WAY_OUT && Math.abs(y - L.exit.y) < 5, now = this.net.now();
    const there = here.map((f) => { const p = f.pose(now, (i) => w.movers[i] || null); return p.place === L.place && p.round === this.round && near(this.fit(p, L), p.y); }), me = near(s.x, s.y);
    if (w.open && (gone.length || (me && there.every(Boolean)))) {
      this._release();
      // How long it took all of us. The others say what their clocks say.
      const n = this.team === L.party && !this.helped && !this.slowed ? this.team : 0;
      this.finish = { id: this.kind === 'daily' ? `d${this.meta.day}` : this.kind === 'song' || this.roped ? this.meta.id : this.kind === 'post' ? 'post' : null, place: L.place, n, tick: w.tick, with: this.mates, at: now };
      this.net.finish(w.tick, n);
      return;
    }
    if (s.x < w.w - 1) w.waiting = true;                // never shut it on somebody who is in it
    if (w.open) this.holding = me ? 'here' : there.some(Boolean) ? 'there' : null;
    if (this.holding === 'here') this.held = held ?? now;
  }

  _release() {
    const w = this.world, L = w.level, e = [{ type: 'open', x: L.exit.x, y: L.exit.y }];
    w.released = true; w.waiting = false;
    this.stage.handle(e, w); this.audio.events(e, w);
  }

  /** Whether we have stood at the way out long enough to be asked, and what happens if we have. */
  get impatient() { return this.holding === 'here' && this.net.now() - this.held >= PATIENCE; }
  goAhead() { if (this.impatient) { this.holding = null; this._release(); } }

  /** A team time counts for the same people from the start line to the way out. */
  _team() {
    const w = this.world, n = w.level.party, all = n > 1 && 1 + this.net.here().length === n;
    if (!w.s.started) { this.team = all && !w.s.notes && !w.solved ? n : 0; this.mates = this.net.here(); }
    else if (all || w.released) this.short = null;
    else if (this.net.now() - (this.short ??= this.net.now()) > 1500) this.team = 0;
    const f = this.finish;
    if (!f) return;
    const said = f.with.map((k) => (k.end?.place === f.place && Math.abs(k.end.at - f.at) < 6000 ? k.end : null));
    if (said.every(Boolean)) {
      this.finish = null;
      if (!f.id || !f.n || f.n !== f.with.length + 1 || said.some((k) => k.n !== f.n)) return;
      const time = Math.max(f.tick, ...said.map((k) => k.tick)) * DT;
      // There is no end to the levels people make, so those times are not written down.
      const news = f.id === 'post' ? { was: null, best: false } : this.save.recordTeam(f.id, f.n, time);
      this.on.team?.({ id: f.id, n: f.n, time, ...news });
    } else if (this.net.now() - f.at > 6000) this.finish = null;
  }

  /** From here on this run is shared, so it sets no times and can't be replayed. */
  _withCompany() { this.together = this.assisted = true; this.ghost = null; this.now = null; this.tries = []; }

  /** What the people we are with have found, opened and beaten is ours too. */
  _share(w) {
    for (const f of this.net.here()) {
      if (!this.together) this._withCompany();
      const { place, round, notes, doors } = f.has(this.net.now());
      if (place !== w.level.place || round !== this.round) continue;
      w.gift(notes, doors);
      w.settle(f.solved, f.party === w.level.party ? f.latched : 0);
      if (w.s.boss && f.boss > w.s.boss.hits) catchUp(w, f.boss);
      // On a rope, where there is no boss, that number says which bell they have reached.
      if (this.tied && !w.s.boss) w.hearBell(f.boss - 1);
      // Said in their layout, meant for ours.
      if (w.s.chase && f.hush !== null && f.news) {
        f.news = false;
        const x = f.party === w.level.party ? f.hush : across(partyOf(w.level, f.party), w.level, f.hush);
        if (x !== null) w.hush(x);
      }
    }
    if (w.s.boss) this._oneBoss(w);
  }

  /** One boss for everybody: of those who have woken it, the first by name is right. But if anybody saw it fall, it fell. */
  _oneBoss(w) {
    if (w.level.boss.legs && w.s.boss.mode !== 'down') for (const f of this.net.here()) if (f.news && f.view && fallen(f.view)) { f.news = false; if (follow(w, f.view, 0.12)) return; }
    const mine = w.s.boss.mode !== 'sleep' && w.s.dead <= 0 && this.mode !== 'paused' ? w.id : '~';
    let lead = null;
    for (const f of this.net.here()) if (f.view && awake(f.view) && f.id < (lead?.id ?? mine)) lead = f;
    if (!lead?.news) return;
    lead.news = false;
    follow(w, lead.view, 0.12);
  }

  /** Where the others stand, in our own layout of the level. Once a frame is enough. */
  _crowd() {
    const w = this.world, { net } = this, now = net.now();
    w.id = net.office.me || '';
    // A talisman is the same one in every layout that has it.
    if (w.level.talismans.length) w.claims = net.here().flatMap((f) => (f.wear && w.level.talismans[f.wear.eye] ? [{ id: f.id, ...f.wear }] : []));
    w.crowd = net.here().flatMap((f) => {
      const p = f.pose(now, (i) => w.movers[i] || null), x = p.place === w.level.place && p.round === this.round && !p.dead && !p.hidden ? this.fit(p, w.level) : null;
      return x === null ? [] : [{ id: f.id, x, y: p.y, big: p.big, ground: p.ground && p.g > 0 }];
    });
  }

  /** Hold on to whoever we are tied to. Anybody left too far behind for a rope is fetched. */
  _tie(dt) {
    const w = this.world;
    if (!this.tied) { if (w.ropes.length) w.ropes = []; return; }
    const f = this.tether.update({ net: this.net, world: w, now: this.net.now(), dt, out: this.mode === 'paused', fit: (p, l) => this.fit(p, l) });
    if (f && w.s.dead <= 0) { const spots = f.footings(); if (spots.length) this.land(spots, f); }
  }

  /** A place in somebody else's layout of a level, in ours. */
  fit(pose, level) { return pose.party === level.party ? pose.x : across(partyOf(level, pose.party), level, pose.x); }

  /**
   * The level is built for however many are in it. When that changes, so does
   * the level: the new one is made ready out of sight, and then takes over.
   */
  _muster(dt) {
    const w = this.world, { net } = this;
    if (!net || this.mode !== 'play' || this.kind === 'made' || w.s.won) return;
    // Somebody who starts over is not gone yet.
    const have = w.level.party, here = Math.max(1 + net.here().length, Math.min(have, 1 + net.here().length + net.parted(9000).length));
    // Nobody is left to hold anything. But don't pull the floor up over a dropped message.
    // And on a rope everything is in the way of whoever is short of a friend.
    const stuck = this.tied || w.level.duets.some((d) => !(w.solved & (1 << d.slot))) || (w.s.boss && w.s.boss.mode !== 'free');
    if (here < have && !stuck) { this.coming = null; return; }
    if (here === have) { this.coming = null; } else if (this.coming?.n !== here) this.coming = { n: here, wait: here < have ? 1.2 : 0.25 };
    // Have the next size up standing by, for as long as there is a portal about.
    this._ready(Math.min(4, Math.max(here, have) + (net.room && !net.full ? 1 : 0)));
    const c = this.coming;
    if (!c) return;
    this._ready(c.n);
    c.wait -= dt;
    if (c.wait > 0 || w.s.dead > 0 || !this.sets.get(c.n)) return;
    this._rebuild(c.n);
  }

  /** Make the scenery for `n`, once. */
  _ready(n) {
    const base = this.world.level.base || this.world.level;
    if (this.setsOf !== base) { this.setsOf = base; this.sets = new Map(); }
    if (this.sets.has(n)) return;
    const { sets } = this;
    sets.set(n, null);
    requestScenery(this.kind === 'song' ? { index: this.index, party: n } : this.roped ? { ...(this.meta.day ? { knot: this.meta.day } : { rope: this.meta.nthRope }), party: n } : { data: this.meta.plain || this.meta, party: n }).then((s) => sets.set(n, s));
  }

  /** The great rearranging. */
  _rebuild(n) {
    const old = this.world, was = old.level.party, level = partyOf(old.level, n), scenery = this.sets.get(n);
    this.sets.delete(n);                 // its buffers belong to the stage now
    this.coming = null;
    const { world, dx } = transplant(old, level);
    this.world = world;
    this.prev = { x: world.s.x, y: world.s.y };
    this.acc = 0;
    this.stage.rebuild(level, world, scenery, dx);
    this.audio.rebuild(n > was);
    if (this.roped) this._prepare();  // the next one is for that many, too
    this.on.party?.(this, n, was);
    this.on.note?.(this);
  }

  /** A menu stops the world only if it is ours alone. */
  get still() { return this.mode === 'paused' && !this.net?.here().length; }
  get resting() { return this.mode === 'paused' && !this.still; }

  /** Whether we have been away for so long that the others should go on as if we had left. */
  get lost() { return this.mode === 'paused' && this.net.friends.size > 0 && this.net.now() - Math.max(this.rested, this.net.met) > AWAY; }

  /** Our clock may have fallen behind: a slow phone, or a page nobody looked at. Not while we ride on something. */
  _sync() {
    const w = this.world, now = this.net.now(), theirs = w.s.started && !w.s.won && w.s.mover < 0 && now - this.synced > 4000 ? this.net.clock() : null;
    if (theirs === null || theirs - w.tick < 60 || theirs > 2e6) return;
    this.synced = now;
    w.join(theirs);
  }

  /** The page is hidden, so there are no frames, but the others are still playing. Called about once a second. */
  behindYou() {
    if (!this.net?.room || !this.world || !['play', 'paused'].includes(this.mode)) return;
    if (this.resting) {
      this.unseen = true;
      this._crowd(); this._tie(1);
      const now = this.net.now();
      for (let n = Math.round(Math.min(2, (now - this.lived) / 1000) / DT); n > 0; n--) this.step();
      this.lived = now;
      this._sync(); this._wait(); this._team();
      this.unseen = false;
    }
    this.net.tick(this.lost ? null : this._me());
  }

  /** Somebody looks again: what happened meanwhile was not drawn. */
  seen() { if (this.net && this.world) { this.stage._repaint(this.world); this.on.note?.(this); } }

  /** Our own Cubby, for the others to draw. */
  _me() {
    const w = this.world, s = w.s, m = s.mover >= 0 ? w.movers[s.mover] : null;
    return {
      x: s.x, y: s.y, big: s.big, ground: s.ground || s.rail >= 0, slam: s.slam, dead: s.dead > 0, g: s.g, face: s.face, hidden: s.horn >= 0, started: s.started && !s.won,
      ride: m ? s.mover : -1, rx: m ? m.x : 0, ry: m ? m.y : 0, tick: w.tick, notes: w.found, doors: s.doors,
      where: this.where, party: w.level.party, solved: w.solved, latched: w.latched & 65535, boss: s.boss ? s.boss.hits : this.tied ? s.bell + 1 : 0, resting: this.mode === 'paused', line: this.net.office.line?.ms,
      wear: w.wear >= 0 ? [w.wear, w.wornAt] : null,
      // Whoever is away has no say in where the boss is, or the Hush.
      view: s.boss && s.dead <= 0 && this.mode !== 'paused' ? bossView(s.boss) : null,
      hush: s.chase?.on && s.dead <= 0 && this.mode !== 'paused' ? s.chase.x : null,
    };
  }

  pause() {
    if (this.mode !== 'play') return false;
    this.mode = 'paused';
    this.rested = this.net?.now() ?? 0;
    this.input.release();
    this.audio.hush(true);
    return true;
  }

  resume() {
    if (this.mode !== 'paused') return;
    const { s } = this.world;
    if (this.world.resting) {
      this.world.resting = false;
      if (this.world.released) this.world.waiting = false;
      this.world.shield = Math.max(this.world.shield, 1.5);
      // The Hush has gone by. It turns round for whoever is last.
      if (s.chase?.on) s.chase.x = Math.min(s.chase.x, s.x - (this.world.level.chase.lead ?? 9));
    }
    this.mode = 'play';
    this.input.release();
    this.audio.hush(false);
    this.on.note?.(this);             // somebody may have found one
  }

  _frame(now) {
    requestAnimationFrame(this._frame);
    const { settings } = this.save, gap = (now - (this._seen ?? now)) / 1000;
    this._seen = now;
    // On a phone sixty are enough. And behind a menu, with nobody else about, half of that.
    if (!this.tempo.due(gap, { quick: settings.high === true || (this.input.device !== 'touch' && !settings.light), idle: this.still })) return;
    const raw = (now - this._last) / 1000;
    this._last = now;
    const dt = Math.min(MAX_FRAME, Math.max(0, raw));
    this.input.poll();
    if (this.world) this.advance(dt);
    if (!this.still) this._adapt(raw);
  }

  /** One displayed frame. Split out so tests can drive it by hand. */
  advance(dt) {
    if (this.net) this.lived = this.net.now();
    const { still } = this, here = this.mode === 'play' || (this.mode === 'paused' && !still);
    const running = this.mode !== 'idle' && !still && !this.jam;
    const speed = here ? this.save.settings.speed : 1;
    if (this.net && here) { if (this.mode === 'play') this._muster(dt); this._crowd(); this._tie(dt); this._sync(); this._wait(); }
    if (this.net && !still) this._team();
    if (speed < 1) this.assisted = this.slowed = true;
    if (running) {
      this.acc += dt * speed;
      while (this.acc >= DT) {
        this.acc -= DT;
        this.step();
        if (!this.world) return;
      }
    }
    this.stage.draw(still ? 0 : dt * speed, this.world, this.acc / DT, this.prev, {
      ghosts: this.mode === 'replay' ? this.ghosts : this.mode === 'play' && this.ghost ? [this.ghost] : [],
      camera: this.camera || (this.mode === 'title' ? this._titleCamera() : null),
      company: this.pair ? this.twin : this.net, fit: (p, l) => this.fit(p, l), doors: this.mode === 'play' || this.mode === 'paused' || this.mode === 'won' ? this.doors?.() : null,
    });
    this.net?.tick(this.mode === 'play' || this.mode === 'paused' || this.mode === 'won' ? (this.net.friends.size && this.lost ? null : this._me()) : null);
    if (this.jam) { this.jam.time += dt; this.jam.beat = (this.jam.time * this.jam.bpm) / 60; this.audio.frame(this.jam, 1); }
    else this.audio.frame(this.world, running ? speed : 0);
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
    if (this.mode === 'replay') { this._replay(); return; }
    let w = this.world;
    // Nobody is shown round behind a menu: he would walk on into the first level, and take whoever is reading along.
    if (this.mode === 'title' && this.input.enabled === false) { this.prev.x = w.s.x; this.prev.y = w.s.y; return; }
    let mask = 0;
    // After the last level Cubby walks on by himself, to where everyone is waiting.
    if (this.mode === 'won') mask = w.s.x < w.w + 9 ? 2 : 0;
    else if (this.mode === 'play') {
      mask = this.input.take() | (this.turning ? SWAP : 0);
      this.turning = false;
      this.recorder?.push(mask);
      if (this.now) { this.now.rec.push(mask); this.now.n++; }
    }
    else if (this.mode === 'demo') mask = this.demo[this.demoAt++] || 0;
    else if (this.mode === 'title') {
      // Cubby shows you round until you take over.
      mask = this.input.take();
      // Not off the end of the name, though: nobody has said they want to play yet.
      if (mask || w.s.x > 38) this.demo = null;
      else if (this.demo) mask = this.demo[this.demoAt++] || 0;
    }
    this.prev.x = w.s.x; this.prev.y = w.s.y;
    // The others play on. Whoever has a menu open can't look out for himself.
    w.resting = this.mode === 'paused';
    if (w.resting) {
      w.shield = Math.max(w.shield, 0.5);
      // Nor walk on into the next level with the menu open.
      if (w.s.x < w.w - 1) w.waiting = true; else w.s.vx = 0;
    }
    if (!this.pair) w.step(mask);
    else if (this.pair.step(mask)) {
      w = this.world = this.pair.me;
      this.prev.x = w.s.x; this.prev.y = w.s.y;
      this.stage.become(w, 'twin');
      this.on.note?.(this);
    }
    if (this.ghost && this.recorder) this._follow(this.ghost);
    if (this.net && (this.mode === 'play' || w.resting)) this._share(w);
    if (this.unseen) return;
    this.behind?.step(0);             // lifts in the last level carry on until they are out of sight

    if (!w.events.length) return;
    this.stage.handle(w.events, w);
    if (this.mode === 'play') this.on.events?.(w.events, w);
    if (this.mode !== 'demo') this.audio.events(w.events, w);
    else this.audio.setProgress(w.notesTaken, w.notesTotal);
    for (const e of w.events) {
      if (e.type === 'bell' && this.now) this.now.bells.push([e.index, this.now.n]);
      if (e.type === 'spawn') { if (this.now) this._cut(); this.prev.x = w.s.x; this.prev.y = w.s.y; this.on.note?.(this); }
      else if (e.type === 'back') { this.prev.x = w.s.x; this.prev.y = w.s.y; }
      else if (e.type === 'note' || e.type === 'grace') this.on.note?.(this, e);
      else if (e.type === 'start' && this.mode === 'play') {
        const theirs = this.net?.clock();
        if (theirs != null) w.join(theirs);
        this.pair?.begin();
        this.arrival = w.arrival();
        this.recorder = new Recorder();
        if (!this.together && !this.pair) this._cut();
        this.on.begin?.(this);
      } else if (e.type === 'win') { this._through(); return; }
    }
  }

  /** One step of somebody else's run. */
  _follow(g) {
    g.due += g.pace;
    while (g.due >= 1) { g.due--; g.world.step(g.run[g.at++] || 0); }
  }

  /** Cubby is past the end of the level. */
  _through() {
    if (this.mode === 'demo') { this.mode = 'won'; return; }
    if (this.mode === 'play') {
      this._cut(false);
      this.last = { meta: this.meta, level: this.world.level, kind: this.kind, index: this.index, tries: this.tries };
    }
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
    const run = this.recorder ? { from: this.arrival, keys: this.recorder.toString() } : null;
    const facts = { time, grace, deaths: w.s.deaths, tries: this.tries.length, assisted: this.assisted, run };
    const out = { meta: L, kind: this.kind, time, grace, deaths: w.s.deaths, par: this.par, assisted: this.assisted, tries: this.tries.length, helped: this.helped, together: this.together, run, news: {} };
    if (this.kind === 'daily') out.news = this.save.recordDaily(L.day, facts);
    else if (this.roped) out.news = this.save.recordRope(L.id);
    else if (this.kind === 'song') {
      out.news = this.save.record(L.id, { ...facts, friend: !this.assisted && time <= friendTime(L.id) });
      if (this.run) out.run_ = this._split(time);
      this.proud = !this.assisted && run && run.keys.length < 9000 ? { index: this.index, run, time } : null;
      if (this.dare?.index === this.index && !this.together) {
        const won = !this.assisted && time < this.dare.time;
        out.dare = { time: this.dare.time, won };
        if (won) this.dare = null;
      }
    }
    return out;
  }

  /** One more level of a world run done. */
  _split(time) {
    const r = this.run;
    r.sum += time;
    r.assisted ||= this.assisted;
    const total = r.sum + r.lost, best = this.save.data.runs[r.id];
    r.splits.push(total);
    const ahead = best ? total - best.splits[r.splits.length - 1] : null;
    const out = { id: r.id, total, ahead, done: this.index === r.to, assisted: r.assisted, was: best?.time ?? null, best: false };
    if (out.done) {
      out.best = !r.assisted && this.save.recordRun(r.id, total, r.splits);
      this.run = null;
    }
    return out;
  }

  /** What the clock should say: this level, the whole run so far, or how long the replay has been going. */
  get clock() { return this.show ? this.show.n * DT : this.world.time + (this.run ? this.run.sum + this.run.lost : 0); }

  // ------------------------------------------------------------- every try

  /**
   * Play back the last level finished, with every try in it at once. The one
   * that worked leads. Whenever it reaches a bell, all the tries that began at
   * that bell set off beside it.
   */
  watch(last = this.last) {
    const legs = [];
    for (const k of last.tries) {
      const bell = k.snap.s.bell, leg = legs.at(-1);
      if (leg && leg.bell === bell) leg.tries.push(k); else legs.push({ bell, tries: [k] });
    }
    legs.forEach((leg, i) => {
      leg.lead = leg.tries.at(-1);
      const next = legs[i + 1];
      leg.until = next ? leg.lead.bells.findLast(([b]) => b === next.bell)?.[1] ?? leg.lead.n : leg.lead.n;
    });
    this.last = last;
    this.run = null;
    this.kind = last.kind;
    this.index = last.index;
    this.meta = last.meta;
    this.mode = 'replay';
    this.world = new World(last.level);
    this.net?.leave();
    this._where();
    this.behind = this.ahead = this.ghost = this.recorder = this.now = null;
    this.tries = [];
    this.ghosts = [];
    this.show = { legs, leg: -1, at: 0, keys: null, linger: 0, n: 0 };
    this.stage.begin(last.level, this.world);
    this.stage.close();
    this.audio.hush(false);
    this.audio.song(last.meta, this.world);
    this._leg();
  }

  /** The next stretch between two bells. */
  _leg() {
    const v = this.show, was = v.legs[v.leg], leg = v.legs[++v.leg], w = this.world;
    const ghost = (k) => {
      const g = new World(w.level);
      g.silent = true;
      return { world: g, run: decodeInputs(k.keys), at: 0, pace: 1, due: 0, who: -2, help: k.help };
    };
    // Whoever led the last stretch usually ran on a little further.
    if (was && was.until < was.lead.n) {
      const g = ghost(was.lead);
      g.world.load(w.save()); g.world.help = was.lead.help; g.at = was.until;
      this.ghosts.push(g);
    }
    for (const k of leg.tries) {
      if (k === leg.lead) continue;
      const g = ghost(k);
      g.world.load(k.snap); g.world.help = k.help;
      this.ghosts.push(g);
    }
    w.load(leg.lead.snap);
    w.help = leg.lead.help;
    v.keys = decodeInputs(leg.lead.keys);
    v.at = 0;
    this.prev.x = w.s.x; this.prev.y = w.s.y;
  }

  _replay() {
    const v = this.show, w = this.world, leg = v.legs[v.leg];
    this.prev.x = w.s.x; this.prev.y = w.s.y;
    const over = w.s.won;
    if (!over) v.n++;
    w.step(over ? (w.s.x < w.w + 9 ? 2 : 0) : v.keys[v.at++] || 0);
    this.ghosts = this.ghosts.filter((g) => {
      if (g.at >= g.run.length) return false;
      this._follow(g);
      if (g.world.s.dead <= 0) return true;
      this.stage.fallen(g.world.s.x, g.world.s.y);
      return false;
    });
    if (w.events.length) { this.stage.handle(w.events, w); this.audio.events(w.events, w); this.on.note?.(this); }
    if (over || v.at > v.keys.length + 240) {
      if (++v.linger > 260) { v.linger = -1e9; this.on.replayed?.(this); }
    } else if (v.leg < v.legs.length - 1 && v.at >= leg.until) this._leg();
  }

  /** Leave the replay for the level the road was leading to, or start this one again. */
  afterReplay() {
    const { last } = this;
    if (last.kind === 'song') this.load(Math.min(last.index + 1, LEVELS.length - 1));
    else this.open(last.meta, last.level, last.kind);
  }

  /** Trade resolution for smoothness when a device can't keep up, and back. */
  _adapt(raw) {
    if (document.hidden || raw > 0.4 || raw <= 0) return;
    if (this.mode === 'play') { this.frames.push(raw); if (this.frames.length > 600) this.frames.splice(0, 200); }
    if (this.save.settings.high === true || !this.tempo.took(raw, this.on.slow)) return;
    this.look();
    // For the next visit. Not at once: it may still be finding out.
    clearTimeout(this._noted);
    this._noted = setTimeout(() => this.save.set('look', this.tempo.step), 5000);
  }

  /** As much picture as was found to be right, or whatever has been asked for. */
  look() {
    const { settings } = this.save, r = this.renderer, { tempo } = this;
    tempo.limit(settings.light ? 2 : 4);
    r.scale = settings.high === true ? 1 : tempo.scale;
    r.quality = settings.high === true || tempo.fine ? 1 : 0;
  }
}
