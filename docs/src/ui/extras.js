/** The scrapbook, the band room and the camera. */
import { t } from '../core/i18n.js';
import { $, el } from './dom.js';
import { drawPiece } from './draw.js';
import { STICKERS } from '../core/stickers.js';
import { LEVELS, WORLDS } from '../levels/index.js';
import { THEMES } from '../render/themes.js';
import { STAMP } from '../levels/workshop.js';

// ------------------------------------------------------------- scrapbook

const LOOK = {
  whale: ['w', '#a9def3'], still: ['#', '#ffe9c9'], clean: ['T', '#ffd23f'], heavy: ['H', '#ff9fb8'], flip: ['F', '#e4d5ff'], rim: ['M', '#ffe9a8'],
  tune: [',', '#8f1d3a'], brass: ['r', '#c4485a'], listen: ['x', '#8fe0b8'], again: ['^', '#ffb4a2'], watch: ['1', '#1f2168'], run: ['G', '#5fb6ef'],
  daily: ['B', '#ffc58a'], week: ['K', '#d9688a'], maker: ['X', '#46c48c'], post: ['O', '#9883ea'], photo: ['@', '#fff0c9'], portal: ['2', '#d8ccff'], grace: ['+', '#ffe0ea'], friend: ['o', '#ffd05e'],
};

export function fillScrapbook(save) {
  const have = save.data.stickers;
  $('#stickers').replaceChildren(...STICKERS.map((s, i) => {
    const got = !!have[s.id], [ch, paper] = LOOK[s.id];
    const li = el('li', { className: got ? 'got' : '' });
    li.style.setProperty('--tilt', `${((i * 7) % 5) - 2}deg`);
    const pic = el('canvas', { width: 160, height: 160 }), c = pic.getContext('2d');
    if (got) {
      const [w, h] = STAMP[ch] || [1, 1], k = 104 / Math.max(w, h);
      c.fillStyle = paper; c.beginPath(); c.arc(80, 80, 70, 0, 6.3); c.fill();
      drawPiece(c, ch, 80 - (w * k) / 2, 80 - (h * k) / 2, k, { theme: THEMES[i % 6], w: w * k, h: h * k });
    }
    const hide = s.secret && !got;
    li.append(pic, el('b', { textContent: hide ? t('A secret') : t(s.name) }), el('small', { textContent: hide ? '' : t(s.how) }));
    return li;
  }));
}

export const stickerCount = (save) => `${Object.keys(save.data.stickers).length} / ${STICKERS.length}`;

// ------------------------------------------------------------- band room

const PLAYERS = [['drums', 'Drums', 'M'], ['bass', 'Bass', 'b'], ['comp', 'Chords', 'K'], ['arp', 'Sparkle', '+'], ['lead', 'Melody', '*']];

export class BandRoom {
  constructor({ game, audio, save }) {
    Object.assign(this, { game, audio, save });
    this.on = new Set(PLAYERS.map(([id]) => id));
    this.at = 0;
    $('#songs').addEventListener('input', (e) => this.play(Number(e.target.value)));
  }

  enter() {
    const known = (i) => !!this.save.level(LEVELS[i].id);
    this.open = LEVELS.map((_, i) => i).filter((i) => i === 0 || known(i));
    $('#songs').replaceChildren(...WORLDS.map((w, k) => {
      const g = el('optgroup', { label: t(w.name) }, ...this.open.filter((i) => LEVELS[i].world === k).map((i) => el('option', { value: i, textContent: t(LEVELS[i].title) })));
      return g;
    }).filter((g) => g.childElementCount));
    if (!this.open.includes(this.at)) this.at = this.open.at(-1);
    $('#players').replaceChildren(...PLAYERS.map(([id, name, ch]) => {
      const pic = el('canvas', { width: 128, height: 128 }), c = pic.getContext('2d');
      if (ch === 'b') { c.fillStyle = '#c98a4a'; c.beginPath(); c.roundRect(34, 54, 60, 62, 26); c.fill(); c.fillStyle = '#4c1330'; c.fillRect(58, 8, 12, 78); c.fillStyle = '#fff6e4'; for (const x of [60, 64, 68]) c.fillRect(x, 10, 1.5, 96); }
      else drawPiece(c, ch, 16, 16, 96, { theme: THEMES[5] });
      const b = el('button', { className: 'player' }, el('span', {}, pic), el('b', { textContent: t(name) }));
      b.setAttribute('aria-pressed', this.on.has(id));
      b.onclick = () => { if (!this.on.delete(id)) this.on.add(id); b.setAttribute('aria-pressed', this.on.has(id)); this.audio.players(this.on); };
      return b;
    }));
    this.play(this.at);
  }

  play(i) {
    this.at = i;
    $('#songs').value = i;
    const meta = LEVELS[i];
    this.game.jam = { time: 0, beat: 0, bpm: meta.bpm, s: { started: true }, level: { tiles: [], swap: 4 }, notesTaken: 1, notesTotal: 1 };
    this.audio.hush(false);
    this.audio.song({ ...meta, boss: null }, this.game.jam);
    this.audio.players(this.on);
  }

  step(by) { const k = this.open.indexOf(this.at); this.play(this.open[(k + by + this.open.length) % this.open.length]); }

  /** Everyone who is playing nods along. */
  frame() { $('#players').style.setProperty('--nod', (1 - (this.game.jam.beat % 1)).toFixed(3)); }

  leave() {
    if (!this.game.jam) return;
    this.game.jam = null;
    this.audio.song(this.game.meta, this.game.world, this.game.mode !== 'play' && this.game.mode !== 'paused');
    this.audio.hush(this.game.mode === 'paused');
  }
}

// ---------------------------------------------------------------- camera

export class Camera {
  constructor({ game, stage, canvas, title }) {
    Object.assign(this, { game, stage, canvas, title });
    this.held = new Map();
    canvas.addEventListener('pointerdown', (e) => { if (game.camera) this.held.set(e.pointerId, [e.clientX, e.clientY]); });
    addEventListener('pointermove', (e) => this._drag(e));
    for (const k of ['pointerup', 'pointercancel']) addEventListener(k, (e) => this.held.delete(e.pointerId));
    canvas.addEventListener('wheel', (e) => { if (game.camera) { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0012)); } }, { passive: false });
  }

  enter() { const { x, y, viewH } = this.stage.cam; this.game.camera = { x, y, viewH, snap: true }; }
  leave() { this.game.camera = null; this.held.clear(); }

  _drag(e) {
    const was = this.held.get(e.pointerId), c = this.game.camera;
    if (!was || !c) return;
    const now = [e.clientX, e.clientY];
    if (this.held.size === 2) {
      const [other] = [...this.held].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
      const span = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]) || 1;
      this.zoom(span(was) / span(now));
    } else {
      const k = c.viewH / this.canvas.clientHeight;
      this.pan(-(now[0] - was[0]) * k, (now[1] - was[1]) * k);
    }
    this.held.set(e.pointerId, now);
  }

  pan(dx, dy) {
    const c = this.game.camera, s = this.game.world.s;
    c.x = Math.min(s.x + 22, Math.max(s.x - 22, c.x + dx));
    c.y = Math.min(s.y + 14, Math.max(Math.max(c.viewH / 2 - 3.4, s.y - 14), c.y + dy));
  }

  zoom(k) { const c = this.game.camera; c.viewH = Math.min(26, Math.max(4.5, c.viewH * k)); this.pan(0, 0); }

  /** @returns {Promise<boolean>} */
  snap() {
    // Drawn and read back in one go: the browser clears the canvas in between frames.
    this.game.advance(0);
    return new Promise((ok) => this.canvas.toBlob(async (blob) => {
      if (!blob) { ok(false); return; }
      const name = `cubby-${this.title()}.png`, file = new File([blob], name, { type: 'image/png' });
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); ok(true); return; } catch (e) { if (e.name === 'AbortError') { ok(false); return; } }
      }
      const a = el('a', { href: URL.createObjectURL(blob), download: name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      ok(true);
    }, 'image/png'));
  }
}
