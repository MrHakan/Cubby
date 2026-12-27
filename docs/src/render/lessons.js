/**
 * The signs of the first levels, acted out. Which button, and next to it a tiny
 * cub who does what it does, over and over, while the button goes down in time.
 * Under it a few words, until the level has been finished once.
 *
 * Which picture goes with a sign is looked up by its English text. The signs
 * themselves stay as they are: a level's text is part of its name among players.
 */
import { t } from '../core/i18n.js';

const INK = '#1a1430', SUN = '#ffc21a', STONE = '#e9edf6', SHADE = '#b3bbd0', BLUE = '#3d9bff', PALE = '#cfe6ff';
const W = 46, H = 30, FLOOR = 26;

const box = (x, y, w, h, fill, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const stone = (x, y, w, h) => box(x, y, w, h, SHADE, 0.8) + box(x, y, w, Math.min(h, 1.6), STONE, 0.8);
/** Standing on 0,0. */
const cub = (s) => `${box(-s / 2, -s * 1.16, s * 0.3, s * 0.4, BLUE, s * 0.1)}${box(s * 0.2, -s * 1.16, s * 0.3, s * 0.4, BLUE, s * 0.1)}${box(-s / 2, -s, s, s, BLUE, s * 0.18)}${box(-s * 0.2, -s * 0.34, s * 0.4, s * 0.26, PALE, s * 0.08)}${box(-s * 0.28, -s * 0.7, s * 0.15, s * 0.24, INK)}${box(s * 0.13, -s * 0.7, s * 0.15, s * 0.24, INK)}`;
const BIG = 8, SMALL = 4.4;
const part = (name, art) => `<g data-part="${name}">${art}</g>`;
const at = (offset, x, y, more = {}) => ({ offset, transform: `translate(${x}px, ${y}px) scale(${more.sx ?? 1}, ${more.sy ?? 1}) rotate(${more.rot ?? 0}deg)`, opacity: more.o ?? 1 });
/** A jump from one place to another between two moments, `top` high. */
const arc = (t0, t1, [x0, y0], [x1, y1], top, more = {}) => Array.from({ length: 9 }, (_, i) => { const k = i / 8; return at(t0 + (t1 - t0) * k, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k - 4 * top * k * (1 - k), more); });
const hidden = (from, to, x = 0, y = 0) => [at(from, x, y, { o: 0 }), at(to, x, y, { o: 0 })];
const shell = [-2.2, 2.2].flatMap((x) => [-2.2, -6].map((y) => box(x - 1.6, y - 1.6, 3.2, 3.2, '#2374d6', 0.5))).join('');
const note = 'M2.4 .4l3.4-.6v2L3.6 2.3v4.2a1.7 1.4 0 1 1-1.2-1.4z';

/**
 * What goes on in each: how long it takes, what it is drawn from, how each part
 * moves, and when which button is down.
 */
const ACTS = {
  walk: { ms: 2600, art: stone(0, FLOOR, W, 4) + part('cub', cub(BIG)),
    move: { cub: [at(0, 10, FLOOR), at(0.45, 36, FLOOR), at(0.5, 36, FLOOR), at(0.95, 10, FLOOR), at(1, 10, FLOOR)] }, down: { move: [[0, 0.45], [0.5, 0.95]] } },
  hop: { ms: 2400, art: stone(0, FLOOR, W, 4) + stone(24, 14, W - 24, 16) + part('cub', cub(BIG)),
    move: { cub: [at(0, 8, FLOOR), at(0.2, 14, FLOOR), ...arc(0.24, 0.62, [14, FLOOR], [34, 14], 11), at(0.68, 34, 14, { sx: 1.12, sy: 0.88 }), at(0.74, 34, 14), at(0.94, 34, 14), at(1, 34, 14, { o: 0 })] }, down: { jump: [[0.22, 0.46]] } },
  wall: { ms: 3000, art: stone(0, FLOOR, 30, 4) + stone(0, 2, 7, 28) + stone(28, 9, W - 28, 21) + part('cub', cub(6)),
    move: { cub: [at(0, 17, FLOOR), at(0.08, 17, FLOOR), ...arc(0.1, 0.26, [17, FLOOR], [25, 19], 2), at(0.34, 25, 20.5), ...arc(0.36, 0.54, [25, 20.5], [10, 13], 3), at(0.6, 10, 14), ...arc(0.62, 0.84, [10, 14], [35, 9], 6), at(0.95, 35, 9), at(1, 35, 9, { o: 0 })] }, down: { jump: [[0.09, 0.2], [0.35, 0.46], [0.61, 0.74]] } },
  song: { ms: 3200, art: stone(0, FLOOR, W, 4) + [3, 12, 21].map((x, i) => `<g transform="translate(${x} 9)"><path d="${note}" fill="${SHADE}"/>${part(`n${i}`, `<path d="${note}" fill="${SUN}"/>`)}</g>`).join('') + part('gate', box(32, 4, 8, 22, '#1fb862', 1) + box(34.4, 8, 3.2, 3.2, '#b8f5d0') + box(34.4, 14, 3.2, 3.2, '#b8f5d0')),
    move: { ...Object.fromEntries([0, 1, 2].map((i) => [`n${i}`, [at(0, 0, 0, { o: 0 }), at(0.14 + i * 0.14, 0, 0, { o: 0 }), at(0.17 + i * 0.14, 0, -2), at(0.21 + i * 0.14, 0, 0), at(0.95, 0, 0), at(1, 0, 0, { o: 0 })]])), gate: [at(0, 0, 0), at(0.52, 0, 0), at(0.7, 0, 23), at(0.95, 0, 23), at(1, 0, 23, { o: 0 })] }, down: {} },
  size: { ms: 3000, art: stone(0, FLOOR, W, 4) + stone(17, 4, 13, 16) + part('big', cub(BIG)) + part('small', cub(SMALL)),
    move: { big: [at(0, 9, FLOOR), at(0.2, 9, FLOOR), at(0.24, 9, FLOOR, { sx: 0.55, sy: 0.55 }), at(0.245, 9, FLOOR, { o: 0 }), at(0.72, 38, FLOOR, { sx: 0.55, sy: 0.55, o: 0 }), at(0.725, 38, FLOOR, { sx: 0.55, sy: 0.55 }), at(0.77, 38, FLOOR, { sx: 1.12, sy: 1.12 }), at(0.8, 38, FLOOR), at(0.95, 38, FLOOR), at(1, 38, FLOOR, { o: 0 })], small: [at(0, 9, FLOOR, { o: 0 }), at(0.24, 9, FLOOR, { o: 0 }), at(0.245, 9, FLOOR), at(0.3, 9, FLOOR), at(0.68, 38, FLOOR), at(0.72, 38, FLOOR), at(0.725, 38, FLOOR, { o: 0 }), at(1, 38, FLOOR, { o: 0 })] }, down: { shift: [[0.17, 0.27], [0.69, 0.79]] } },
  far: { ms: 2400, art: stone(0, 20, 11, 10) + stone(35, 20, 11, 10) + part('cub', cub(SMALL)),
    move: { cub: [at(0, 3, 20), at(0.16, 8, 20), ...arc(0.18, 0.72, [8, 20], [39, 20], 13), at(0.78, 39, 20, { sx: 1.12, sy: 0.88 }), at(0.83, 39, 20), at(0.95, 39, 20), at(1, 39, 20, { o: 0 })] }, down: { jump: [[0.17, 0.4]] } },
  shed: { ms: 2800, art: stone(0, 22, 11, 8) + stone(36, 22, 10, 8) + part('shell', shell) + part('big', cub(BIG)) + part('small', cub(SMALL)),
    move: { big: [at(0, 5, 22), at(0.14, 6, 22), ...arc(0.16, 0.4, [6, 22], [18, 12], 3), at(0.402, 18, 12, { o: 0 }), ...hidden(0.41, 1)], small: [...hidden(0, 0.4, 18, 11), at(0.402, 18, 11), at(0.62, 34, 12), at(0.7, 40, 22, { sx: 1.12, sy: 0.88 }), at(0.76, 40, 22), at(0.95, 40, 22), at(1, 40, 22, { o: 0 })], shell: [...hidden(0, 0.4, 18, 12), at(0.402, 18, 12), at(0.72, 2, 27, { rot: -90, o: 0 }), ...hidden(0.73, 1)] }, down: { jump: [[0.14, 0.32]], shift: [[0.38, 0.52]] } },
  up: { ms: 2800, art: stone(0, FLOOR, W, 4) + stone(29, 7, W - 29, 23) + part('shell', shell) + part('big', cub(BIG)) + part('small', cub(SMALL)),
    move: { big: [at(0, 21, FLOOR), at(0.14, 21, FLOOR), at(0.24, 21, 20), at(0.36, 21, 17), at(0.362, 21, 17, { o: 0 }), ...hidden(0.37, 1)], small: [...hidden(0, 0.36, 21, 15), at(0.362, 21, 15), at(0.54, 21, 4.5), at(0.62, 25, 4.6), at(0.72, 35, 7, { sx: 1.12, sy: 0.88 }), at(0.78, 35, 7), at(0.95, 35, 7), at(1, 35, 7, { o: 0 })], shell: [...hidden(0, 0.36, 21, 17), at(0.362, 21, 17), at(0.56, 21, 30, { sx: 1.5, o: 0 }), ...hidden(0.57, 1)] }, down: { jump: [[0.14, 0.3]], shift: [[0.34, 0.5]] } },
  slam: { ms: 2600, art: stone(0, 19, 15, 11) + stone(31, 19, 15, 11) + part('crack', box(15.5, 19, 15, 5, SUN, 0.8) + `<path d="M20 19l2 2-1 3M26 19l-1.5 2.4 2 2.6" stroke="${INK}" stroke-width="1" fill="none"/>`) + part('small', cub(SMALL)) + part('big', cub(BIG)),
    move: { small: [at(0, 23, 13), at(0.12, 23, 8.5), at(0.3, 23, 7), at(0.302, 23, 7, { o: 0 }), ...hidden(0.31, 1)], big: [...hidden(0, 0.3, 23, 9), at(0.302, 23, 9, { sx: 1.15, sy: 1.15 }), at(0.4, 23, 9), at(0.48, 23, 19), at(0.62, 23, 38), at(1, 23, 38)], crack: [at(0, 0, 0), at(0.48, 0, 0), at(0.5, 0, 1), at(0.62, 0, 14, { o: 0 }), at(0.97, 0, 0, { o: 0 }), at(1, 0, 0)] }, down: { shift: [[0.27, 0.42]] } },
  bounce: { ms: 2600, art: stone(0, FLOOR, W, 4) + stone(29, 7, W - 29, 23) + part('cub', cub(BIG)),
    move: { cub: [at(0, 14, 12), at(0.1, 14, 11), at(0.22, 14, FLOOR), at(0.27, 14, FLOOR, { sx: 1.25, sy: 0.7 }), at(0.3, 14, FLOOR), at(0.46, 18, 11), at(0.56, 23, 6.5), at(0.66, 31, 5.4), at(0.72, 35, 7, { sx: 1.12, sy: 0.88 }), at(0.78, 35, 7), at(0.95, 35, 7), at(1, 35, 7, { o: 0 })] }, down: { shift: [[0.08, 0.18]], jump: [[0.24, 0.44]] } },
};

/** Sign, by its English text: the scenes on it, and what is written under each. */
const LESSONS = {
  '{move} to walk, {jump} to jump': [[['move'], 'walk', () => t('Walk')], [['jump'], 'hop', () => t('Jump. Hold to go higher')]],
  'Press into a wall and jump off it': [[['jump'], 'wall']],
  'The way on opens when the song is whole': [[[], 'song']],
  '{shift} to be small. {shift} again to be big': [[['shift'], 'size', () => t('Small fits where big doesn’t')]],
  'Small jumps further': [[['jump'], 'far']],
  'In mid-air, {shift} throws your shell away': [[['jump', 'shift'], 'shed', () => t('Throw your shell away in mid-air')]],
  'Steer nowhere to go straight up': [[['jump', 'shift'], 'up']],
  // There is a ceiling over this one, so it is only the buttons.
  'Land. Grow. Jump. Shed.': [[['shift'], null, () => t('Grow')], [['jump'], null, () => t('Jump')], [['shift'], null, () => t('Shed')]],
  'Small in the air? {shift} brings the shell down hard': [[['shift'], 'slam', () => t('Small in the air? Come down hard')]],
  'Jump the instant a slam lands': [[['shift', 'jump'], 'bounce']],
};

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A button as it looks to whoever has to find it: a key, or one of the big ones on the glass. */
export function keycap(what, names) {
  const k = document.createElement('kbd'), pads = names.pads && { move: ['LEFT', 'RIGHT'], jump: ['JUMP'], shift: ['SHIFT'] }[what];
  if (!pads) { k.textContent = t(names[what] || what); return k; }
  k.className = 'padcap';
  k.append(...pads.map((bit) => document.querySelector(`#touch [data-bit="${bit}"] svg`).cloneNode(true)));
  return k;
}

/** The buttons going down in time with the picture. */
const press = (spans) => {
  const up = { transform: 'none', filter: 'none' }, dn = { transform: 'translateY(0.16em)', filter: 'brightness(0.86) sepia(0.6) saturate(3)' };
  return [{ offset: 0, ...up }, ...spans.flatMap(([a, b]) => [{ offset: Math.max(a - 0.005, 0.001), ...up }, { offset: a + 0.015, ...dn }, { offset: b, ...dn }, { offset: Math.min(b + 0.02, 0.999), ...up }]), { offset: 1, ...up }];
};

/**
 * @param {string} text the sign, in English @param {object} names of the buttons
 * @param {boolean} known this level has been finished before, so the picture will do
 * @returns {{nodes:Node[], keys:string[], run:(on:boolean) => void}|null}
 */
export function lesson(text, names, known) {
  const scenes = LESSONS[text];
  if (!scenes) return null;
  const plays = [];
  const nodes = scenes.map(([keys, act, say = () => t(text)]) => {
    const { ms, art, move, down } = ACTS[act] || { move: {}, down: {} }, fig = document.createElement('figure'), pics = document.createElement('div');
    const caps = keys.map((k) => keycap(k, names));
    if (art) pics.innerHTML = `<svg viewBox="0 0 ${W} ${H}">${art}</svg>`;
    if (caps.length) { const row = document.createElement('span'); row.append(...caps); pics.prepend(row); }
    fig.append(pics);
    if (!known || !art) { const c = document.createElement('figcaption'); c.textContent = say(); fig.append(c); }
    const calm = still();
    const play = (el, frames) => { const a = el.animate(frames, { duration: ms, iterations: Infinity }); a.pause(); if (calm) a.currentTime = ms * 0.35; plays.push(a); };
    for (const [name, frames] of Object.entries(move)) play(pics.querySelector(`[data-part="${name}"]`), frames);
    if (!calm) keys.forEach((k, i) => { if (down[k]) play(caps[i], press(down[k])); });
    return fig;
  });
  return { nodes, keys: known ? [] : scenes.flatMap(([keys]) => keys), run: (on) => { if (!still()) for (const a of plays) if (on) a.play(); else a.pause(); } };
}

/** On a phone the big button itself shines too, until it has been tried. */
const BITS = { move: ['LEFT', 'RIGHT'], jump: ['JUMP'], shift: ['SHIFT'] };
let about = null, tried = new Set();
export function shine(l) {
  if (l !== about) { about = l; tried = new Set(); }
  const want = l ? l.lesson.keys.flatMap((k) => BITS[k]) : [];
  for (const el of document.querySelectorAll('#touch [data-bit]')) {
    if (el.classList.contains('held')) tried.add(el.dataset.bit);
    el.classList.toggle('shine', want.includes(el.dataset.bit) && !tried.has(el.dataset.bit));
  }
}
