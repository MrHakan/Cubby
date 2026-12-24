/**
 * Builds the parts of a level that never move: laid blocks, turf, thorns,
 * everything growing on the ground, and the world behind it all.
 *
 * The play plane is z = 0. The ground's front face sits at z = 0.5 and it runs
 * back to about -2.2, which leaves a shelf behind Cubby for plants and lamps:
 * scenery never stands where it could be mistaken for something to touch.
 */
import { T } from '../sim/level.js';
import { Batch } from './batch.js';
import { rgb, mixc, scalec, rng, smooth, lerp } from './math.js';
import { KEY, THEMES, rainbow } from './themes.js';

const BACK = -2.2;
const pick = (r, list) => list[Math.floor(r() * list.length)];

const piece = (near, far) => ({ near: new Batch(near), far: new Batch(far) });

export function buildDiorama(level) {
  const theme = THEMES[level.world];
  const { w, h, tiles } = level;
  const thorns = new Batch(600);
  // Three pieces: the level itself, and what lies past either end of it. The
  // ends are only shown when there is no neighbouring level to show instead.
  const parts = { main: piece(6000, 3000), left: piece(700, 700), right: piece(700, 700) };
  const partOf = (x) => (x < 0 ? parts.left : x >= w ? parts.right : parts.main);
  let part = parts.main;
  const near = { box: (...a) => part.near.box(...a) };
  const r = rng(level.world * 97 + level.w * 13 + level.h + (level.data.index || 0) * 31 + 5);
  const lamps = [];

  // Along the road in, the ground turns from the last world's into this one's,
  // a brick at a time.
  const road = level.entry.len, before = level.data.before;
  const cloth = (id) => { const t = THEMES[id]; return { world: id, theme: t, top: t.top.map(rgb), body: t.body.map(rgb), deep: rgb(t.deep) }; };
  const here = cloth(level.world), there = before && before.world !== level.world ? cloth(before.world) : here;
  const at0 = (x) => (there !== here && x < road && r() > smooth((x - 2) / (road - 6)) ? there : here);
  const { top, deep } = here;

  // ---------------------------------------------------- what is ground where
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : tiles[y * w + x]);
  const colTop = (x) => { let y = 0; while (y < h && at(x, y) === T.SOLID) y++; return y; };
  const leftTop = colTop(0), rightTop = level.exit.y;
  const cliff = (d, base, salt) => (base ? base + 2 + Math.floor(d * 0.75 + Math.abs(Math.sin(d * 1.9 + salt)) * 2.4) : 0);
  // After the last level there is no next one, only somewhere to stop and look.
  const flat = level.data.last ? 18 : 0;
  const PAD = 15, SINK = level.data.sink ?? 7;
  // A road that starts high above its own level needs ground to match.
  const drop = before ? Math.max(0, before.exit - level.entry.y) : 0;
  const sink = (x) => (x >= 0 && x < road ? SINK + drop : SINK);
  /** Level ground, continued past every edge so the frame is always full. */
  const ground = (x, y) => {
    if (x < 0) return y < Math.min(cliff(-x, leftTop, 1), h + 3);
    if (x >= w + flat) return y < Math.min(cliff(x - w - flat + 1, rightTop, 4), h + 3);
    if (x >= w) return y < rightTop;
    if (y < 0) return at(x, 0) === T.SOLID;
    return at(x, y) === T.SOLID;
  };
  const blocks = (x, y) => { const t = at(x, y); return ground(x, y) || t === T.SLICK || t === T.SLAB_LO || t === T.DOOR_A || t === T.DOOR_B; };

  const X0 = -PAD, X1 = w + PAD + flat, Y0 = -SINK - drop, Y1 = h + 3;
  const W = X1 - X0, H = Y1 - Y0;
  const used = new Uint8Array(W * H);
  const id = (x, y) => (y - Y0) * W + (x - X0);
  const hue = (x, y) => level.data.paint?.(x, y) || null;
  const free = (x, y) => x >= X0 && x < X1 && y >= -sink(x) && y < Y1 && ground(x, y) && !used[id(x, y)];
  const joined = (x) => partOf(x) === partOf(x + 1);
  const airNear = (x, y, d) => {
    for (let j = -d; j <= d; j++) for (let i = -d; i <= d; i++) if (!ground(x + i, y + j)) return true;
    return false;
  };

  const tint = (x, y, depth, m = here) => {
    let c;
    const { theme, body, deep } = m;
    const own = level.data.paint?.(x, y);
    if (own) return scalec(rgb(own), 0.95 + r() * 0.09);
    if (theme.rainbow) c = mixc(rainbow((x + y * 0.6) / 58), KEY.white, 0.12 + r() * 0.12);
    else if (m.world === 2) c = body[((y + Math.floor(Math.sin(x * 0.16) * 1.4)) % body.length + body.length) % body.length];   // strata
    else c = pick(r, body);
    c = scalec(c, 0.94 + r() * 0.1);
    return mixc(c, deep, Math.min(0.72, depth * 0.17));
  };

  // ------------------------------------------------------------ the masonry
  for (let y = Y1 - 1; y >= Y0; y--) {
    for (let x = X0; x < X1; x++) {
      if (!free(x, y)) continue;
      part = partOf(x);
      const m = at0(x);
      if (hue(x, y)) {
        // Letters are laid one cube at a time.
        used[id(x, y)] = 1;
        near.box(x + 0.5, y + 0.5, (0.5 + BACK) / 2, 0.494, 0.494, (0.5 - BACK) / 2, tint(x, y, 0), { group: 1, bevel: 0.09, bias: r() * 1.6, gloss: 0.25 });
        continue;
      }
      const skin = !ground(x, y + 1);
      let bw = 1, bh = 1;
      const buried = !airNear(x, y, 1);
      const want = r();
      if (skin) { if (want < 0.55 && joined(x) && free(x + 1, y) && !ground(x + 1, y + 1)) bw = 2; }
      else if (buried) {
        if (want < 0.6 && joined(x) && free(x + 1, y) && free(x, y - 1) && free(x + 1, y - 1)) { bw = 2; bh = 2; }
        else if (want < 0.85 && joined(x) && free(x + 1, y)) bw = 2;
      } else if (want < 0.3 && joined(x) && free(x + 1, y)) bw = 2;
      else if (want < 0.45 && free(x, y - 1)) bh = 2;
      for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) used[id(x + i, y - j)] = 1;
      let depth = 0;
      while (depth < 6 && ground(x, y + depth + 1)) depth++;
      const front = 0.5 - (buried ? r() * 0.09 : r() * 0.035);
      const c = tint(x, y, depth, m);
      near.box(x + bw / 2, y + 1 - bh / 2, (front + BACK) / 2, bw / 2 - 0.006, bh / 2 - 0.006, (front - BACK) / 2,
        c, { group: 1, bevel: 0.055, bias: r() * 1.6 });
      // Windows, in the world where the ground is made of houses.
      if (m.world === 1 && buried && bh === 2 && bw === 2 && r() < 0.5) {
        const wx = x + 1, wy = y;
        near.box(wx, wy, 0.5, 0.42, 0.55, 0.05, rgb('#b98a62'), { group: 1, bevel: 0.03 });
        near.box(wx, wy, 0.53, 0.33, 0.45, 0.05, rgb('#69b7d8'), { group: 1, bevel: 0.02, gloss: 1 });
        near.box(wx, wy - 0.62, 0.62, 0.5, 0.07, 0.14, rgb('#8a5a3c'), { group: 1 });
        for (let k = -1; k <= 1; k++) near.box(wx + k * 0.3, wy - 0.45, 0.66, 0.1, 0.12, 0.08, rgb(pick(r, ['#ff6f91', '#ffd166', '#ffffff'])), { group: 2, bevel: 0.05 });
      }
      if (m.world === 3 && buried && bw === 2 && bh === 2 && r() < 0.3) {
        near.box(x + 1, y, 0.47, 0.5, 0.5, 0.06, rgb('#353878'), { group: 1, bevel: 0.03 });
        near.box(x + 1, y, 0.52, 0.32, 0.1, 0.04, rgb('#ffb547'), { group: 2, glow: 1.1, bevel: 0.03 });
      }
    }
  }

  // ------------------------------------------------------------------- turf
  for (let y = Y0; y < Y1; y++) {
    for (let x = X0; x < X1; x++) {
      if (y < -sink(x) || !ground(x, y) || ground(x, y + 1) || blocks(x, y + 1) || level.data.paint?.(x, y)) continue;
      part = partOf(x);
      const m = at0(x);
      let n = 1;
      const max = 1 + Math.floor(r() * 3);
      while (n < max && joined(x + n - 1) && ground(x + n, y) && !blocks(x + n, y + 1)) n++;
      const c = scalec(pick(r, m.top), 0.95 + r() * 0.1);
      const l = !ground(x - 1, y) && !blocks(x - 1, y) ? 0.05 : 0, rr = !ground(x + n, y) && !blocks(x + n, y) ? 0.05 : 0;
      const th = m.world === 1 ? 0.13 : 0.16;
      near.box(x + n / 2 + (rr - l) / 2, y + 1 - th, (0.58 + BACK) / 2, n / 2 + (l + rr) / 2, th, (0.58 - BACK) / 2, c, { group: 1, bevel: 0.06, bias: r() });
      // The turf hangs over the edge in uneven tongues.
      for (let i = 0; i < n; i++) {
        if (m.world === 1) {
          near.box(x + i + 0.5, y + 0.74, 0.55, 0.44, 0.08, 0.1, scalec(c, 0.86), { group: 1, bevel: 0.05 });
        } else if (r() < 0.6) {
          const lw = 0.12 + r() * 0.2, lh = 0.08 + r() * 0.2;
          near.box(x + i + 0.2 + r() * 0.6, y + 0.74 - lh * 0.5, 0.53, lw, lh, 0.05, scalec(c, 0.93), { group: 1, bevel: 0.04 });
        }
      }
      grow(x, y + 1, n, m);
      x += n - 1;
    }
  }
  part = parts.main;

  /** Room above a cell, in cells. */
  function headroom(x, y) { let k = 0; while (k < 8 && !blocks(x, y + k)) k++; return k; }

  function grow(x, y, n, { world, top }) {
    const room = headroom(x, y);
    const g = { group: 2, bias: r() * 3 };
    for (let i = 0; i < n; i++) {
      const cx = x + i + 0.2 + r() * 0.6, z = -0.85 - r() * 1.0;
      const p = r();
      if (world === 0) {
        if (p < 0.4) tuft(cx, y, z, pick(r, top));
        else if (p < 0.56) flower(cx, y, z, pick(r, ['#ffffff', '#ffd23f', '#ff8fab', '#ff8fab']));
        else if (p < 0.61 && room > 5) tree(cx, y, -1.5, r() < 0.55 ? ['#ff9db5', '#ffb7c6', '#ff87a6'] : ['#3fbf8a', '#55cf9c', '#2fae7b']);
        else if (p < 0.65 && room > 1) bush(cx, y, -1.4, ['#3fbf8a', '#5ad3a2']);
        else if (p < 0.68) stone(cx, y, z, '#e6d9c8');
      } else if (world === 1) {
        if (p < 0.07 && room > 2) chimney(cx, y, -1.5);
        else if (p < 0.13) pots(cx, y, -1.2);
        else if (p < 0.16 && room > 4) { // washing line pole
          near.box(cx, y + 1.3, -1.6, 0.05, 1.3, 0.05, rgb('#7a5a44'), g);
          for (let k = 0; k < 3; k++) near.box(cx + 0.45 + k * 0.62, y + 2.1, -1.6, 0.24, 0.34, 0.03, rgb(pick(r, ['#ffffff', '#ffd166', '#5bc0be', '#ff8fa3'])), { group: 2, sway: 1.4 });
          near.box(cx + 1, y + 2.48, -1.6, 1.05, 0.02, 0.02, rgb('#efe6da'), g);
        } else if (p < 0.2) aerial(cx, y, -1.7);
      } else if (world === 2) {
        if (p < 0.38) reed(cx, y, z);
        else if (p < 0.45 && room > 3) cactus(cx, y, -1.5);
        else if (p < 0.52) stone(cx, y, z, '#c96a41');
        else if (p < 0.55 && room > 4) flag(cx, y, -1.7);
      } else if (world === 3) {
        if (p < 0.24) mushroom(cx, y, z);
        else if (p < 0.38) tuft(cx, y, z, rgb('#3ad0b8'));
        else if (p < 0.425 && room > 3) lantern(cx, y, -1.35);
        else if (p < 0.46) crate(cx, y, -1.4);
      } else if (world === 5) {
        if (p < 0.1 && room > 2) musicStand(cx, y, -1.4);
        else if (p < 0.2) flower(cx, y, z, pick(r, ['#ff4f6d', '#ffffff', '#ffd23f']));
        else if (p < 0.245 && room > 3) footlight(cx, y, -1.3);
        else if (p < 0.275 && room > 2) metronome(cx, y, -1.5);
      } else {
        if (p < 0.24) crystal(cx, y, z, x);
        else if (p < 0.4) flower(cx, y, z, '#ffffff');
        else if (p < 0.44 && room > 4) tree(cx, y, -1.5, ['#ffffff', '#f3edff', '#e6dcff']);
      }
    }
  }

  // ---------------------------------------------------------------- flora &c
  function tuft(x, y, z, c) {
    const n = 2 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) near.box(x + (i - n / 2) * 0.12, y + 0.1 + r() * 0.08, z, 0.035, 0.13 + r() * 0.1, 0.035, scalec(c, 0.85 + r() * 0.3), { group: 2, sway: 1, rot: (r() - 0.5) * 0.5 });
  }
  function flower(x, y, z, col) {
    const s = 0.2 + r() * 0.18;
    near.box(x, y + s, z, 0.025, s, 0.025, rgb('#4f9a4a'), { group: 2, sway: 1 });
    near.box(x, y + s * 2 + 0.05, z, 0.11, 0.09, 0.11, rgb(col), { group: 2, sway: 2, bevel: 0.04 });
    near.box(x, y + s * 2 + 0.06, z + 0.09, 0.045, 0.045, 0.05, rgb('#ffb703'), { group: 2, sway: 2 });
  }
  function bush(x, y, z, cols) {
    for (let i = 0; i < 4; i++) near.box(x + (r() - 0.5) * 0.9, y + 0.25 + r() * 0.3, z + (r() - 0.5) * 0.5, 0.26 + r() * 0.16, 0.24 + r() * 0.14, 0.26, rgb(pick(r, cols)), { group: 2, sway: 0.4, bevel: 0.09 });
  }
  function stone(x, y, z, col) {
    const s = 0.12 + r() * 0.18;
    near.box(x, y + s * 0.7, z, s * 1.2, s * 0.75, s, scalec(rgb(col), 0.85 + r() * 0.2), { group: 1, yaw: r() * 3, bevel: 0.06 });
  }
  function tree(x, y, z, cols) {
    const t = 0.9 + r() * 0.9, k = 0.75 + r() * 0.35;
    near.box(x, y + t / 2, z, 0.12, t / 2, 0.12, rgb('#8d5a3c'), { group: 2 });
    near.box(x, y + t + 0.45 * k, z, 0.8 * k, 0.5 * k, 0.62 * k, rgb(cols[0]), { group: 2, sway: 0.5, bevel: 0.12 });
    near.box(x + 0.18, y + t + 1.15 * k, z, 0.56 * k, 0.42 * k, 0.5 * k, rgb(cols[1]), { group: 2, sway: 0.9, bevel: 0.12 });
    near.box(x - 0.62 * k, y + t + 0.12, z + 0.2, 0.36 * k, 0.3 * k, 0.36 * k, rgb(cols[2]), { group: 2, sway: 0.5, bevel: 0.1 });
    near.box(x + 0.7 * k, y + t + 0.5 * k, z + 0.24, 0.32 * k, 0.32 * k, 0.32 * k, rgb(cols[2]), { group: 2, sway: 0.7, bevel: 0.1 });
  }
  function chimney(x, y, z) {
    near.box(x, y + 0.55, z, 0.34, 0.55, 0.34, rgb('#d9cbb8'), { group: 1 });
    near.box(x, y + 1.15, z, 0.42, 0.1, 0.42, rgb('#a65a45'), { group: 1 });
    near.box(x, y + 1.35, z, 0.16, 0.14, 0.16, rgb('#a65a45'), { group: 1 });
  }
  function pots(x, y, z) {
    near.box(x, y + 0.16, z, 0.2, 0.16, 0.18, rgb('#c4633f'), { group: 2 });
    bush(x, y + 0.2, z, ['#4fae62', '#77c66e']);
  }
  function aerial(x, y, z) {
    near.box(x, y + 0.8, z, 0.03, 0.8, 0.03, rgb('#59606e'), { group: 2 });
    for (let k = 0; k < 3; k++) near.box(x, y + 1.15 + k * 0.2, z, 0.38 - k * 0.09, 0.02, 0.02, rgb('#59606e'), { group: 2 });
  }
  function reed(x, y, z) {
    const n = 2 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const s = 0.25 + r() * 0.35, px = x + (i - n / 2) * 0.13;
      near.box(px, y + s, z, 0.025, s, 0.025, rgb('#e2a93f'), { group: 2, sway: 2, rot: -0.12 });
      near.box(px + 0.04, y + s * 2, z, 0.045, 0.13, 0.045, rgb('#fff0c4'), { group: 2, sway: 3, rot: -0.2 });
    }
  }
  function cactus(x, y, z) {
    const s = 0.7 + r() * 0.5, c = rgb('#5a9a78');
    near.box(x, y + s, z, 0.2, s, 0.2, c, { group: 2, bevel: 0.09 });
    near.box(x + 0.36, y + s * 1.1, z, 0.2, 0.11, 0.12, c, { group: 2 });
    near.box(x + 0.48, y + s * 1.1 + 0.25, z, 0.11, 0.3, 0.12, c, { group: 2 });
    near.box(x, y + s * 2 + 0.06, z, 0.11, 0.08, 0.11, rgb('#ff6f91'), { group: 2 });
  }
  function flag(x, y, z) {
    near.box(x, y + 1.6, z, 0.05, 1.6, 0.05, rgb('#6d4334'), { group: 2 });
    const c = rgb(pick(r, ['#ff5d73', '#4aa8d8', '#fff0c4']));
    for (let k = 0; k < 4; k++) near.box(x + 0.28 + k * 0.4, y + 2.85 - k * 0.03, z, 0.2, 0.3 - k * 0.05, 0.03, c, { group: 2, sway: 1 + k * 1.1 });
  }
  function mushroom(x, y, z) {
    const s = 0.14 + r() * 0.2, c = pick(r, ['#ff7ad9', '#6ff0ff', '#ffb547']);
    near.box(x, y + s, z, 0.06, s, 0.06, rgb('#cfd0ff'), { group: 2 });
    near.box(x, y + s * 2 + 0.05, z, 0.12 + s * 0.6, 0.08, 0.12 + s * 0.6, rgb(c), { group: 2, glow: 0.9, bevel: 0.06 });
  }
  function lantern(x, y, z) {
    near.box(x, y + 1.1, z, 0.05, 1.1, 0.05, rgb('#232552'), { group: 2 });
    near.box(x + 0.22, y + 2.2, z, 0.27, 0.05, 0.05, rgb('#232552'), { group: 2 });
    near.box(x + 0.42, y + 1.86, z, 0.17, 0.2, 0.17, rgb('#ffb547'), { group: 2, glow: 2.4, sway: 0.6 });
    near.box(x + 0.42, y + 2.1, z, 0.2, 0.05, 0.2, rgb('#232552'), { group: 2, sway: 0.6 });
    if (part === parts.main) lamps.push({ x: x + 0.42, y: y + 1.86, z: z + 0.5, col: [1.5, 0.85, 0.3], radius: 5.5, group: 2 });
  }
  function musicStand(x, y, z) {
    const g = rgb('#2c2433');
    near.box(x, y + 0.55, z, 0.035, 0.55, 0.035, g, { group: 2 });
    near.box(x, y + 0.04, z, 0.22, 0.03, 0.16, g, { group: 2 });
    near.box(x, y + 1.2, z + 0.02, 0.36, 0.24, 0.03, g, { group: 2, pitch: -0.3 });
    near.box(x, y + 1.22, z + 0.07, 0.31, 0.2, 0.012, rgb('#fff8ea'), { group: 2, pitch: -0.3 });
    for (let k = 0; k < 3; k++) near.box(x, y + 1.12 + k * 0.1, z + 0.1 - k * 0.03, 0.25, 0.01, 0.01, g, { group: 2 });
  }
  function footlight(x, y, z) {
    near.box(x, y + 0.14, z, 0.2, 0.14, 0.18, rgb('#3a2f45'), { group: 2, pitch: -0.5 });
    near.box(x, y + 0.26, z + 0.1, 0.15, 0.05, 0.12, rgb('#ffe0a0'), { group: 2, glow: 2.2, pitch: -0.5 });
    if (part === parts.main) lamps.push({ x, y: y + 0.6, z: z + 0.6, col: [1.3, 0.8, 0.35], radius: 5, group: 2 });
  }
  function metronome(x, y, z) {
    for (let k = 0; k < 4; k++) near.box(x, y + 0.16 + k * 0.28, z, 0.34 - k * 0.07, 0.15, 0.28 - k * 0.05, rgb('#8c5230'), { group: 2 });
    near.box(x + 0.06, y + 0.7, z + 0.3, 0.02, 0.42, 0.02, rgb('#f0b429'), { group: 2, rot: -0.2, sway: 2.5 });
  }
  function crate(x, y, z) {
    near.box(x, y + 0.36, z, 0.36, 0.36, 0.36, rgb('#7a5aa8'), { group: 2, yaw: 0.2 });
    near.box(x, y + 0.36, z + 0.04, 0.38, 0.07, 0.36, rgb('#9a78c8'), { group: 2, yaw: 0.2 });
  }
  function crystal(x, y, z, k) {
    const c = rainbow(k / 58 + 0.4);
    for (let i = 0; i < 3; i++) {
      const s = 0.18 + r() * 0.34;
      near.box(x + (i - 1) * 0.16, y + s * 0.8, z, 0.08, s, 0.08, mixc(c, KEY.white, 0.25), { group: 2, rot: (i - 1) * -0.32 + (r() - 0.5) * 0.2, glow: 0.35, gloss: 0.8 });
    }
  }

  // ------------------------------------------- the tiles that are not ground
  const slick = theme.slick.map(rgb), plank = rgb(theme.plank);
  const isSlick = (x, y) => at(x, y) === T.SLICK;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = at(x, y);
      if (!t || t === T.SOLID) continue;
      const cx = x + 0.5, cy = y + 0.5;
      if (t === T.SLICK) {
        near.box(cx, cy, (0.5 + BACK) / 2, 0.496, 0.496, (0.5 - BACK) / 2, slick[(x + y) & 1], { group: 1, gloss: 1, bevel: 0.07, bias: r() });
        if (!isSlick(x, y + 1) && !ground(x, y + 1)) near.box(cx, y + 1, (0.56 + BACK) / 2, 0.52, 0.05, (0.56 - BACK) / 2, scalec(slick[1], 0.75), { group: 1, gloss: 1 });
      } else if (t === T.SLAB_HI || t === T.SLAB_LO) {
        const hi = t === T.SLAB_HI;
        const y0 = hi ? y + 0.75 : y + 0.25;
        const c = tint(x, y, hi ? 2 : 0);
        near.box(cx, y0, (0.5 + BACK) / 2, 0.494, 0.246, (0.5 - BACK) / 2, c, { group: 1, bevel: 0.05 });
        // A pale lip marks the edge of a gap only small things fit through.
        if (hi && (!blocks(x - 1, y) || !blocks(x + 1, y))) near.box(cx, y + 0.53, 0.52, 0.5, 0.035, 0.04, mixc(c, KEY.white, 0.55), { group: 0 });
        if (hi) near.box(cx, y + 0.25, BACK - 0.05, 0.5, 0.26, 0.1, scalec(deep, 0.5), { group: 1 });
        if (!hi && !blocks(x, y + 1)) near.box(cx, y + 0.44, (0.56 + BACK) / 2, 0.5, 0.065, (0.56 - BACK) / 2, pick(r, top), { group: 1 });
      } else if (t === T.PLANK) {
        const c = scalec(plank, 0.9 + r() * 0.25);
        near.box(cx, y + 0.9, -0.35, 0.485, 0.1, 0.86, c, { group: 1, bevel: 0.04 });
        near.box(cx, y + 0.72, 0.36, 0.5, 0.055, 0.06, scalec(plank, 0.7), { group: 1 });
        if (at(x - 1, y) !== T.PLANK || at(x + 1, y) !== T.PLANK) near.box(cx, y + 0.55, -0.95, 0.07, 0.35, 0.07, scalec(plank, 0.65), { group: 1 });
      } else if (t === T.WIND_U && blocks(x, y - 1)) {
        near.box(cx, y + 0.05, -0.3, 0.46, 0.07, 0.72, rgb('#4a4f63'), { bevel: 0.03 });
        for (let k = -1; k <= 1; k++) near.box(cx + k * 0.28, y + 0.12, -0.3, 0.05, 0.04, 0.66, KEY.white, { bevel: 0.02 });
      } else if (t >= T.THORN_U && t <= T.THORN_R) {
        const up = t === T.THORN_U, dn = t === T.THORN_D, lf = t === T.THORN_L;
        const rot = up ? 0 : dn ? Math.PI : lf ? Math.PI / 2 : -Math.PI / 2;
        for (let k = 0; k < 5; k++) {
          const a = k < 3 ? -0.32 + k * 0.32 : -0.17 + (k - 3) * 0.34;
          const z = k < 3 ? 0.08 + (r() - 0.5) * 0.2 : -0.62;
          const len = (k < 3 ? 0.28 : 0.36) + r() * 0.09, wd = 0.13 + r() * 0.03;
          const lean = (r() - 0.5) * 0.3;
          const px = up || dn ? cx + a : lf ? x + 1 - len : x + len;
          const py = up ? y + len : dn ? y + 1 - len : cy + a;
          thorns.box(px, py, z, wd, len, wd, KEY.ink, { ink: 1, rot: rot + lean, bevel: 0 });
        }
        if (up) near.box(cx, y + 0.03, -0.3, 0.5, 0.05, 0.75, KEY.ink, { ink: 1 });
        else if (dn) near.box(cx, y + 0.97, -0.3, 0.5, 0.05, 0.75, KEY.ink, { ink: 1 });
        else near.box(lf ? x + 0.97 : x + 0.03, cy, -0.3, 0.05, 0.5, 0.75, KEY.ink, { ink: 1 });
      }
    }
  }

  // Rails show where a moving platform is going before it goes.
  for (const m of level.movers) {
    if (m.hazard || m.creature) continue;
    const c = theme.night ? rgb('#8d8fd0') : rgb('#5b5f73');
    const len = Math.hypot(m.dx, m.dy);
    if (!len) continue;
    near.box(m.x + m.dx / 2, m.y + m.dy / 2, -1.55, m.dx ? Math.abs(m.dx) / 2 + 0.1 : 0.05, m.dy ? Math.abs(m.dy) / 2 + 0.1 : 0.05, 0.05, c, { group: 0 });
    for (const k of [0, 1]) near.box(m.x + m.dx * k, m.y + m.dy * k, -1.52, 0.14, 0.14, 0.1, c, { group: 0 });
  }

  // Backing for enclosed places, so a tunnel reads as a tunnel. A cell counts
  // as indoors when it can barely see out: rays upward and sideways mostly hit.
  const shut = (x, y) => ground(x, y) || isSlick(x, y) || at(x, y) === T.SLAB_HI || at(x, y) === T.CRACK;
  const RAYS = 11, inside = [];
  for (let y = 0; y < h && !level.data.airy; y++) {
    for (let x = 0; x < w; x++) {
      if (blocks(x, y)) continue;
      let hits = 0;
      for (let k = 0; k < RAYS; k++) {
        const a = Math.PI * (k / (RAYS - 1)), dx = Math.cos(a), dy = Math.sin(a) * 0.999;
        for (let d = 1; d < 13; d++) if (shut(Math.floor(x + 0.5 + dx * d), Math.floor(y + 0.5 + dy * d))) { hits++; break; }
      }
      if (hits < RAYS - 1) continue;
      inside.push([x, y]);
    }
  }
  // Lone cells between ledges can pass the test; rooms come in larger pieces.
  const key = new Map(inside.map(([x, y], i) => [y * w + x, i]));
  const visited = new Set();
  for (const [sx, sy] of inside) {
    if (visited.has(sy * w + sx)) continue;
    const room = [], stack = [[sx, sy]];
    visited.add(sy * w + sx);
    while (stack.length) {
      const [x, y] = stack.pop();
      room.push([x, y]);
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const k = ny * w + nx;
        if (nx >= 0 && nx < w && key.has(k) && !visited.has(k)) { visited.add(k); stack.push([nx, ny]); }
      }
    }
    if (room.length < 18) continue;
    for (const [x, y] of room) {
      near.box(x + 0.5, y + 0.5, BACK - 0.35, 0.495, 0.495, 0.2 + r() * 0.12, mixc(tint(x, y, 5), deep, 0.35), { group: 1, bevel: 0.05 });
    }
  }

  distance(level, (x) => partOf(x).far, r);

  // --------------------------------------------------------- occlusion grid
  const occ = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) occ[y * w + x] = blocks(x, y) ? 255 : 0;

  const done = (p) => ({ near: p.near.sortByX(), far: p.far.sortByX() });
  return { ...done(parts.main), thorns: thorns.sortByX(), left: done(parts.left), right: done(parts.right), occ, lamps };
}

// ================================================================ the distance

/**
 * Everything beyond the shelf. `F(x)` is the batch for an object standing at x,
 * so each one belongs whole to the level it stands behind.
 */
function distance(level, F, r) {
  const { w, h } = level;
  // The horizon keeps to the height of the ground, from where the road comes in
  // to where the next one leaves, so it lines up with the neighbours'.
  const lo = level.entry.y - 2.5, hi = level.exit.y - 2.5, road = level.entry.len;
  const baseAt = (x) => Math.round(lerp(lo, hi, smooth((x - road) / Math.max(1, w - road))) * 2) / 2;
  const base = Math.min(lo, hi), DEEP = Math.abs(hi - lo) * 0.7;
  const g = (o = {}) => ({ group: 3, bias: r() * 6, ...o });
  const span = (z) => 26 + -z * 0.55;       // how far past the level a layer must reach

  const wave = (x, s) => Math.sin(x * 0.11 + s) * 0.5 + Math.sin(x * 0.047 + s * 2.3) * 0.8 + Math.sin(x * 0.23 + s * 5.1) * 0.2;
  const hills = (z, height, amp, cols, step, onTop) => {
    const s = r() * 10;
    for (let x = -span(z); x < w + span(z); x += step) {
      const bw = step * (0.5 + r() * 0.08);
      const y = baseAt(x) + height + Math.round(wave(x, s) * amp * 2) / 2;
      const c = scalec(rgb(pick(r, cols)), 0.94 + r() * 0.12);
      F(x).box(x, y - 13 - DEEP, z + (r() - 0.5), bw, 13 + DEEP, step * 0.7, c, g({ bevel: 0.12 }));
      if (onTop) onTop(x, y, z);
    }
  };
  const cloud = (x, y, z, k, col) => {
    const c = rgb(col);
    for (let i = 0; i < 4; i++) F(x).box(x + (i - 1.5) * k * 1.2, y + (i % 2) * k * 0.5, z, k * (0.8 + r() * 0.5), k * (0.42 + r() * 0.3), k * 0.6, c, { group: 3, bevel: k * 0.25, bias: r() * 8 });
  };
  const sky = (n, y0, y1, z, k, col) => { for (let i = 0; i < n; i++) { const x = -30 + r() * (w + 60); cloud(x, Math.max(y0 + r() * (y1 - y0), baseAt(x) + 9), z - r() * 12, k * (0.7 + r() * 0.8), pick(r, col)); } };

  if (level.world === 0) {
    const tree = (x, y, z) => {
      if (r() > 0.34) return;
      const k = 0.8 + r() * 0.9, c = rgb(pick(r, ['#ff9db5', '#3fbf8a', '#5ad3a2', '#ffc3cf']));
      F(x).box(x, y + k * 0.7, z, 0.16, k * 0.8, 0.16, rgb('#8d5a3c'), g());
      F(x).box(x, y + k * 2, z, k, k * 0.85, k, c, g({ bevel: 0.2, sway: 0.5 }));
    };
    hills(-13, -0.5, 1.4, ['#b4ecd2', '#c3f1dc', '#a6e6c8'], 2.6, tree);
    hills(-21, 3.4, 2.4, ['#f4b2b9', '#f8c2c4', '#eda3b0'], 3.2, tree);
    hills(-33, 7.5, 3.8, ['#b8a6e0', '#c6b5e8'], 4.6, tree);
    hills(-52, 12, 6, ['#9fb8ea', '#aec6f0'], 7);
    sky(16, h * 0.4 + 6, h + 16, -40, 1.5, ['#ffffff', '#fff3e6']);
  } else if (level.world === 1) {
    const walls = ['#f7b538', '#5bc0be', '#f28482', '#fff1d6', '#8fb996', '#f6bd9a'];
    const house = (x, z, y, wd, ht) => {
      const c = rgb(pick(r, walls)), roof = rgb(pick(r, ['#c8553d', '#8f4a3c', '#3f7d8c']));
      F(x).box(x, y + ht / 2 - 8 - DEEP, z, wd, ht / 2 + 8 + DEEP, wd * 0.8, c, g({ bevel: 0.1 }));
      for (let k = 0; k < 3; k++) F(x).box(x, y + ht + 0.22 + k * 0.42, z, wd * (1.12 - k * 0.32), 0.24, wd * 0.95, scalec(roof, 1 - k * 0.05), g({ bevel: 0.08 }));
      const rows = Math.floor(ht / 1.9);
      for (let j = 0; j < rows; j++) for (const s of [-0.5, 0.5]) {
        F(x).box(x + s * wd, y + ht - 1.1 - j * 1.8, z + wd * 0.8, wd * 0.2, 0.46, 0.08, rgb('#3d6f8e'), g({ gloss: 0.8, bevel: 0.03 }));
        if (r() < 0.4) F(x).box(x + s * wd, y + ht - 1.72 - j * 1.8, z + wd * 0.8 + 0.15, wd * 0.28, 0.1, 0.16, rgb(pick(r, ['#ff6f91', '#77c66e'])), g());
      }
    };
    for (const [z, lift, gap] of [[-14, 0.5, 5], [-23, 4.5, 6], [-36, 8.5, 7.5]]) {
      for (let x = -span(z); x < w + span(z); x += gap * (0.86 + r() * 0.3)) house(x, z, baseAt(x) + lift - 2 + r() * 2, gap * 0.4 + r() * 0.4, 3.4 + r() * 5 - z * 0.06);
    }
    // Bunting from roof to roof.
    for (let x = -10; x < w + 10; x += 13) {
      const y = baseAt(x) + 11 + r() * 3;
      for (let k = 0; k < 14; k++) {
        const u = k / 13, sag = Math.sin(u * Math.PI) * 1.4;
        F(x).box(x + u * 10, y - sag, -6, 0.16, 0.2, 0.03, rgb(['#ffd166', '#ff6f91', '#ffffff', '#5bc0be'][k % 4]), g({ sway: 1.4, rot: 0.785 }));
      }
    }
    sky(12, h * 0.5 + 9, h + 16, -46, 1.9, ['#ffffff', '#f4fbff']);
  } else if (level.world === 2) {
    const bandsAt = (z) => (z > -20 ? ['#b8577a', '#a84c74', '#c96a80', '#984470'] : z > -35 ? ['#9a5a9c', '#8b5096', '#a968a6'] : ['#8c68b4', '#9a74be']);
    const mesa = (x, z, y, wd, ht) => {
      let k = 0;
      const bands = bandsAt(z);
      for (let yy = y - 14 - DEEP; yy < y + ht; k++) {
        const th = 0.7 + r() * 1.1;
        const nw = wd * (1 - Math.max(0, (yy - y) / ht) * 0.25) * (0.94 + r() * 0.1);
        F(x).box(x + (r() - 0.5) * 0.3, yy + th / 2, z, nw, th / 2, nw * 0.7, scalec(rgb(bands[k % bands.length]), 0.95 + r() * 0.1), g({ bevel: 0.14 }));
        yy += th;
      }
      F(x).box(x, y + ht + 0.15, z, wd * 0.76, 0.2, wd * 0.55, rgb(z > -20 ? '#e08a86' : '#b87ab0'), g());
    };
    for (const [z, lift, gap] of [[-15, 0, 10], [-25, 4, 13], [-42, 9, 18]]) {
      for (let x = -span(z); x < w + span(z); x += gap * (0.8 + r() * 0.5)) mesa(x, z, baseAt(x) + lift - 3, gap * (0.2 + r() * 0.16), 1.5 + r() * 5.5 - z * 0.07);
    }
    // Square balloons, riding the same wind you are about to.
    for (let i = 0; i < 5 + w / 26; i++) {
      const x = -8 + r() * (w + 16), y = baseAt(x) + 9 + r() * (h * 0.5 + 6), z = -12 - r() * 18, k = 1.1 + r() * 0.9;
      const c = [rgb(pick(r, ['#ff5d73', '#4aa8d8', '#fff0c4', '#8f6bff']))];
      for (let j = -1; j <= 1; j++) F(x).box(x + j * k * 0.68, y, z, k * 0.34, k * (1 - Math.abs(j) * 0.1), k * 0.9, j === 0 ? rgb('#fff6e2') : c[0], g({ bevel: 0.16, sway: 0.8 }));
      F(x).box(x, y - k * 1.7, z, k * 0.26, k * 0.2, k * 0.26, rgb('#7d4a35'), g({ sway: 0.8 }));
    }
    sky(12, h * 0.4 + 8, h + 12, -44, 1.7, ['#ffd6a8', '#ffb98a']);
  } else if (level.world === 3) {
    const tower = (x, z, y, wd, ht) => {
      const c = rgb(pick(r, ['#2f327e', '#282a6c', '#3b3890', '#46307e']));
      F(x).box(x, y + ht / 2 - 8 - DEEP, z, wd, ht / 2 + 8 + DEEP, wd, c, g({ bevel: 0.08 }));
      F(x).box(x, y + ht + 0.2, z, wd * 0.8, 0.25, wd * 0.8, scalec(c, 1.3), g());
      for (let j = 0; j < ht / 1.1; j++) for (let i = -1; i <= 1; i++) {
        if (r() < 0.3) F(x).box(x + i * wd * 0.56, y + ht - 0.8 - j * 1.1, z + wd, wd * 0.17, 0.24, 0.06, rgb(pick(r, ['#ffc864', '#ffc864', '#ff8f6b', '#8fe8ff'])), g({ glow: 0.28 + 9 / -z, bevel: 0.02 }));
      }
      if (r() < 0.35) { F(x).box(x, y + ht + 1.6, z, 0.06, 1.4, 0.06, c, g()); F(x).box(x, y + ht + 3, z, 0.13, 0.13, 0.13, rgb('#ff5a6e'), g({ glow: 3 })); }
    };
    for (const [z, lift, gap] of [[-19, -1, 6], [-28, 3.5, 7], [-42, 8, 9]]) {
      for (let x = -span(z); x < w + span(z); x += gap * (0.8 + r() * 0.45)) tower(x, z, baseAt(x) + lift - 2, gap * (0.28 + r() * 0.12), 3 + r() * 8 - z * 0.12);
    }
    const mx = w * 0.5 + 10, my = base + 17;
    F(mx).box(mx, my, -58, 5, 5, 2, rgb('#fff1cf'), { group: 3, glow: 1.4, bevel: 1.2, rot: 0.3 });
    for (const [a, b, s] of [[1.6, 1.8, 0.9], [-1.8, -0.6, 1.2], [0.8, -2.2, 0.6]]) F(mx).box(mx + a, my + b, -56.1, s, s, 0.2, rgb('#e6cfa0'), { group: 3, glow: 1.1, bevel: 0.2, rot: 0.3 });
    sky(9, h * 0.4 + 6, h + 12, -48, 1.8, ['#3a3a86', '#46419a']);
  } else if (level.world === 5) {
    // A theatre with no roof: curtains that part here and there on the evening.
    const reds = ['#8f1d3a', '#a3264a', '#7c1733', '#b03050'];
    for (const [z, tall, open] of [[-20, 30, 0.32], [-34, 44, 0.12]]) {
      const s = r() * 10;
      for (let x = -span(z); x < w + span(z); x += 1.7) {
        if (Math.sin(x * 0.11 + s) > 1 - open * 2) continue;
        const y = baseAt(x), fold = Math.sin(x * 1.9) * 0.9;
        F(x).box(x, y + tall / 2 - 8 - DEEP / 2, z + fold, 0.98, tall / 2 + 8 + DEEP / 2, 0.8, scalec(rgb(pick(r, reds)), 0.8 + fold * 0.18), g({ bevel: 0.3 }));
        F(x).box(x, y + 1.2, z + fold + 0.7, 0.9, 0.35, 0.25, rgb('#f0b429'), g({ bevel: 0.1, gloss: 0.7 }));
      }
    }
    // Boxes, and everyone in them.
    for (let x = -14; x < w + 14; x += 15 + r() * 7) {
      const y = baseAt(x) + 6.5 + r() * 5, z = -15, wide = 3 + r() * 1.4;
      F(x).box(x, y, z, wide, 0.3, 1.5, rgb('#d79a3a'), g({ gloss: 0.6 }));
      F(x).box(x, y + 0.75, z + 1.35, wide, 0.5, 0.14, rgb('#f7e3b6'), g());
      for (let k = -2; k <= 2; k++) F(x).box(x + k * wide * 0.4, y + 0.75, z + 1.52, 0.16, 0.3, 0.05, rgb('#f0b429'), g({ rot: 0.785 }));
      F(x).box(x, y + 4.4, z, wide * 1.05, 0.28, 1.6, rgb('#8f1d3a'), g());
      for (const k of [-1, 1]) F(x).box(x + k * wide * 0.97, y + 2.3, z + 0.6, 0.14, 2.2, 0.14, rgb('#f0b429'), g({ gloss: 0.6 }));
      for (let k = 0; k < 4; k++) {
        const px = x + (k - 1.5) * wide * 0.45, c = rgb(pick(r, ['#fff0dc', '#ff9a3d', '#8fce6d', '#9883ea', '#2f8fff', '#ff5c8a']));
        F(x).box(px, y + 1.55, z, 0.45, 0.45, 0.4, c, g({ sway: 1.6, bevel: 0.14 }));
        for (const e of [-0.15, 0.15]) F(x).box(px + e, y + 1.62, z + 0.42, 0.06, 0.09, 0.02, rgb('#101528'), g({ sway: 1.6 }));
      }
    }
    for (let x = -6; x < w + 6; x += 19 + r() * 8) {
      const y = baseAt(x) + 14 + r() * 4, z = -11;
      F(x).box(x, y + 8, z, 0.05, 8, 0.05, rgb('#f0b429'), g());
      for (const [ry, n, rad] of [[0, 8, 1.7], [0.7, 5, 1]]) for (let k = 0; k < n; k++) {
        const a = (k / n) * 6.283;
        F(x).box(x + Math.cos(a) * rad, y + ry, z + Math.sin(a) * rad, 0.14, 0.2, 0.14, rgb('#ffe3a1'), g({ glow: 1.8, bevel: 0.05 }));
      }
      F(x).box(x, y - 0.1, z, 1.8, 0.08, 1.8, rgb('#d79a3a'), g({ gloss: 0.8 }));
      F(x).box(x, y + 0.6, z, 1.1, 0.07, 1.1, rgb('#d79a3a'), g({ gloss: 0.8 }));
    }
  } else {
    // Monoliths. They were houses, hills and trees once.
    for (const [z, gap] of [[-14, 6.5], [-24, 8.5], [-40, 12]]) {
      for (let x = -span(z); x < w + span(z); x += gap * (0.7 + r() * 0.6)) {
        const ht = 1 + r() * 9 - z * 0.1, wd = gap * (0.13 + r() * 0.12);
        F(x).box(x, baseAt(x) - 6 + ht / 2, z, wd, ht / 2 + 8, wd, mixc(rainbow((x - z) / 58), KEY.white, 0.28), g({ bevel: 0.12, rot: (r() - 0.5) * 0.06 }));
        if (r() < 0.55) { const s = wd * (0.4 + r() * 0.5); F(x).box(x + (r() - 0.5) * 3, baseAt(x) + 4 + ht + r() * 4, z, s, s, s, mixc(rainbow((x - z) / 58 + 0.2), KEY.white, 0.3), g({ rot: r() * 3, yaw: r() * 3, bevel: 0.1, sway: 1 })); }
      }
    }
    sky(12, h * 0.4 + 6, h + 14, -46, 1.7, ['#ffffff', '#ffe3ec']);
  }
}
