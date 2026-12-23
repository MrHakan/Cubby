import { getLevel } from '../levels/index.js';
import { buildDiorama } from './diorama.js';
import { STRIDE } from './batch.js';

onmessage = ({ data: { id, index } }) => {
  const s = buildDiorama(getLevel(index));
  const move = [];
  const pack = (b) => { const data = b.data.slice(0, b.n * STRIDE); move.push(data.buffer); return { data, n: b.n }; };
  const side = (p) => ({ near: pack(p.near), far: pack(p.far) });
  const scenery = { near: pack(s.near), far: pack(s.far), thorns: pack(s.thorns), left: side(s.left), right: side(s.right), occ: s.occ, lamps: s.lamps };
  move.push(s.occ.buffer);
  postMessage({ id, scenery }, move);
};
