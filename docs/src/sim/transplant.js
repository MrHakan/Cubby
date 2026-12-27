/**
 * Carry a run from one layout of a level into another, mid-stride.
 *
 * The rooms are the same rooms, only further along or closer together, so every
 * note, crack, walker and bell is looked up by the room it is in. Cubby keeps his
 * place in his. If his room is gone, he is set down at the start of the next.
 */
import { BIG, SMALL, World } from './world.js';
import { across, pieceAt } from '../levels/party.js';

/** @returns {{world: World, dx: number}} the new world, and how far everything near Cubby has moved */
export function transplant(old, level) {
  const from = old.level, world = new World(level);
  const to = (x) => across(from, level, x);
  /** Which of `list` over here is that one over there? */
  const twin = (k, list) => { const x = to(k.x); return x === null ? -1 : list.findIndex((m) => Math.abs(m.x - x) < 0.01 && Math.abs(m.y - k.y) < 0.01); };
  const each = (list, there, f) => list.forEach((k, i) => { const j = twin(k, there); if (j >= 0) f(i, j); });

  /** Everything but Cubby himself. */
  const carry = (s) => {
    const out = world._copy(world._fresh());
    for (const [k, v] of Object.entries(s)) if (typeof v !== 'object') out[k] = v;
    out.notes = 0; out.graces = 0;
    // A boss level has no rooms to move, and its notes are wherever the fight left them.
    // On a rope a room may be longer for more, but the notes and bells come in the same order.
    if (level.boss || level.data.rope) out.notes = s.notes;
    else each(from.notes, level.notes, (i, j) => { if (s.notes & (1 << i)) out.notes |= 1 << j; });
    each(from.graces, level.graces, (i, j) => { if (s.graces & (1 << i)) out.graces |= 1 << j; });
    each(from.tune, level.tune, (i, j) => { out.tune[j] = s.tune[i]; });
    each(from.shells, level.shells, (i, j) => { out.shells[j] = s.shells[i]; });
    each(from.walkers, level.walkers, (i, j) => { const k = s.walkers[i]; out.walkers[j] = { ...k, x: k.x + level.walkers[j].x - from.walkers[i].x }; });
    old.dynCells.forEach((cell, i) => {
      const x = to((cell % old.w) + 0.5), y = (cell / old.w) | 0;
      const j = x === null ? -1 : world.slot[y * world.w + Math.floor(x)];
      if (j >= 0) out.dyn[j] = s.dyn[i];
    });
    out.shots = s.shots.flatMap((k) => { const x = to(k.x); return x === null ? [] : [{ ...k, x }]; });
    out.boss = s.boss ? { ...s.boss } : null;
    out.loose = s.loose.map((k) => ({ ...k }));
    out.bell = s.bell < 0 || level.data.rope ? s.bell : twin(from.bells[s.bell], level.bells);
    out.mover = s.mover < 0 ? -1 : old.movers[s.mover] ? twin({ x: from.movers[s.mover].x, y: from.movers[s.mover].y }, level.movers) : -1;
    out.horn = s.horn < 0 ? -1 : twin(from.horns[s.horn], level.horns);
    out.rail = s.rail < 0 ? -1 : twin({ x: from.strings[s.rail].x0, y: from.strings[s.rail].y0 }, level.strings.map((k) => ({ x: k.x0, y: k.y0 })));
    out.ghostCh = 0;
    // And Cubby.
    const x = to(s.x);
    if (x !== null) out.x = x;
    else {
      const here = pieceAt(from, s.x), next = from.pieces[from.pieces.indexOf(here) + 1], home = next && level.pieces.find((p) => p.key === next.key);
      // The room he was in was only there for company.
      const b = s.big ? BIG : SMALL, duet = from.duets.find((d) => `d${d.slot}` === here.key);
      out.x = home ? home.x - 0.6 : level.w - 1.5;
      out.y = duet.y + b.hh + 0.01;
      Object.assign(out, { vx: 0, vy: 0, g: 1, slam: false, ground: false, wall: 0, mover: -1, horn: -1, fly: 0, dead: 0 });
    }
    // The Hush keeps its distance.
    if (s.chase) out.chase = { ...s.chase, x: s.chase.x + out.x - s.x };
    return out;
  };

  world.tick = old.tick;
  world.help = old.help;
  world.s = carry(old.s);
  world.checkpoint = carry(old.checkpoint);
  world.checkpointIndex = old.checkpointIndex < 0 ? -1 : twin(from.bells[old.checkpointIndex], level.bells);
  const s = world.s, safe = old.safeAt && to(old.safeAt.x);
  world.safeAt = s.ground ? { x: s.x, y: s.y } : safe ? { x: safe, y: old.safeAt.y } : null;
  // Whatever is behind him already has nothing left to ask.
  for (const d of level.duets) if (old.solved & (1 << d.slot) || (d.below ? s.y < d.below : s.x > d.x1)) world.solved |= 1 << d.slot;
  if (level.data.rope) world.latched = old.latched;
  world.shield = 2.6;
  world.released = old.released;
  world.footing = { x: s.x, y: s.y - (s.big ? BIG : SMALL).hh };
  // Whoever wears a talisman wears it still, if there is one like it here; if not, he is free.
  world.id = old.id;
  world.broken = world.solved;
  world.claims = old.claims.filter((c) => level.talismans[c.eye]);
  const mine = level.talismans[old.wear];
  if (mine && !(world.solved & (1 << mine.slot))) { world.wear = old.wear; world.wornAt = old.wornAt; }
  world._phase = world.swapPhase();
  world._placeMovers(); world._placeMovers();
  if (world.on.length) world._ensemble();
  // A duet for three is not laid out like a duet for two. If there is something
  // where he was, he starts it again.
  const b = s.big ? BIG : SMALL, piece = pieceAt(level, s.x);
  // A room drawn again keeps its floor and may have anything above it: up, until there is room.
  if ((level.redrawn || from.redrawn) && s.dead <= 0) for (let k = 0; k < 40 && !world.free(s.x, s.y, b.hw, b.hh - 0.02); k++) { s.y += 0.5; s.ground = false; }
  if (piece.key[0] === 'd' && s.dead <= 0 && !world.free(s.x, s.y, b.hw, b.hh - 0.02)) {
    const d = level.duets.find((k) => `d${k.slot}` === piece.key);
    Object.assign(s, { x: d.x0 + 2.5, y: d.y + b.hh + 0.01, vx: 0, vy: 0, g: 1, slam: false, ground: false, wall: 0, mover: -1 });
    world.safeAt = { x: s.x, y: s.y };
  }
  if (world.wear >= 0) {
    Object.assign(s, { x: mine.x, y: mine.y - 0.5 + b.hh + 0.001, vx: 0, vy: 0, g: 1, slam: false, ground: true, wall: 0, mover: -1 });
    world.footing = { x: s.x, y: mine.y - 0.5 };
    world.safeAt = { x: s.x, y: s.y };
  }
  world.events.length = 0;
  return { world, dx: s.x - old.s.x };
}
