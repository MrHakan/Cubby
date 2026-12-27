/** Flat drawings of every piece, for the workshop's grid, toolbox and thumbnails. */
import { THEMES } from '../render/themes.js';
import { END, HIGH, STRINGS, SIGNS, STAMP } from '../levels/workshop.js';

export const SKIES = [
  ['#57b0ea', '#a9def3', '#ffe9c9'], ['#1f7fdc', '#5fb6ef', '#dff3ff'], ['#4b3f8f', '#d9688a', '#ffc58a'],
  ['#070b2c', '#1f2168', '#5b3a8c'], ['#17131f', '#241d33', '#3a2d50'], ['#5a1433', '#8f1d3a', '#c4485a'],
];
const INK = '#0e0b17', GOLD = '#f0b429', NOTE = '#ffc21a', PINK = '#ff4f9a', BLUE = '#2f8fff', IVORY = '#fff2dc', A = '#16b8cf', B = '#ff5a88', VIOLET = '#a46bff', YELLOW = '#ffc21a', LILAC = '#b07bff', TEAL = '#2ff0d4';
const ARROW = { r: 0, e: -0.785, n: -1.571, q: -2.356, l: 3.1416 };

/**
 * One piece in a box `w` by `h` at (x, y), with `s` the size of a cell.
 * @param {{above?:string, theme:object}} at what it is next to, where that shows
 */
export function drawPiece(c, ch, x, y, s, { above = ' ', theme = THEMES[0], w = s, h = s } = {}) {
  const box = (dx, dy, bw, bh, col, r = 0.08) => { c.fillStyle = col; c.beginPath(); c.roundRect(x + dx * s, y + dy * s, bw * s, bh * s, r * s); c.fill(); };
  const path = (col, ...pts) => { c.fillStyle = col; c.beginPath(); pts.forEach(([px, py], i) => (i ? c.lineTo : c.moveTo).call(c, x + px * s, y + py * s)); c.closePath(); c.fill(); };
  const line = (col, wide, ...pts) => { c.strokeStyle = col; c.lineWidth = wide * s; c.lineCap = c.lineJoin = 'round'; c.beginPath(); pts.forEach(([px, py], i) => (i ? c.lineTo : c.moveTo).call(c, x + px * s, y + py * s)); c.stroke(); };
  const disc = (cx, cy, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x + cx * s, y + cy * s, r * s, 0, 6.3); c.fill(); };
  const eyes = (cx, cy, k = 1, col = '#fff') => { box(cx - 0.17 * k, cy, 0.11 * k, 0.17 * k, col, 0.03); box(cx + 0.06 * k, cy, 0.11 * k, 0.17 * k, col, 0.03); };
  const arrow = (cx, cy, a, k, col) => { const p = (d, e) => [cx + Math.cos(a) * d - Math.sin(a) * e, cy + Math.sin(a) * d + Math.cos(a) * e]; path(col, p(k, 0), p(-k * 0.5, k * 0.8), p(-k * 0.5, -k * 0.8)); };
  const W = w / s, H = h / s;
  const teeth = (turn) => {
    c.save(); c.translate(x + s / 2, y + s / 2); c.rotate(turn); c.translate(-x - s / 2, -y - s / 2);
    for (const k of [0, 0.34, 0.68]) path(INK, [k, 1], [k + 0.16, 0.3], [k + 0.32, 1]);
    c.restore();
  };
  switch (ch) {
    case '#':
      box(0, 0, 1.02, 1.02, theme.body[0], 0); box(0.04, 0.04, 0.94, 0.94, theme.body[1], 0.06);
      if (above !== '#' && above !== '%') box(0, 0, 1.02, 0.32, theme.top[0], 0);
      break;
    case '%': box(0, 0, 1.02, 1.02, theme.slick[0], 0.04); line('rgb(255 255 255 / 0.9)', 0.07, [0.22, 0.6], [0.6, 0.22]); line('rgb(26 20 48 / 0.18)', 0.05, [0.5, 0.82], [0.82, 0.5]); break;
    case '=': box(0, 0, 1.02, 0.26, theme.plank, 0.03); break;
    case '_': box(0, 0.5, 1.02, 0.5, theme.body[1], 0); box(0, 0.5, 1.02, 0.2, theme.top[0], 0); break;
    case '"': box(0, 0, 1.02, 0.5, theme.body[1], 0); break;
    case 'X': box(0.02, 0.02, 0.96, 0.96, theme.crack[0], 0.08); line('rgb(26 20 48 / 0.6)', 0.06, [0.3, 0.05], [0.45, 0.4], [0.25, 0.65], [0.5, 0.95]); line('rgb(26 20 48 / 0.6)', 0.06, [0.45, 0.4], [0.85, 0.55]); break;
    case 'O': box(0.03, 0.03, 0.94, 0.94, '#fff4dc', 0.05); c.setLineDash([s * 0.14, s * 0.12]); c.strokeStyle = '#ff8a73'; c.lineWidth = s * 0.05; c.strokeRect(x + s * 0.13, y + s * 0.13, s * 0.74, s * 0.74); c.setLineDash([]); break;
    case '1': box(0.03, 0.03, 0.94, 0.94, A, 0.12); disc(0.5, 0.5, 0.13, '#fff'); break;
    case '2': box(0.03, 0.03, 0.94, 0.94, B, 0.12); disc(0.33, 0.5, 0.12, '#fff'); disc(0.67, 0.5, 0.12, '#fff'); break;
    case '^': teeth(0); break;
    case 'v': teeth(Math.PI); break;
    case '<': teeth(-Math.PI / 2); break;
    case '>': teeth(Math.PI / 2); break;
    case '!': teeth(0); disc(0.5, 0.24, 0.13, '#8f6bff'); break;
    case 'S': box(0.06, 0.6, 0.88, 0.16, '#ff7a2e', 0.06); line('#4a3148', 0.08, [0.25, 0.98], [0.75, 0.88], [0.25, 0.8]); break;
    case 'M': box(0.05, 0.5, 0.9, 0.5, '#e23c4e', 0.08); box(0.02, 0.46, 0.96, 0.12, IVORY, 0.05); box(0.02, 0.9, 0.96, 0.1, GOLD, 0.04); break;
    case 'K': box(0.03, 0, 0.94, 1, IVORY, 0.08); box(0.72, 0, 0.28, 0.55, '#1d1822', 0.04); break;
    case 'o': c.strokeStyle = BLUE; c.lineWidth = s * 0.1; c.strokeRect(x + s * 0.2, y + s * 0.2, s * 0.6, s * 0.6); break;
    case 'F': disc(0.5, 0.5, 0.4, VIOLET); arrow(0.5, 0.3, -1.571, 0.15, '#fff'); arrow(0.5, 0.7, 1.571, 0.15, '#fff'); break;
    case 'U': case 'R': case 'L': {
      const a = { U: -1.571, R: 0, L: 3.1416 }[ch], p = (d, e) => [0.5 + Math.cos(a) * d - Math.sin(a) * e, 0.5 + Math.sin(a) * d + Math.cos(a) * e];
      box(0, 0, 1, 1, 'rgb(255 255 255 / 0.22)', 0);
      line('rgb(255 255 255 / 0.95)', 0.09, p(-0.12, -0.22), p(0.16, 0), p(-0.12, 0.22)); break;
    }
    case 'P': box(0.08, 0.78, 0.84, 0.22, '#ffb01f', 0.05); arrow(0.5, 0.52, 1.571, 0.17, '#ffb01f'); break;
    case 'D': box(0.18, 0, 0.64, 1.02, '#ffb01f', 0); line('rgb(26 20 48 / 0.4)', 0.09, [0.25, 0.8], [0.75, 0.2]); break;
    case '*': line(NOTE, 0.13, [0.42, 0.7], [0.42, 0.18], [0.8, 0.1], [0.8, 0.58]); disc(0.3, 0.74, 0.17, NOTE); disc(0.68, 0.62, 0.17, NOTE); break;
    case '+': path(PINK, [0.5, 0.04], [0.63, 0.37], [0.96, 0.5], [0.63, 0.63], [0.5, 0.96], [0.37, 0.63], [0.04, 0.5], [0.37, 0.37]); break;
    case ',': line(GOLD, 0.09, [0.6, 0.66], [0.6, 0.2]); disc(0.48, 0.7, 0.15, GOLD); break;
    case 'B': line('#2b2a3a', 0.09, [0.12, 1], [0.12, 0.08], [0.88, 0.08], [0.88, 1]); path(GOLD, [0.36, 0.2], [0.64, 0.2], [0.76, 0.62], [0.24, 0.62]); disc(0.5, 0.68, 0.08, GOLD); break;
    case 'H': box(0.14, 0.36, 0.72, 0.64, INK, 0.16); eyes(0.5, 0.55); break;
    case 'T': box(0.14, 0.06, 0.72, 0.94, INK, 0.16); eyes(0.5, 0.24); disc(0.5, 0.72, 0.14, VIOLET); break;
    case 'u': case 's': box(0, 0, W, 0.5, theme.mover[0], 0.12); box(0, 0.34, W, 0.16, theme.mover[1], 0.05); arrow(W / 2, 0.23, ch === 'u' ? -1.571 : 0, 0.17, INK); break;
    case 'c': case 'k': {
      const r = Math.min(W, H) / 2;
      for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283, p = (d, e) => [W / 2 + Math.cos(a + e) * d, H / 2 + Math.sin(a + e) * d]; path(INK, p(r, 0), p(r * 0.66, 0.36), p(r * 0.66, -0.36)); }
      box(W / 2 - r * 0.68, H / 2 - r * 0.68, r * 1.36, r * 1.36, INK, 0.12); arrow(W / 2, H / 2, ch === 'c' ? -1.571 : 0, r * 0.4, VIOLET); break;
    }
    case 'p': box(0, 0.35, W * 0.78, H - 0.6, '#8fce6d', 0.35); box(W * 0.66, 0.15, W * 0.34, H * 0.5, '#a9df88', 0.16); box(0.25, H - 0.35, 0.35, 0.35, '#5b9a44', 0.08); box(W * 0.52, H - 0.35, 0.35, 0.35, '#5b9a44', 0.08); eyes(W * 0.86, 0.4, 0.8, INK); break;
    case 'w': box(W * 0.14, 0.2, W * 0.86, H - 0.3, '#5c7cff', 0.5); path('#5c7cff', [W * 0.2, H * 0.55], [0, 0.1], [0, H * 0.8]); box(W * 0.45, H * 0.62, W * 0.48, H * 0.22, '#c9d5ff', 0.2); eyes(W - 0.8, H * 0.32, 1, INK); break;
    case 'r': case 'l': case 'n': case 'e': case 'q': {
      const a = ARROW[ch], p = (d, e) => [0.5 + Math.cos(a) * d - Math.sin(a) * e, 0.5 + Math.sin(a) * d + Math.cos(a) * e];
      path(GOLD, p(-0.45, -0.08), p(0.1, -0.16), p(0.42, -0.46), p(0.42, 0.46), p(0.1, 0.16), p(-0.45, 0.08)); line(IVORY, 0.09, p(0.43, -0.42), p(0.43, 0.42)); break;
    }
    case 'α': case 'δ': box(0.04, 0.74, 0.92, 0.26, '#8d93a3', 0.06); box(0.12, 0.62, 0.76, 0.2, ch === 'α' ? YELLOW : LILAC, 0.08); arrow(0.5, 0.34, 1.571, 0.16, ch === 'α' ? YELLOW : LILAC); break;
    case 'β': case 'ε': { const col = ch === 'β' ? YELLOW : LILAC; box(0.1, 0, 0.8, 1.02, '#2b2a3a', 0.04); for (const k of [0.24, 0.62]) box(k, 0, 0.14, 1.02, col, 0); break; }
    case 'γ': case 'ζ': { const col = ch === 'γ' ? YELLOW : LILAC; c.setLineDash([s * 0.18, s * 0.12]); c.strokeStyle = col; c.lineWidth = s * 0.08; c.strokeRect(x + s * 0.08, y + s * 0.08, s * 0.84, s * 0.84); c.setLineDash([]); box(0.3, 0.3, 0.4, 0.4, col, 0.06); break; }
    case 'θ': disc(0.5, 0.45, 0.42, GOLD); disc(0.5, 0.45, 0.28, TEAL); box(0.45, 0.26, 0.1, 0.38, INK, 0.05); box(0.2, 0.86, 0.6, 0.14, '#5d5878', 0.03); break;
    case 'κ': c.save(); c.globalAlpha *= 0.55; box(0.06, 0.06, 0.88, 0.88, TEAL, 0.1); c.restore(); eyes(0.5, 0.4, 1.3, INK); break;
    case 'ω': path(INK, [0.5, 0.08], [0.92, 0.5], [0.5, 0.92], [0.08, 0.5]); box(0.3, 0.45, 0.4, 0.1, TEAL, 0.04); break;
    case '@': box(0.12, 0.2, 0.28, 0.28, BLUE, 0.1); box(0.6, 0.2, 0.28, 0.28, BLUE, 0.1); box(0.1, 0.28, 0.8, 0.72, BLUE, 0.18); box(0.3, 0.72, 0.4, 0.24, '#bfe2ff', 0.08); eyes(0.5, 0.48, 1, INK); break;
    case 'G': line('#fff', 0.1, [0.25, 1], [0.25, 0.08]); path('#1fb862', [0.25, 0.08], [0.95, 0.3], [0.25, 0.55]); break;
    default:
      if (SIGNS.includes(ch)) { box(0.44, 0.5, 0.12, 0.5, '#8c5230', 0.02); box(0.08, 0.1, 0.84, 0.5, IVORY, 0.08); line('#4a4366', 0.06, [0.24, 0.27], [0.76, 0.27]); line('#4a4366', 0.06, [0.24, 0.42], [0.6, 0.42]); }
      if (STRINGS.includes(ch)) { path('#1d1822', [0.5, 0.16], [0.84, 0.5], [0.5, 0.84], [0.16, 0.5]); disc(0.5, 0.5, 0.13, GOLD); }
  }
}

/** Every piece in a level as {ch, x, y, w, h}, whole shapes as one. y counts up. */
export function shapes(rows) {
  const out = [], seen = new Set(), wide = rows[0].length;
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < wide; x++) {
    const ch = rows[y][x];
    if (ch === ' ' || seen.has(y * wide + x)) continue;
    if (!STAMP[ch]) { out.push({ ch, x, y, w: 1, h: 1 }); continue; }
    let x0 = x, x1 = x, y1 = y;
    const todo = [[x, y]];
    seen.add(y * wide + x);
    while (todo.length) {
      const [cx, cy] = todo.pop();
      x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
        if (rows[ny]?.[nx] === ch && !seen.has(ny * wide + nx)) { seen.add(ny * wide + nx); todo.push([nx, ny]); }
      }
    }
    out.push({ ch, x: x0, y, w: x1 - x0 + 1, h: y1 - y + 1 });
  }
  return out;
}

/**
 * A whole level, or the part of it in view.
 * @param {number} from the first column showing, ends included; may be fractional
 */
export function drawLevel(c, draft, { from = 0, s, width, height, grid = false }) {
  const theme = THEMES[draft.world], { rows, a, b } = draft, wide = rows[0].length;
  // The concert hall is as red as its floor, so here it gets the evening outside instead.
  const sky = draft.world === 5 ? ['#2b1040', '#5c2a63', '#c98f72'] : SKIES[draft.world];
  const g = c.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, sky[0]); g.addColorStop(0.65, sky[1]); g.addColorStop(1, sky[2]);
  c.fillStyle = g; c.fillRect(0, 0, width, height);
  const X = (x) => (x + END - from) * s, Y = (y) => height - (y + 1) * s;
  const seen = (x, w = 1) => X(x + w) > 0 && X(x) < width;
  if (grid) {
    c.fillStyle = draft.world === 0 || draft.world === 1 ? 'rgb(255 255 255 / 0.3)' : 'rgb(255 255 255 / 0.12)';
    for (let x = Math.ceil(from); x <= from + width / s; x++) c.fillRect((x - from) * s - 0.5, 0, 1, height);
    for (let y = 0; y <= HIGH; y++) c.fillRect(0, height - y * s - 0.5, width, 1);
  }
  const at = (x, y) => (x < 0 ? (y < a ? '#' : ' ') : x >= wide ? (y < b ? '#' : ' ') : rows[y]?.[x] ?? ' ');
  for (const [x0, top] of [[-END, a], [wide, b]]) for (let x = x0; x < x0 + END; x++) if (seen(x)) for (let y = 0; y < top; y++) drawPiece(c, '#', X(x), Y(y), s, { theme, above: at(x, y + 1) });
  const ends = {};
  for (const k of shapes(rows)) {
    if (STRINGS.includes(k.ch)) (ends[k.ch] ||= []).push(k);
    if (seen(k.x, k.w)) drawPiece(c, k.ch, X(k.x), Y(k.y + k.h - 1), s, { theme, above: at(k.x, k.y + 1), w: k.w * s, h: k.h * s });
  }
  c.strokeStyle = GOLD; c.lineWidth = Math.max(1, s * 0.08);
  for (const [p, q] of Object.values(ends)) if (q) { c.beginPath(); c.moveTo(X(p.x + 0.5), Y(p.y - 0.5)); c.lineTo(X(q.x + 0.5), Y(q.y - 0.5)); c.stroke(); }
  if (seen(-2)) drawPiece(c, '@', X(-2), Y(a), s);
  if (seen(wide + 2)) drawPiece(c, 'G', X(wide + 2), Y(b), s);
}
