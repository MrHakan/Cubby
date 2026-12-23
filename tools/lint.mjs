/** Catch the drawing mistakes the solver is happy to play around. */
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { T } from '../docs/src/sim/level.js';

let bad = 0;
const say = (id, msg) => { bad++; console.log(`  ${id}  ${msg}`); };
for (const [i, L] of LEVELS.entries()) {
  const l = getLevel(i), { w, h, tiles } = l;
  const at = (x, y) => (y < 0 ? tiles[x] : x < 0 || x >= w || y >= h ? T.SOLID : tiles[y * w + x]);
  const firm = (t) => [T.SOLID, T.SLICK, T.SLAB_HI, T.SLAB_LO, T.CRACK].includes(t);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = at(x, y);
    const base = { [T.THORN_U]: [0, -1], [T.PISTON]: [0, -1], [T.SPRING]: [0, -1], [T.PLATE_A]: [0, -1], [T.PLATE_B]: [0, -1], [T.THORN_D]: [0, 1], [T.THORN_L]: [1, 0], [T.THORN_R]: [-1, 0] }[t];
    if (base && !firm(at(x + base[0], y + base[1])) && !(t === T.SPRING && at(x, y - 1) === T.PLANK)) say(L.id, `tile ${t} at ${x},${y} is attached to nothing`);
  }
  const stand = (p, what) => { const t = at(Math.floor(p.x), Math.floor(p.y) - 1); if (!firm(t) && t !== T.PLANK) say(L.id, `${what} at ${p.x},${p.y} has no floor`); };
  stand(l.spawn, 'start');
  // The way out: floor at the right-hand edge, solid underneath, clear above.
  const X = w - 1, E = l.exit.y;
  if (!firm(at(X, E - 1))) say(L.id, 'nothing to stand on at the way out');
  if (firm(at(X, E)) || firm(at(X, E + 1)) || firm(at(X, E + 2))) say(L.id, 'the way out is walled up');
  // The way in: a level road, with nothing on it, onto the floor Cubby starts on.
  for (let x = 0; x < l.entry.len; x++) if (!firm(at(x, l.entry.y - 1)) || at(x, l.entry.y)) say(L.id, `the road in is broken at ${x}`);
  if (Math.floor(l.spawn.y) !== l.entry.y) say(L.id, `starts at height ${Math.floor(l.spawn.y)} but the road comes in at ${l.entry.y}`);
  for (let x = l.entry.len; x < l.spawn.x; x++) if (firm(at(x, l.entry.y)) || firm(at(x, l.entry.y + 1))) say(L.id, 'the road in is blocked');
  l.bells.forEach((b) => stand(b, 'bell'));
  l.walkers.forEach((b) => stand(b, 'hushling'));
  if (l.graces.length !== 1) say(L.id, `${l.graces.length} grace notes`);
  if (l.boss) stand({ x: l.boss.x, y: l.boss.y + 0.5 }, 'boss');
  if (l.notes.length < 3 || l.notes.length > 5) say(L.id, `${l.notes.length} notes`);
}
console.log(bad ? `${bad} problems` : `${LEVELS.length} levels clean`);
process.exit(bad ? 1 : 0);
