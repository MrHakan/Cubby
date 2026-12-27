/**
 * Two, three or four whole games in one process, on a line as bad as you like.
 * Everything but the picture, the sound and the relay is the real thing.
 */
globalThis.NodeFilter = {};
globalThis.document = { documentElement: { lang: 'en' }, body: null, title: '', createTreeWalker: () => ({ nextNode: () => null }), querySelector: () => ({ blur() {} }), querySelectorAll: () => [], createElement: () => ({}) };
const { Portals, hash } = await import('../docs/src/net/portals.js');
const { Game } = await import('../docs/src/game.js');
const { World } = await import('../docs/src/sim/world.js');
const { partyOf } = await import('../docs/src/levels/party.js');
const { getRope } = await import('../docs/src/levels/ropes.js');
const { getKnot } = await import('../docs/src/levels/knot.js');

const quiet = () => new Proxy({}, { get: (_, k) => (k === 'then' ? undefined : () => {}) });
export const dice = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

/**
 * @param {number} o.lag ms from one to another @param {number} o.jitter up to how much more, for each message alone, so they overtake
 * @param {number} o.loss how many never arrive @param {number} o.fps frames a second
 */
export function crew({ n = 2, rope = 0, knot = 0, lag = 100, jitter = 60, loss = 0, seed = 1, fps = 60, ids = null, level = null, post = null }) {
  const r = dice(seed), board = [], team = [], room = hash('room');
  const c = { team, clock: 1000, lag, jitter, loss, stats: { sent: 0, lost: 0 } };
  for (let k = 0; k < n; k++) c.add = add, add(ids?.[k] ?? `${'abcd'[k]}`.repeat(8));
  function add(id) {
    const office = { me: id, up: true, line: { ms: lag }, listen() {}, say: (word, what) => {
      if (p.cut) return;
      c.stats.sent++;
      for (const o of team) if (o !== p) { if (r() < c.loss) { c.stats.lost++; continue; } board.push({ at: c.clock + c.lag + r() * c.jitter, to: o, word, from: id, what: JSON.parse(JSON.stringify(what)) }); }
    } };
    const net = new Portals({ coats: 9, now: () => c.clock, random: r, office });
    // Everybody's clock says something else.
    const p = { id, net, mask: 0, bot: null, cut: false, frames: true, log: [] };
    const g = p.g = new Game({ stage: quiet(), renderer: { aspect: 1.7 }, audio: quiet(), save: { level: () => null, record: () => ({}), settings: { speed: 1, ghost: 'off' }, recordRope: () => ({}), recordKnot: () => ({}), recordTeam: () => ({}) }, input: { poll() {}, release() {}, take: () => (p.bot ? p.bot(p) | 0 : p.mask) } });
    g._ready = (k) => { const base = g.world.level.base || g.world.level; if (g.setsOf !== base) { g.setsOf = base; g.sets = new Map(); } if (!g.sets.get(k)) g.sets.set(k, {}); };
    g._prepare = () => { const i = g._after(); if (i < 0) { g.ahead = null; return; } const l = partyOf(getRope(i), g.world.level.party); g.ahead = { index: i, level: l, world: new World(l), up: true, put() {} }; };
    g.net = net;
    if (post) g.open(post.meta, post.level, 'post'); else if (knot) g.open(...(knot.length ? knot : getKnot(knot)), 'rope'); else if (level) { g.open({ id: 'test', title: 'test', nthRope: 0, rope: true }, level, 'rope'); g.kind = 'rope'; } else g.loadRope(rope);
    net._enter(room);
    team.push(p);
    return p;
  }
  /** Go on for so many ms. `each` is called once a frame, and can end it by returning true. */
  c.run = (ms, each) => {
    for (const end = c.clock + ms; c.clock < end;) {
      c.clock += 1000 / fps;
      board.sort((a, b) => a.at - b.at);
      while (board.length && board[0].at <= c.clock) { const m = board.shift(); if (!m.to.cut) m.to.net.hear(m.word, m.from, m.what); }
      for (const p of team) {
        if (p.frames) p.g.advance(1 / fps);
        else if (c.clock - (p.beat || 0) >= 1000) { p.beat = c.clock; p.g.behindYou(); }
      }
      if (each?.(c)) return true;
    }
    return false;
  };
  /** Everybody where we say, standing, and long enough for all of them to know. */
  c.place = (spots, big = []) => {
    team.forEach((p, i) => { const w = p.g.world; Object.assign(w.s, { x: spots[i].x, y: spots[i].y + ((big[i] ?? true) ? 0.47 : 0.235) + 0.01, big: big[i] ?? true, vx: 0, vy: 0, started: true, dead: 0, reel: 0, idle: 0, ground: false }); p.g.tether.ends.clear(); p.mask = 0; p.bot = null; });
    c.run(1600);
  };
  return c;
}
