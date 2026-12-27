/**
 * The workshop's drawing board.
 *
 * It edits a draft (see levels/workshop.js) on a flat canvas. Paint with a
 * finger, a mouse or the arrow keys; the two ends are always floor, and
 * dragging them sets how high they stand.
 */
import { t } from '../core/i18n.js';
import { el } from './dom.js';
import { drawLevel, drawPiece } from './draw.js';
import { THEMES } from '../render/themes.js';
import { END, HIGH, PIECES, SIGNS, STAMP, STRINGS, WIDE } from '../levels/workshop.js';

const DEEP = 80;                      // how far back undo goes
const PAINTS = new Set(['#', '%', '=', '_', '"', 'X', 'O', '1', '2', 'D', '^', 'v', '<', '>', '!', 'K', 'U', 'R', 'L', 'β', 'γ', 'ε', 'ζ', 'κ', ' ']);

export class Editor {
  constructor({ canvas, tools, say, change }) {
    Object.assign(this, { canvas, tools, say, change });
    this.c = canvas.getContext('2d');
    this.tool = '#';
    this.past = []; this.future = [];
    this.from = 0; this.s = 24;
    this.cursor = null;
    this.held = new Map();
    canvas.addEventListener('pointerdown', (e) => this._down(e));
    canvas.addEventListener('pointermove', (e) => this._move(e));
    for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, (e) => this._up(e));
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this._scroll((e.deltaX || e.deltaY) / this.s / 1.5); }, { passive: false });
    canvas.addEventListener('keydown', (e) => this._key(e));
    canvas.addEventListener('blur', () => { this.cursor = null; this.draw(); });
    new ResizeObserver(() => this.fit()).observe(canvas);
  }

  open(draft) {
    this.draft = draft;
    this.past = []; this.future = [];
    this.from = 0;
    this.toolbox();
    this.fit();
  }

  /** The drawers of pieces. Rebuilt when the world changes, to match its colours. */
  toolbox() {
    const make = (id, label, ch) => {
      const b = el('button', { type: 'button', className: 'piece', title: t(label) });
      b.dataset.tool = id;
      b.setAttribute('aria-label', t(label));
      b.setAttribute('aria-pressed', this.tool === id);
      const k = el('canvas', { width: 64, height: 64 }), c = k.getContext('2d');
      if (ch) {
        const [w, h] = STAMP[ch] || [1, 1], s = 52 / Math.max(w, h);
        drawPiece(c, ch, 32 - (w * s) / 2, 32 - (h * s) / 2, s, { theme: THEMES[this.draft.world], w: w * s, h: h * s });
      } else {
        c.lineWidth = 7; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = '#1a1430';
        c.beginPath();
        if (id === 'erase') { c.moveTo(16, 16); c.lineTo(48, 48); c.moveTo(48, 16); c.lineTo(16, 48); }
        else { c.moveTo(22, 20); c.lineTo(10, 32); c.lineTo(22, 44); c.moveTo(42, 20); c.lineTo(54, 32); c.lineTo(42, 44); c.moveTo(12, 32); c.lineTo(52, 32); }
        c.stroke();
      }
      b.append(k);
      b.onclick = () => { this.pick(id); this.say(t(label)); };
      return b;
    };
    this.tools.replaceChildren(
      el('div', { className: 'drawer' }, make('erase', 'Rub out'), make('hand', 'Move along')),
      ...PIECES.map(([name, list]) => { const d = el('div', { className: 'drawer', role: 'group' }, ...list.map(([ch, label]) => make(ch, label, ch))); d.setAttribute('aria-label', t(name)); return d; }));
  }

  pick(id) {
    this.tool = id;
    for (const b of this.tools.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === id);
    this.canvas.style.cursor = id === 'hand' ? 'grab' : 'crosshair';
  }

  fit() {
    const r = this.canvas.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1);
    if (!r.width || !this.draft) return;
    this.w = r.width; this.h = r.height;
    this.canvas.width = Math.round(r.width * k); this.canvas.height = Math.round(r.height * k);
    this.c.setTransform(k, 0, 0, k, 0, 0);
    this.s = this.h / HIGH;
    this._scroll(0);
  }

  get wide() { return this.draft.rows[0].length; }

  _scroll(by) {
    this.from = Math.max(-1, Math.min(this.wide + END * 2 + 1 - this.w / this.s, this.from + by));
    if (this.w / this.s > this.wide + END * 2) this.from = (this.wide + END * 2 - this.w / this.s) / 2;
    this.draw();
  }

  draw() {
    if (!this.draft || !this.w) return;
    drawLevel(this.c, this.draft, { from: this.from, s: this.s, width: this.w, height: this.h, grid: true });
    if (this.cursor) {
      const { x, y } = this.cursor;
      this.c.strokeStyle = '#ffc21a'; this.c.lineWidth = 3;
      this.c.strokeRect((x + END - this.from) * this.s, this.h - (y + 1) * this.s, this.s, this.s);
    }
  }

  // -------------------------------------------------------------- changes

  _keep() {
    const { rows, a, b, signs } = this.draft;
    this.past.push(JSON.stringify({ rows, a, b, signs }));
    if (this.past.length > DEEP) this.past.shift();
    this.future = [];
  }

  _swap(from, to) {
    if (!from.length) return;
    const { rows, a, b, signs } = this.draft;
    to.push(JSON.stringify({ rows, a, b, signs }));
    Object.assign(this.draft, JSON.parse(from.pop()));
    this._scroll(0);
    this.change();
  }

  undo() { this._swap(this.past, this.future); }
  redo() { this._swap(this.future, this.past); }

  /** Longer or shorter, at the far end. */
  stretch(by) {
    const w = Math.max(WIDE[0], Math.min(WIDE[1], this.wide + by));
    if (w === this.wide) return;
    this._keep();
    this.draft.rows = this.draft.rows.map((r, y) => (w < r.length ? r.slice(0, w) : r + (y < this.draft.b ? '#' : ' ').repeat(w - r.length)));
    this._scroll(1e9);
    this.change();
  }

  at(x, y) { return this.draft.rows[y]?.[x] ?? ''; }
  _set(x, y, ch) {
    if (x < 0 || y < 0 || y >= HIGH || x >= this.wide) return;
    const r = this.draft.rows[y];
    this.draft.rows[y] = r.slice(0, x) + ch + r.slice(x + 1);
  }

  /** Rub out whatever is here: the whole of it, if it is bigger than a cell. */
  _clear(x, y) {
    const ch = this.at(x, y);
    if (!ch || ch === ' ') return;
    this._set(x, y, ' ');
    if (STAMP[ch]) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.at(x + dx, y + dy) === ch) this._clear(x + dx, y + dy);
  }

  _put(x, y, first) {
    const { tool } = this;
    if (x < 0 || x >= this.wide) {
      // The ends.
      const top = Math.max(1, Math.min(HIGH - 5, y + (first ? 1 : 1)));
      if (x < 0) this.draft.a = top; else this.draft.b = top;
      return;
    }
    if (y < 0 || y >= HIGH) return;
    if (tool === 'erase') { this._clear(x, y); return; }
    if (PAINTS.has(tool)) { if (this.at(x, y) !== tool) { this._clear(x, y); this._set(x, y, tool); } return; }
    if (!first) return;
    if (STAMP[tool]) {
      const [w, h] = STAMP[tool];
      x = Math.min(x, this.wide - w); y = Math.min(y, HIGH - h);
      for (let i = -1; i <= w; i++) for (let j = -1; j <= h; j++) {
        const inside = i >= 0 && i < w && j >= 0 && j < h;
        if (!inside && this.at(x + i, y + j) === tool) { this.say(t('Leave a gap between two of the same.')); return; }
      }
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) { this._clear(x + i, y + j); }
      for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) this._set(x + i, y + j, tool);
      return;
    }
    if (tool === 'a') {
      // One end, then the other.
      const count = (ch) => this.draft.rows.join('').split(ch).length - 1;
      const ch = STRINGS.find((k) => count(k) === 1) || STRINGS.find((k) => count(k) === 0);
      if (!ch) { this.say(t('Four strings is the most a level can hold.')); return; }
      const open = count(ch) === 1;
      if (open && this.draft.rows.some((r) => r[x] === ch)) { this.say(t('A string can\'t go straight up.')); return; }
      this._clear(x, y); this._set(x, y, ch);
      this.say(t(open ? 'Strung.' : 'Now the other end.'));
      return;
    }
    if (tool === 'x') {
      const here = SIGNS.indexOf(this.at(x, y));
      const n = here >= 0 ? here : SIGNS.findIndex((ch) => !this.draft.rows.some((r) => r.includes(ch)));
      if (n < 0) { this.say(t('Three signs is the most a level can hold.')); return; }
      this._clear(x, y); this._set(x, y, SIGNS[n]);
      this.onSign?.(n);
      return;
    }
    this._clear(x, y);
    this._set(x, y, tool);
  }

  // ---------------------------------------------------------------- hands

  _cell(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: Math.floor((e.clientX - r.left) / this.s + this.from) - END, y: Math.floor((r.bottom - e.clientY) / this.s) };
  }

  _down(e) {
    e.preventDefault();
    this.canvas.setPointerCapture(e.pointerId);
    this.canvas.focus({ preventScroll: true });
    this.cursor = null;
    this.held.set(e.pointerId, { px: e.clientX, ...this._cell(e) });
    if (this.held.size === 2) {
      // A second finger means "move along", so take back what the first one drew.
      if (this.drawing) { this.drawing = false; this.undo(); this.future = []; }
      return;
    }
    if (this.held.size > 2 || this.tool === 'hand' || e.button === 1) return;
    this._keep();
    this.drawing = true;
    this.rub = e.button === 2;
    this._paint(this.held.get(e.pointerId), true);
  }

  _paint({ x, y }, first) {
    const tool = this.tool;
    if (this.rub) this.tool = 'erase';
    this._put(x, y, first);
    this.tool = tool;
    this.draw();
  }

  _move(e) {
    const p = this.held.get(e.pointerId);
    if (!p) return;
    if (!this.drawing) {
      this._scroll(-(e.clientX - p.px) / this.s / this.held.size);
      p.px = e.clientX;
      return;
    }
    const to = this._cell(e);
    if (to.x === p.x && to.y === p.y) return;
    // Every cell between, or a quick stroke leaves holes.
    const n = Math.max(Math.abs(to.x - p.x), Math.abs(to.y - p.y));
    const end = p.x < 0 ? -1 : p.x >= this.wide ? 1 : 0;
    for (let i = 1; i <= n; i++) {
      const x = Math.round(p.x + ((to.x - p.x) * i) / n), y = Math.round(p.y + ((to.y - p.y) * i) / n);
      if (end ? (end < 0 ? x < 0 : x >= this.wide) : x >= 0 && x < this.wide) this._put(x, y, false);
    }
    p.x = to.x; p.y = to.y;
    this.draw();
  }

  _up(e) {
    this.held.delete(e.pointerId);
    if (!this.drawing) return;
    this.drawing = false;
    this.change();
  }

  _key(e) {
    if (e.ctrlKey || e.metaKey) {
      const redo = e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey);
      if (redo) this.redo(); else if (e.code === 'KeyZ') this.undo(); else return;
      e.preventDefault();
      return;
    }
    const go = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.code];
    if (!go && !['Space', 'Enter', 'Backspace', 'Delete'].includes(e.code)) return;
    e.preventDefault();
    e.stopPropagation();
    this.cursor ||= { x: Math.max(0, Math.round(this.from + this.w / this.s / 2) - END), y: 6 };
    const k = this.cursor;
    if (go) {
      k.x = Math.max(-1, Math.min(this.wide, k.x + go[0])); k.y = Math.max(0, Math.min(HIGH - 1, k.y + go[1]));
      const at = k.x + END - this.from;
      this._scroll(at < 2 ? at - 2 : at > this.w / this.s - 3 ? at - this.w / this.s + 3 : 0);
      return;
    }
    this._keep();
    this.rub = e.code === 'Backspace' || e.code === 'Delete';
    if (this.tool === 'hand') this.pick('#');
    this._paint(k, true);
    this.change();
  }
}
