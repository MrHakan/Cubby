/**
 * Bosses.
 *
 * The Hush has taken the largest animal in each world, and that animal has the
 * notes. A boss is a list of moves, one list per hit taken, played in a loop:
 *
 *   leap          jumps to where you are; the landing sends waves along the floor
 *   dash n        runs at you, n lengths of the arena
 *   spit n        n drops of ink in an arc
 *   rain n        n drops from above
 *   rise, hunt t, plunge     up, follow you about, and down
 *   wait t        nothing, for a moment
 *   rest t        worn out: come down on its head, big, and it gives up a note
 *   stalk n, peck t       only the stork's: see stork.js
 *
 * Everything is announced before it happens, and nothing is random. Like the
 * rest of the simulation this only does arithmetic, so the solver can fight it.
 *
 * In company there is one boss for everybody. Each player's game runs its own, and
 * they agree because they follow the same rules: it goes for a different player
 * with every move, in an order they all work out alike. Where they drift apart,
 * one player's is right (see `follow`).
 */
import { DT } from './world.js';
import { headOf, stepStork, touchStork } from './stork.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Seconds of warning before each move, at the first phase. */
const TELL = { leap: 0.5, dash: 0.65, spit: 0.45, rain: 0.55, plunge: 0.45 };
/** Roughly how long each takes, for judging how far off the next rest is. */
const TAKES = { leap: 1.35, dash: 1.7, spit: 0.75, rain: 1.1, rise: 0.7, plunge: 0.8, wait: 0, hunt: 0, roar: 0.9 };

export function bossAtHome(spec, hits) {
  return {
    x: spec.x, y: spec.y, face: -1, hits,
    mode: hits >= spec.hits ? 'free' : 'sleep', arg: 0, i: -1, t: 0, stage: 0,
    from: 0, to: 0, open: false, reel: 0,
  };
}

const moves = (spec, b) => spec.phases[Math.min(b.hits, spec.phases.length - 1)];

function next(world, b) {
  const list = moves(world.level.boss, b);
  b.i = (b.i + 1) % list.length;
  [b.mode, b.arg = 1] = list[b.i];
  b.t = 0;
  b.stage = 0;
  b.open = b.mode === 'rest';
  world.emit('bossmove', { mode: b.mode, x: b.x, y: b.y });
}

/** Everybody it could go for, in an order that is the same for all of them. */
function prey(world) {
  const { s, crowd } = world, all = crowd.map(({ id, x }) => ({ id: String(id), x }));
  if (s.dead <= 0 || !all.length) all.push({ id: world.id, x: s.x });
  return all.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** Is it keeping its ink on? Only in company, until every plate is held. */
export const guarded = (world) => { const { guard } = world.level.boss; return guard >= 0 && !world.on[guard]; };

export function stepBoss(world) {
  const s = world.s, b = s.boss, spec = world.level.boss;
  if (b.mode === 'free') return;
  const pace = 1 + 0.12 * b.hits, floor = spec.y;
  // From wall to wall, unless the arena has corners it is kept out of.
  const lo = (spec.range ? spec.range[0] : world.level.entry.len + 1.5) + spec.hw, hi = (spec.range ? spec.range[1] : world.w - 0.6) - spec.hw;
  // Alone, that is you. Otherwise everybody has a turn.
  let goal = s.x;
  // The one on the rope is nothing for one alone. It nods off again.
  if (spec.legs && world.row.length === 1 && b.mode !== 'sleep' && b.reel <= 0) { Object.assign(b, { mode: 'sleep', i: -1, t: 0, stage: 0, open: false }); }
  if (world.crowd.length) { const all = prey(world); goal = all[(b.hits + Math.max(0, b.i)) % all.length].x; }
  b.t += DT;

  if (b.reel > 0) {
    b.reel -= DT;
    b.y = Math.max(floor, b.y - 14 * DT);
    if (b.reel <= 0) {
      if (b.hits >= spec.hits) { b.mode = 'free'; b.open = false; world.emit('freed', { x: b.x, y: b.y }); } else { b.i = -1; next(world, b); }
    }
    return;
  }

  const look = () => { b.face = goal < b.x ? -1 : 1; };
  const tell = (TELL[b.mode] || 0) / pace;
  const land = () => {
    b.y = floor;
    world.emit('bossland', { x: b.x, y: floor });
    if (spec.waves) for (const d of [-1, 1]) world.wave(b.x + d * spec.hw * 0.8, floor + 0.3, d * (6.6 + b.hits * 0.7));
  };

  switch (b.mode) {
    case 'sleep':
      if (spec.legs && world.row.length < 2) break;
      if (Math.abs(s.x - b.x) < 11 || world.crowd.some((c) => Math.abs(c.x - b.x) < 11)) { b.mode = 'roar'; b.t = 0; look(); world.emit('roar', { x: b.x, y: b.y }); }
      break;
    case 'roar':
      if (b.t > TAKES.roar) next(world, b);
      break;
    case 'leap': {
      if (b.t < tell) { look(); break; }
      if (b.stage === 0) { b.stage = 1; b.from = b.x; b.to = clamp(clamp(goal, b.x - 9, b.x + 9), lo, hi); world.emit('bossjump', { x: b.x, y: b.y }); }
      const u = Math.min(1, (b.t - tell) / (0.85 / pace));
      b.x = b.from + (b.to - b.from) * u;
      b.y = floor + 4 * 4.4 * u * (1 - u);
      if (u >= 1) { land(); next(world, b); }
      break;
    }
    case 'dash': {
      if (b.t < tell) { look(); break; }
      if (b.stage === 0) { b.stage = 1; b.to = b.face; b.from = b.arg; world.emit('bossdash', { x: b.x, y: b.y }); }
      if (b.stage === 1) {
        b.x += b.to * 12.5 * pace * DT;
        if (b.x <= lo || b.x >= hi) {
          b.x = clamp(b.x, lo, hi);
          world.emit('bossbump', { x: b.x + b.to * spec.hw, y: b.y + 1 });
          b.from--;
          if (b.from > 0) { b.to = -b.to; b.face = b.to; } else { b.stage = 2; b.t = tell; }
        }
      } else if (b.t > tell + 0.3) next(world, b);
      break;
    }
    case 'spit':
      if (b.t < tell) { look(); break; }
      if (b.stage === 0) {
        b.stage = 1;
        const aim = clamp((goal - b.x) / 1.05, -9, 9);
        for (let k = 0; k < b.arg; k++) world.lob(b.x + b.face * spec.hw * 0.6, b.y + spec.h * 0.75, aim + (k - (b.arg - 1) / 2) * 2.7, 10.5 + (k & 1) * 1.6);
        world.emit('spit', { x: b.x + b.face * spec.hw * 0.6, y: b.y + spec.h * 0.75 });
      }
      if (b.t > tell + 0.3) next(world, b);
      break;
    case 'rain':
      if (b.stage === 0 && b.t >= tell) {
        b.stage = 1;
        for (let k = 0; k < b.arg; k++) world.lob(clamp(goal + (k - (b.arg - 1) / 2) * 3.2, lo - spec.hw, hi + spec.hw), floor + 11 + (k & 1) * 1.8, 0, -1, 7);
        world.emit('rain', { x: b.x, y: b.y + spec.h });
      }
      if (b.t > tell + 0.55) next(world, b);
      break;
    case 'rise': {
      if (b.stage === 0) { b.stage = 1; b.from = b.y; world.emit('bossjump', { x: b.x, y: b.y }); }
      const u = Math.min(1, b.t / 0.7);
      b.y = b.from + (floor + 5.4 - b.from) * u * u * (3 - 2 * u);
      if (u >= 1) next(world, b);
      break;
    }
    case 'hunt': {
      look();
      const step = 6.2 * pace * DT, d = clamp(goal, lo, hi) - b.x;
      b.x += Math.abs(d) < step ? d : Math.sign(d) * step;
      if (b.t > b.arg / pace) next(world, b);
      break;
    }
    case 'plunge':
      if (b.t < tell) break;
      b.y -= 25 * DT;
      if (b.y <= floor) { land(); next(world, b); }
      break;
    case 'stalk':
    case 'peck':
    case 'down':
      stepStork(world, b, goal, lo, hi, next);
      break;
    case 'rest':
    case 'wait':
    default:
      if (b.mode === 'wait') look();
      if (b.t > b.arg / (b.mode === 'rest' ? 1 + 0.06 * b.hits : pace)) next(world, b);
  }
}

/** It has been hit: it gives up a note, a few steps away toward the middle of the floor. */
function hurt(world) {
  const s = world.s, b = s.boss, spec = world.level.boss;
  const mid = (world.level.entry.len + world.w) / 2, x = b.x + (b.x > mid ? -3.4 : 3.4);
  s.loose[b.hits] = { x, y: spec.y + 1.1, at: world.tick + 45, from: b.x };
  b.hits++;
  b.reel = 1.25;
  b.open = false;
  const head = spec.legs && headOf(b);
  world.emit('bosshit', { x: head ? head.x : b.x, y: head ? head.top : b.y + spec.h, hits: b.hits, of: spec.hits });
}

/** Somebody else has got further with theirs, so ours feels it too. */
export function catchUp(world, hits) {
  const b = world.s.boss;
  if (!b || b.reel > 0 || b.mode === 'free' || b.hits >= Math.min(hits, world.level.boss.hits) || world.s.dead > 0) return;
  if (b.mode === 'sleep') { b.mode = 'roar'; b.t = 0; }
  hurt(world);
}

const MODES = ['sleep', 'roar', 'leap', 'dash', 'spit', 'rain', 'rise', 'hunt', 'plunge', 'wait', 'rest', 'free', 'stalk', 'peck', 'down'];
const FREE = MODES.indexOf('free');
const Q = 50;

/** The whole of a boss in a few small numbers, for the others to go by. */
export function bossView(b) {
  const q = (v) => Math.round(v * Q);
  return [MODES.indexOf(b.mode), b.i, Math.round(b.t * 1000), b.stage, q(b.x), q(b.y), b.face, q(b.from), q(b.to), Math.round(b.reel * 1000), b.hits];
}

/** Is it lying on the ground, over there? */
export const fallen = (v) => MODES[v[0]] === 'down';

/** Has it been woken, over there? */
export const awake = (v) => v[0] > 0 && v[0] !== FREE && v[0] < MODES.length;

/**
 * Go by somebody else's boss, `ahead` seconds after they saw it like that. If ours
 * is as good as there already it is left alone, or it would twitch.
 */
export function follow(world, v, ahead) {
  const s = world.s, b = s.boss, spec = world.level.boss;
  if (!b || b.mode === 'free' || s.won || !awake(v) || v[10] !== b.hits) return false;
  const [mode, i, t, stage, x, y, face, from, to, reel] = v, list = moves(spec, b), name = MODES[mode];
  // It comes from a stranger: only a move it has, somewhere it could be.
  if (!Number.isInteger(i) || i < -1 || i >= list.length || (name !== 'roar' && list[i]?.[0] !== (name === 'down' ? 'peck' : name))) return false;
  // A hit is felt once, by everybody, and ours has been. Word from somebody still in the middle of it, or
  // so near the end of it that nothing is left when written down, would only have us feel it again.
  if (reel > 0 ? b.reel <= 0 : b.reel > 0 && name === b.mode && i === b.i) return false;
  if (b.hits >= spec.hits) return false;
  // Once it has fallen anywhere, it has fallen: word that it still stands is old.
  if (b.mode === 'down' && name === 'peck' && i === b.i) return false;
  const within = (n, lo, hi) => clamp(n, lo, hi), left = world.level.entry.len, right = world.w;
  const mine = { ...b }, { shots, dead } = s, { silent } = world;
  Object.assign(b, { mode: name, arg: name === 'roar' ? 0 : list[i][1] ?? 1, i, t: within(t / 1000, 0, 12), stage: within(stage, 0, 2), face: face < 0 ? -1 : 1, open: (name === 'rest' || (name === 'down' && stage === 1)) && reel <= 0,
    x: within(x / Q, left, right), y: within(y / Q, spec.y, spec.y + 12), reel: within(reel / 1000, 0, 1.25),
    // For a dash these are how many lengths are left, and which way. Otherwise they are places.
    from: name === 'dash' ? within(from / Q, 0, 5) : name === 'rise' ? within(from / Q, spec.y, spec.y + 12) : within(from / Q, left, right),
    to: name === 'dash' ? (to < 0 ? -1 : 1) : name === 'peck' || name === 'down' ? within(to / Q, 0, 1) : within(to / Q, left, right) });
  // Whatever it did in the meantime has been done; it is not thrown at us twice.
  s.shots = []; world.silent = true;
  for (let k = Math.round(ahead / DT); k > 0; k--) stepBoss(world);
  s.shots = shots; s.dead = dead; world.silent = silent;
  const near = mine.mode === b.mode && mine.i === b.i && (mine.reel > 0) === (b.reel > 0) && Math.abs(mine.t - b.t) < 0.2 && Math.abs(mine.x - b.x) < 1.2;
  if (near) Object.assign(b, mine);
  return !near;
}

/** Is Cubby touching the boss, and who comes off worse? True means Cubby. */
export function touchBoss(world, body) {
  const s = world.s, b = s.boss, spec = world.level.boss;
  if (b.mode === 'free' || b.reel > 0) return false;
  if (spec.legs) {
    const what = touchStork(world, body);
    if (what === 'hurt') return true;
    if (!what) return false;
    if (what === 'hit') { hurt(world); s.vy = 17 * s.g; } else { s.vy = (s.big ? 14.5 : 12) * s.g; world.emit('clank', { x: s.x, y: s.y - body.hh }); }
    s.slam = false; s.charge = true; s.cut = false; s.ground = false;
    return false;
  }
  if (Math.abs(s.x - b.x) > body.hw + spec.hw - 0.2) return false;
  const feet = s.y - body.hh, top = b.y + spec.h;
  if (feet > top || s.y + body.hh < b.y + 0.1) return false;

  if (s.vy * s.g < 0 && feet > top - 1) {
    if (b.open && s.big && !guarded(world)) {
      hurt(world);
      s.vy = 17 * s.g;
    } else {
      s.vy = (s.big ? 14.5 : 12) * s.g;
      world.emit('clank', { x: s.x, y: feet });
    }
    s.slam = false; s.charge = true; s.cut = false; s.ground = false;
    return false;
  }
  return !(b.open || b.mode === 'sleep' || b.mode === 'roar');
}

/** Seconds until it next has to catch its breath. The solver steers by this. */
export function untilRest(world) {
  const b = world.s.boss, list = moves(world.level.boss, b);
  if (b.open) return 0;
  if (b.mode === 'free') return 0;
  const long = ([m, a = 1]) => (m === 'hunt' || m === 'wait' ? a : m === 'dash' ? TELL.dash + 0.3 + a * 1.4 : TAKES[m] || 0);
  let t = b.reel > 0 ? b.reel : b.mode === 'sleep' ? 1 : b.mode === 'roar' ? TAKES.roar - b.t : Math.max(0, long([b.mode, b.arg]) - b.t);
  for (let k = b.reel > 0 || b.i < 0 ? 0 : b.i + 1, n = 0; n < list.length; k++, n++) {
    const m = list[k % list.length];
    if (m[0] === 'rest') break;
    t += long(m);
  }
  return t;
}
