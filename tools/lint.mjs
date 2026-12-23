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
  stand({ x: l.gate.x, y: l.gate.y - 0.5 }, 'gate');
  l.bells.forEach((b) => stand(b, 'bell'));
  l.walkers.forEach((b) => stand(b, 'hushling'));
  if (l.graces.length !== 1) say(L.id, `${l.graces.length} grace notes`);
  if (l.notes.length < 3 || l.notes.length > 5) say(L.id, `${l.notes.length} notes`);
  const tall = (x, y) => firm(at(x, y));
  if (tall(Math.floor(l.gate.x), Math.floor(l.gate.y)) || tall(Math.floor(l.gate.x) - 1, Math.floor(l.gate.y))) say(L.id, 'gate is walled in');
}
console.log(bad ? `${bad} problems` : `${LEVELS.length} levels clean`);
process.exit(bad ? 1 : 0);
