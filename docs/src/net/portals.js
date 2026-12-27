/**
 * Portals: how two people in the same level find each other.
 *
 * No names, no codes and no list of rooms. Open a portal somewhere in a level
 * and it says so, over and over, under a word made from that level. Any
 * game standing in the same level is listening for that word, so the portal
 * appears there too. Whoever goes through starts posting where their Cubby is
 * to the portal's own word, and that is all a room is: the people who post there.
 *
 * What travels is a level, an outfit, where a Cubby is and which notes it has.
 * It all comes from strangers, so everything is measured before it is used, and
 * nothing in here can do more than draw a Cubby or hand you a note.
 */
import { BIG, SMALL } from '../sim/world.js';

export const MOST = 4;                  // Cubbys in one room, you included
const TELL = 5000;                      // how often an open portal says so
const FORGET = 13000;                   // and how long one is remembered after it stops
const STEP = 40;                        // ms between two poses
const PACK = 160;                       // ms of poses in one message
const IDLE = 1200;                      // how often somebody standing still says so
const GONE = 7000;                      // unheard from for this long is gone
const ROUNDS = 60000;                   // a level can be started over this often
const MEET = 4000;                      // how long after setting off somebody may still cross our path
const LAG = 270;                        // how far behind the others are drawn

const HEX16 = /^[0-9a-f]{16}$/;
const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

/** Sixteen hex digits from any text. Not a secret, only a name. */
export function hash(text) {
  let a = 0x811c9dc5, b = 0x1b873593;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = (Math.imul(b ^ c, 0x85ebca6b) + ((b << 13) | (b >>> 19))) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/** The name of a level: the same for two people only if their levels are the same, tile for tile. */
export const placeOf = (id, rooms) => hash(`${id}|${rooms.join('|')}`);

const F = { big: 1, ground: 2, slam: 4, dead: 8, up: 16, left: 32, hidden: 64, started: 128 };
const Q = 50;                           // poses are measured to a fiftieth of a tile

/** Everything about a Cubby that somebody else needs to draw it. */
function poseOf(m) {
  const flags = (m.big ? F.big : 0) | (m.ground ? F.ground : 0) | (m.slam ? F.slam : 0) | (m.dead ? F.dead : 0)
    | (m.g < 0 ? F.up : 0) | (m.face < 0 ? F.left : 0) | (m.hidden ? F.hidden : 0) | (m.started ? F.started : 0);
  // On something that moves, where on it. It may not be in quite the same place over there.
  return [Math.round((m.x - m.rx) * Q), Math.round((m.y - m.ry) * Q), flags, m.ride];
}
const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];

/** Somebody else in the room. */
class Friend {
  constructor(id) {
    this.id = id;
    this.poses = [];                    // { t, place, x, y, flags, ride }, in their time
    this.drift = Infinity;              // our clock less theirs, at its quickest
    this.at = 0;
    this.coat = 0; this.place = ''; this.beat = null;
    this.going = null;                  // the level they have set off for, and when
    this.round = 0;                     // how often this level has been started over together
    this.resting = false;               // they have a menu open, or are looking at something else
    this.line = null;                   // how long their own line takes, in ms, by their account
    this.late = 0;                      // how much later than at best their messages have been coming
    this.wear = null; this.wore = -Infinity;      // the talisman they wear, since when, and when they said so
    this.end = null;                    // when they were at the way out with everybody else, by their clock
  }

  /** @param {object} m a message that has been checked @param {number} now */
  hear(m, now) {
    const { place, round } = this;
    this.at = now;
    this.coat = m.c; this.place = m.l; this.round = m.o || 0; this.resting = m.p === 1;
    this.party = m.z; this.solved = m.u; this.latched = m.q; this.boss = m.b; this.view = m.w || null; this.hush = m.h === undefined ? null : m.h / 10; this.news = true;
    // The quickest message so far says how far apart the clocks are. Creep, in case they part.
    // Which talisman, by the latest word: an older one may turn up after it.
    if (m.t >= this.wore || m.t < this.wore - 5000 || place !== m.l || round !== this.round) { this.wore = m.t; this.wear = m.j ? { eye: m.j[0], at: m.j[1] } : null; }
    this.drift = Math.min(this.drift + 0.5, now - m.t);
    this.line = m.g ?? null;
    this.late = Math.max(now - m.t - this.drift, this.late * 0.8);
    const last = this.poses.at(-1), n = m.s.length;
    if (last && m.t < last.t - 5000) { this.poses = []; this.drift = now - m.t; }       // they started again
    m.s.forEach((s, i) => {
      const t = m.t - (n - 1 - i) * STEP, p = { t, place: m.l, round: this.round, x: s[0] / Q, y: s[1] / Q, flags: s[2], ride: s[3], notes: m.n, doors: m.d, party: m.z }, was = this.poses.at(-1);
      if (was && t <= was.t) return;                                                      // late, and already covered
      // Nothing is sent while somebody stands still, so they stood still until just before this.
      if (was && t - was.t > STEP * 1.6 && was.place === p.place) this.poses.push({ ...was, t: t - STEP });
      this.poses.push(p);
    });
    if (this.poses.length > 90) this.poses.splice(0, this.poses.length - 90);
    const s = this.poses.at(-1);
    this.beat = s.flags & F.started ? { tick: m.k, at: now } : null;
    this.where = m.i;
    if (place !== m.l || round !== this.round) this.since = now;
  }

  _now(now) {
    const t = now - this.drift - LAG, k = this.poses;
    let i = k.length - 1;
    while (i > 0 && k[i].t > t) i--;
    return i;
  }

  /** Where they have just been standing in the level they are in now, the latest first, each in their layout of it. */
  footings() {
    return this.poses.filter((k) => k.place === this.place && k.round === this.round && k.flags & F.ground && !(k.flags & (F.dead | F.up | F.hidden)) && k.ride < 0)
      .map((k) => ({ x: k.x, y: k.y - (k.flags & F.big ? BIG.hh : SMALL.hh), party: k.party })).reverse();
  }

  /** Whether they have just lost a life. */
  get down() { return !!(this.poses.at(-1).flags & F.dead); }

  /**
   * Not where they are drawn, but the latest anybody has heard of them, and how
   * far they may have got since. `lag` is how long a message takes, in seconds.
   */
  ahead(now, lag, ride) {
    const k = this.poses, a = k.at(-1), m = a.ride >= 0 ? ride(a.ride) : null, f = a.flags;
    let b = a;
    for (let i = k.length - 2; i >= 0 && a.t - k[i].t <= STEP * 3.5; i--) if (k[i].place === a.place && k[i].round === a.round && k[i].ride === a.ride) b = k[i]; else break;
    const age = Math.max(0, Math.min(0.35, (now - this.drift - a.t) / 1000 + lag)), dt = (a.t - b.t) / 1000;
    let vx = 0, vy = 0;
    if (dt > 0 && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < dt * 40) { vx = (a.x - b.x) / dt; vy = f & F.ground ? 0 : (a.y - b.y) / dt; }
    return { x: a.x + (m ? m.x : 0), y: a.y + (m ? m.y : 0), dx: vx * age, dy: vy * age, party: a.party, ground: !!(f & F.ground), dead: !!(f & F.dead), hidden: !!(f & F.hidden) };
  }

  /** What they had found by the moment they are drawn at, so a note goes as they touch it. */
  has(now) { return this.poses[this._now(now)]; }

  /**
   * Where they are, a moment ago.
   * @param {(ride:number, place:string)=>({x:number,y:number}|null)} ride where a moving thing is over here
   */
  pose(now, ride) {
    const t = now - this.drift - LAG, k = this.poses, i = this._now(now);
    const a = k[i], b = k[i + 1] && k[i + 1].place === a.place ? k[i + 1] : a;
    const at = (p) => { const m = p.ride >= 0 ? ride(p.ride, p.place) : null; return m ? { x: p.x + m.x, y: p.y + m.y } : p; };
    const p = at(a), q = at(b), far = Math.abs(p.x - q.x) + Math.abs(p.y - q.y) > 2.5;
    const u = a === b || far ? 0 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))), dt = a === b || far ? 1 : (b.t - a.t) / 1000;
    const f = a.flags, moving = a !== b && !far;
    return {
      place: a.place, round: a.round, party: a.party, x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u,
      vx: moving ? (q.x - p.x) / dt : 0, vy: moving ? (q.y - p.y) / dt : 0,
      big: !!(f & F.big), ground: !!(f & F.ground), slam: !!(f & F.slam), dead: !!(f & F.dead), hidden: !!(f & F.hidden),
      g: f & F.up ? -1 : 1, face: f & F.left ? -1 : 1, charge: true, wall: 0,
    };
  }
}

/** How good a line is, from 3 down to 0, for a time there and back, how unsteady it is, and how long it has been silent. */
export const quality = (ms, late = 0, silent = 0) => (silent > 3200 ? 0 : (ms ?? 0) > 600 || late > 800 ? 1 : (ms ?? 0) > 260 || late > 380 ? 2 : 3);

/** Is this a message about a Cubby, with nothing odd in it? */
function readable(m, coats) {
  // A boss is eleven numbers, or not there.
  const boss = m.w === undefined || (Array.isArray(m.w) && m.w.length === 11 && m.w.every((v) => whole(v, -60000, 60000)));
  const worn = m.j === undefined || (Array.isArray(m.j) && m.j.length === 2 && whole(m.j[0], 0, MOST - 2) && whole(m.j[1], 0, 1e8));
  return boss && worn && (m.o === undefined || whole(m.o, 0, ROUNDS)) && (m.p === undefined || m.p === 1) && (m.g === undefined || whole(m.g, 0, 9999)) && (m.h === undefined || whole(m.h, -1000, 7000)) && HEX16.test(m.l) && whole(m.c, 0, coats - 1) && whole(m.n, 0, 65535) && whole(m.z, 1, MOST) && whole(m.u, 0, 255) && whole(m.q, 0, 65535) && whole(m.b, 0, 9) && whole(m.i, -1, 60000) && whole(m.d, 0, 3) && whole(m.k, 0, 1e8) && Number.isFinite(m.t) && Math.abs(m.t) < 1e13
    && Array.isArray(m.s) && m.s.length > 0 && m.s.length <= 8
    && m.s.every((s) => Array.isArray(s) && s.length === 4 && whole(s[0], -100 * Q, 700 * Q) && whole(s[1], -60 * Q, 120 * Q) && whole(s[2], 0, 255) && whole(s[3], -1, 200));
}

export class Portals {
  /**
   * @param {{office:{me:string|null, listen:Function, say:Function}, coats:number, now?:()=>number, random?:()=>number}} o
   * `office` can be anything that listens and says; the tests use a corkboard.
   */
  constructor({ office, coats, now = () => performance.now(), random = Math.random }) {
    Object.assign(this, { office, coats, now, random });
    this.on = {};                       // appear(portal), join(friend), part(friend), change()
    this.place = null;                  // the level we are in
    this.round = 0;                     // and which start of it, if it has been started over together
    this.room = null;                   // the room we are in
    this.portal = null;                 // ours, if it is open: { place }
    this.going = null;                  // the last time we set off after a friend: { from, place, n, at }
    this.coat = 0;
    this.friends = new Map();
    this.found = new Map();             // room -> { room, from, coat, at, first }
    this.told = -Infinity; this.owed = Infinity; this.asked = -Infinity;
    this.met = -Infinity;               // when somebody last turned up
    this.entered = -Infinity; this.anew = -Infinity; this.told4 = new Map();
    this.pack = []; this.sent = -Infinity; this.last = null; this.due = 0;
  }

  _word(kind, name) { return `cubby-2-${kind}-${name}`; }

  _listen() {
    this.office.listen([...(this.place ? [this._word('level', this.place)] : []), ...(this.room ? [this._word('room', this.room)] : [])]);
  }

  /** The post office has just opened, or opened again. */
  hello() { this._listen(); this.asked = -Infinity; this._ask(); if (this.portal) this.owed = this.now() + 400; }

  _ask() {
    const now = this.now();
    if (!this.place || now - this.asked < 1500) return;
    this.asked = now;
    this.office.say(this._word('level', this.place), { v: 1, a: 'ask' });
  }

  /** We are in a level now, or nowhere. Whoever we are with stays with us. */
  at(place, round = 0) {
    if (place === this.place && round === this.round) return;
    this._flush();
    if (this.portal) this.shut();
    this.place = place; this.round = round;
    this.last = null; this.sent = -Infinity;             // tell them at once
    this.anew = this.now();
    this.found.clear();
    this._listen();
    this.asked = -Infinity;
    this._ask();
    this.on.change?.();
  }

  /** Portals open in this level that we are not already part of. */
  get portals() { return [...this.found.values()].filter((p) => p.room !== this.room).sort((a, b) => a.first - b.first).slice(0, 3); }
  get full() { return this.friends.size + 1 >= MOST; }
  /** The people here with us, in the same level. */
  here() { return [...this.friends.values()].filter((f) => this.beside(f)); }
  /** Our own line, 3 to 0. */
  get mine() { return this.office.up === false ? 0 : quality(this.office.line?.ms); }
  /** And a friend's. If ours is bad, their messages are late for us whatever theirs is like, so that is not held against them. */
  theirs(f) { return quality(f.line, this.mine === 3 ? f.late : 0, this.mine > 0 ? this.now() - f.at : 0); }
  /** In the same level, and the same start of it. */
  beside(f) { return f.place === this.place && f.round === this.round; }
  /** People still in this level who have only just started over, or whom we have: they may be right back. */
  parted(ms) { const now = this.now(); return [...this.friends.values()].filter((f) => f.place === this.place && f.round !== this.round && now - Math.max(f.since, this.anew) < ms); }
  /** And those who have been in another one for a while, if it is one we could go to. */
  elsewhere() { const now = this.now(), coming = this.coming(); return [...this.friends.values()].filter((f) => !this.beside(f) && f.where >= 0 && now - f.since > (f.place === this.place ? 300 : 2500) && !coming.includes(f)); }
  /** Those on their way to this one. */
  coming() { const now = this.now(); return [...this.friends.values()].filter((f) => f.going?.place === this.place && !this.beside(f) && now - f.going.at < MEET); }

  /** We are off to a friend's level. Saying so first keeps two people from passing each other on the way. */
  go(place) {
    this.going = { from: this.place, place, n: 1 + this.here().length, at: this.now() };
    this.office.say(this._word('room', this.room), { v: 1, a: 'go', l: place, n: this.going.n });
  }

  /**
   * Whoever has set off for the level we set off from, if it is for them to go and
   * for us to stay. Those with more company stay; if that is the same, the later
   * name does. Both sides go by what was said, so they always agree.
   */
  get crossing() {
    const me = this.going, now = this.now();
    if (!me || now - me.at > MEET) return null;
    return [...this.friends.values()].find((f) => f.going?.place === me.from && now - f.going.at < MEET && (f.going.n - me.n || (f.id < this.office.me ? -1 : 1)) < 0) || null;
  }

  /** Those who say that everybody was at the way out of this level, just now. */
  left(ms) { const now = this.now(); return [...this.friends.values()].filter((f) => f.end?.place === this.place && now - f.end.at < ms); }

  /** We are at the way out with everybody. `n` is how many of us this run counts for, or 0. */
  finish(tick, n) { this.office.say(this._word('room', this.room), { v: 1, a: 'end', l: this.place, k: tick, n }); }

  /** A picture over our head. */
  emote(e) { this.office.say(this._word('room', this.room), { v: 1, a: 'em', e }); }

  /** A room of our own, that nobody can see from outside. A portal opens it to the level, a link to whoever has it. */
  host() { if (!this.room) { this._enter(Array.from({ length: 16 }, () => Math.floor(this.random() * 16).toString(16)).join('')); this.on.change?.(); } }

  /** Into a room we were given the name of. */
  join(room) { this.leave(); this._enter(room); this.on.change?.(); }

  /** @param {{x:number, y:number, party:number}} spot where it stands, and in which layout of the level */
  open(spot) {
    if (this.portal || !this.place) return;
    this.host();
    this.portal = { place: this.place, ...spot };
    this._tell();
    this.on.change?.();
  }

  shut() {
    if (!this.portal) return;
    this.office.say(this._word('level', this.portal.place), { v: 1, a: 'shut', r: this.room });
    this.portal = null;
    if (!this.friends.size) this._enter(null);
    this.on.change?.();
  }

  /** Go through somebody's portal. */
  through(room) {
    if (!this.found.has(room)) return false;
    this.leave();
    this._enter(room);
    this.on.change?.();
    return true;
  }

  /** Go our own way. */
  leave() {
    if (!this.room) return;
    if (this.portal) { this.office.say(this._word('level', this.portal.place), { v: 1, a: 'shut', r: this.room }); this.portal = null; }
    this.office.say(this._word('room', this.room), { v: 1, a: 'bye' });
    this._enter(null);
    this.on.change?.();
  }

  _enter(room) {
    this.room = room;
    this.friends.clear();
    this.going = null;
    this.entered = this.now();
    this.told4 = new Map();
    this.pack = []; this.last = null; this.sent = -Infinity;
    this._listen();
  }

  _tell() {
    this.told = this.now();
    this.owed = Infinity;
    if (!this.full) this.office.say(this._word('level', this.portal.place), { v: 1, a: 'open', r: this.room, c: this.coat, x: Math.round(this.portal.x * Q), y: Math.round(this.portal.y * Q), z: this.portal.party, ...(this.round ? { o: this.round } : {}) });
  }

  /** @param {string} word @param {string} from @param {object} m */
  hear(word, from, m) {
    const now = this.now();
    if (this.place && word === this._word('level', this.place)) {
      if (m.a === 'ask') { if (this.portal) this.owed = Math.min(this.owed, Math.max(now + 80 + this.random() * 300, this.told + 1000)); return; }
      if (typeof m.r !== 'string' || !HEX16.test(m.r)) return;
      const was = this.found.get(m.r);
      if (m.a === 'shut') { if (was?.from === from) { this.found.delete(m.r); this.on.change?.(); } return; }
      if (m.a !== 'open' || !whole(m.c, 0, this.coats - 1) || !whole(m.x, 0, 700 * Q) || !whole(m.y, 0, 120 * Q) || !whole(m.z, 1, MOST) || !(m.o === undefined || whole(m.o, 0, ROUNDS)) || (was && was.from !== from)) return;
      const spot = { x: m.x / Q, y: m.y / Q, party: m.z, round: m.o || 0 };
      if (was) { Object.assign(was, spot, { at: now, coat: m.c }); return; }
      // One portal a person, and not so many that they could fill the memory.
      for (const [k, p] of this.found) if (p.from === from) this.found.delete(k);
      if (this.found.size >= 12) return;
      const p = { room: m.r, from, coat: m.c, at: now, first: now, ...spot };
      this.found.set(m.r, p);
      if (m.r !== this.room) { this.on.appear?.(p); this.on.change?.(); }
      return;
    }
    if (!this.room || word !== this._word('room', this.room)) return;
    const f = this.friends.get(from);
    if (m.a === 'bye') { if (f) this._part(f); return; }
    if (m.a === 'go') { if (f && typeof m.l === 'string' && HEX16.test(m.l) && whole(m.n, 1, MOST)) { f.going = { place: m.l, n: m.n, at: now }; this.on.change?.(); } return; }
    if (m.a === 'end') { if (f && typeof m.l === 'string' && HEX16.test(m.l) && whole(m.k, 0, 1e8) && whole(m.n, 0, MOST)) f.end = { place: m.l, tick: m.k, n: m.n, at: now }; return; }
    // Not faster than anybody could mean them.
    if (m.a === 'em') { if (f && whole(m.e, 0, 31) && now - (f.showed || -Infinity) > 250) { f.showed = now; this.on.emote?.(f, m.e); } return; }
    // Four is all there is room for. Only somebody new can be turned away.
    if (m.a === 'full') { if (m.to === this.office.me && now - this.entered < 10000) { this.leave(); this.on.full?.(); } return; }
    if (m.a !== 'is' || !readable(m, this.coats)) return;
    if (f) { f.hear(m, now); return; }
    if (this.full) {
      if (this.told4.size < 40 && now - (this.told4.get(from) || -Infinity) > 2000) { this.told4.set(from, now); this.office.say(word, { v: 1, a: 'full', to: from }); }
      return;
    }
    const fresh = new Friend(from);
    fresh.hear(m, now);
    this.friends.set(from, fresh);
    this.met = now;
    this.last = null;                                    // say where we are, even if we have not moved
    this.sent = -Infinity;
    this.on.join?.(fresh);
    this.on.change?.();
  }

  _part(f) { this.friends.delete(f.id); this.on.part?.(f); this.on.change?.(); }

  /**
   * Once a frame.
   * @param {object|null} me our own Cubby: x, y, big, ground, slam, dead, g, face, hidden, started, ride, rx, ry, tick, notes, doors,
   * and what the level looks like over here: party, solved, latched, boss; and where: which level it is
   */
  tick(me) {
    const now = this.now();
    let changed = false;
    for (const [k, p] of this.found) if (now - p.at > FORGET) { this.found.delete(k); changed = true; }
    for (const f of [...this.friends.values()]) if (now - f.at > GONE) this._part(f);
    if (this.portal && (now >= this.owed || now - this.told > TELL)) this._tell();
    if (changed) this.on.change?.();
    if (!this.room || !me || !this.place) return;
    if (!!me.resting !== !!this.me?.resting || me.wear?.[0] !== this.me?.wear?.[0]) this.last = null;      // they should know at once
    this.me = me;
    if (now < this.due) return;
    // Steps of our own clock, however uneven the frames are.
    this.due = now - this.due > STEP * 4 ? now + STEP : this.due + STEP;
    const pose = poseOf(me);
    if (!this.pack.length && same(pose, this.last) && now - this.sent < IDLE) return;
    this.pack.push(pose);
    this.last = pose;
    this.end = now;
    if (this.pack.length * STEP >= PACK || same(pose, this.pack.at(-2)) || now - this.sent > IDLE) this._flush();
  }

  _flush() {
    if (!this.pack.length || !this.room || !this.me) { this.pack = []; return; }
    const { me } = this;
    this.office.say(this._word('room', this.room), {
      v: 1, a: 'is', l: this.place, ...(this.round ? { o: this.round } : {}), ...(me.resting ? { p: 1 } : {}), ...(me.line == null ? {} : { g: Math.min(9999, me.line) }), i: me.where, c: this.coat, n: me.notes & 65535, d: me.doors & 3, z: me.party, u: me.solved, q: me.latched, b: me.boss, ...(me.view ? { w: me.view } : {}), ...(me.wear ? { j: me.wear } : {}), ...(me.hush === null || me.hush === undefined ? {} : { h: Math.round(me.hush * 10) }), k: me.tick, t: Math.round(this.end), s: this.pack,
    });
    this.sent = this.now();
    this.pack = [];
  }

  /** What the level's clock says for whoever is already running, or null. Nobody's runs fast, so the one furthest on is right. */
  clock() {
    const now = this.now(), all = this.here().filter((f) => f.beat).map((f) => Math.round(f.beat.tick + ((now - f.beat.at + 120) * 120) / 1000));
    return all.length ? Math.max(...all) : null;
  }
}
