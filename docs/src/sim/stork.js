/**
 * The stork, at the end of the rope.
 *
 * Its legs are too long for anybody to reach its head, so it has to come down.
 * It walks up to somebody and stabs at them, and then its beak is stuck in the
 * ground for a while. That is when a rope can go round its legs: two who are tied
 * together, one on either side of it, pulling. Once the rope is wound all the way
 * it falls over, and whoever comes down on its head knocks a note loose.
 *
 * Nobody decides whether the rope is wound. Every game knows who is tied to whom
 * and about where they are, so every game counts for itself. If one of them has
 * seen it fall, it has fallen (see `follow` in boss.js).
 */
import { DT } from './world.js';
import { LENGTH } from './rope.js';

export const STRIDE = 1.5;             // tiles from one step to the next
export const TAUT = LENGTH + 0.35;     // how far apart counts as pulling. Two who pull stand at 7.4 to 10, whatever the delay
export const FALL = 0.7;               // seconds it takes to go down
const WIND = 1;                        // seconds of everybody pulling, for the rope to be all the way round
const WARN = 0.95;                     // seconds its head is drawn back before it stabs
const STAB = 0.1;                      // and for how long that hurts
const LIES = 4.8;                      // seconds it stays down
const REACH = [1.9, 4.4];              // how near and how far it can stab
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const isStuck = (b) => b.mode === 'peck' && b.stage === 2;
export const warning = (b) => WARN / (1 + 0.12 * b.hits);
/** Where its head is, when that is anywhere near the ground: the middle, the top, and half its width. */
export function headOf(b) {
  if (b.mode === 'down') return { x: b.x + b.face * 6.7, top: b.y + 1.5, hw: 1.1 };
  if (b.mode === 'peck' && b.stage > 0) return { x: b.from - b.face * 0.9, top: b.y + 2.3, hw: 0.6 };
  return null;
}

/** How much of the rope is across its legs and pulled tight: 0 for none of it, 1 if everybody is pulling. */
export function across(world) {
  const { s, row, id, crowd } = world, b = s.boss;
  if (row.length < 2) return 0;
  const at = row.map((k) => (k === id ? (s.dead > 0 ? null : s) : crowd.find((c) => c.id === k) || null));
  let n = 0;
  for (let i = 0; i + 1 < at.length; i++) {
    const p = at[i], q = at[i + 1];
    if (!p || !q || p.y > b.y + 2.4 || q.y > b.y + 2.4) continue;
    const l = p.x - b.x, r = q.x - b.x;
    if (l * r < 0 && Math.min(Math.abs(l), Math.abs(r)) > 0.9 && Math.abs(l - r) >= TAUT) n++;
  }
  return n / (row.length - 1);
}

/** One step of the moves that only it has. `next` goes on to the one after. */
export function stepStork(world, b, goal, lo, hi, next) {
  const pace = 1 + 0.12 * b.hits;
  switch (b.mode) {
    case 'stalk': {
      if (b.stage === 0) {
        // Up to about where it can reach them, in whole steps, and no more than it has been told.
        b.stage = 1; b.face = goal < b.x ? -1 : 1; b.from = b.x;
        const n = Math.min(b.arg, Math.round(Math.max(0, Math.abs(goal - b.x) - 3) / STRIDE));
        b.to = clamp(b.x + b.face * n * STRIDE, lo, hi);
      }
      if (b.stage === 1) {
        const was = Math.floor(Math.abs(b.x - b.from) / STRIDE + 1e-6), d = b.to - b.x, step = 3 * pace * DT;
        b.x = Math.abs(d) <= step ? b.to : b.x + Math.sign(d) * step;
        if (Math.floor(Math.abs(b.x - b.from) / STRIDE + 1e-6) > was) world.emit('bossstep', { x: b.x + b.face * 0.8, y: b.y });
        if (b.x === b.to) { b.stage = 2; b.t = 0; }
      } else if (b.t > 0.22) next(world, b);
      return;
    }
    case 'peck': {
      const warn = warning(b);
      if (b.stage === 0) {
        // It makes up its mind early, so there is time to get out of the way.
        if (b.t < warn * 0.4) { b.face = goal < b.x ? -1 : 1; b.from = clamp(b.x + b.face * clamp(Math.abs(goal - b.x), ...REACH), world.level.entry.len, world.w); b.to = 0; }
        if (b.t >= warn) { b.stage = 1; world.emit('peck', { x: b.from, y: b.y }); }
        return;
      }
      if (b.stage === 1) { if (b.t >= warn + STAB) b.stage = 2; return; }
      const share = across(world), was = Math.floor(b.to * 4);
      b.to = clamp(b.to + (share > 0 ? (share * DT) / WIND : -0.35 * DT), 0, 1);
      if (Math.floor(b.to * 4) > was) world.emit('windup', { x: b.x, y: b.y + 1, n: Math.floor(b.to * 4) });
      if (b.to >= 1) topple(world, b);
      else if (b.t > warn + STAB + b.arg) { world.emit('unstuck', { x: b.from, y: b.y }); next(world, b); }
      return;
    }
    case 'down':
      if (b.stage === 0) { if (b.t >= FALL) { b.stage = 1; b.open = true; world.emit('bossland', { x: b.x + b.face * 4, y: b.y }); } return; }
      if (b.t > FALL + LIES / (1 + 0.06 * b.hits)) { b.open = false; world.emit('unstuck', { x: b.x, y: b.y }); next(world, b); }
      return;
    default:
  }
}

export function topple(world, b) {
  Object.assign(b, { mode: 'down', t: 0, stage: 0, open: false, to: 1 });
  world.emit('topple', { x: b.x, y: b.y + 3 });
}

/** @returns {'hit'|'hurt'|'clank'|null} what comes of touching it, if anything */
export function touchStork(world, body) {
  const s = world.s, b = s.boss, feet = s.y - body.hh, low = feet - b.y;
  // The point of its beak, and a foot as it comes down.
  if (b.mode === 'peck' && b.stage === 1 && low < 1.6 && Math.abs(s.x - b.from) < body.hw + 0.45) return 'hurt';
  if (b.mode === 'stalk' && low < 0.9 && Math.abs(s.x - b.x - b.face * 0.8) < body.hw + 0.3) {
    const gone = Math.abs(b.x - b.from), n = Math.floor(gone / STRIDE + 1e-6);
    if (n > 0 && (b.stage === 1 ? gone - n * STRIDE < 0.12 : b.t < 0.04)) return 'hurt';
  }
  const h = headOf(b);
  if (!h || Math.abs(s.x - h.x) > body.hw + h.hw || s.vy * s.g >= 0 || feet > h.top || feet < h.top - 1) return null;
  return b.open && s.big ? 'hit' : 'clank';
}
