/** Start-up, screens, and the wires between the game and the page. */
import { Renderer } from './render/renderer.js';
import { Stage } from './render/stage.js';
import { COATS } from './render/cubby.js';
import { Input } from './core/input.js';
import { Save, clock } from './core/save.js';
import { t, setLanguage, preferred } from './core/i18n.js';
import { Audio } from './audio/audio.js';
import { Game } from './game.js';
import { LEVELS, WORLDS } from './levels/index.js';
import { PARS } from './levels/pars.js';

const $ = (q) => document.querySelector(q);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

const ICON = {
  note: '<svg viewBox="0 0 16 16"><path d="M6 2l7-1v3L8.5 4.7V12a2.8 2.3 0 1 1-2.5-2.3z"/></svg>',
  grace: '<svg viewBox="0 0 16 16"><path d="M8 0l2.2 5.8L16 8l-5.8 2.2L8 16l-2.2-5.8L0 8l5.8-2.2z"/></svg>',
  clock: '<svg viewBox="0 0 16 16"><path fill-rule="evenodd" d="M3 1h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2zm4 2.5v5.3l3.8 2.2.9-1.5L9 7.9V3.5z"/></svg>',
  clean: '<svg viewBox="0 0 16 16"><path d="M8 14.5L1.8 8.3a3.9 3.9 0 0 1 5.5-5.5l.7.7.7-.7a3.9 3.9 0 0 1 5.5 5.5z"/></svg>',
};

const save = new Save();
const language = () => save.settings.lang || preferred();
setLanguage(language());
let renderer;
try { renderer = new Renderer($('#view')); } catch (err) {
  console.error(err);
  $('#s-sorry').hidden = false;
  throw err;
}
const input = new Input();
const audio = new Audio({ music: save.settings.music, sfx: save.settings.sfx });
const stage = new Stage(renderer, $('#signs'));
const game = new Game({ stage, renderer, input, audio, save });

// ------------------------------------------------------------------ screens

const SCREENS = ['title', 'levels', 'pause', 'end', 'outfits', 'settings'];
let screen = null;
const trail = [];              // where Back goes

function show(name, { back = false } = {}) {
  if (!back && screen && screen !== name && name) trail.push(screen);
  if (!name || name === 'title') trail.length = 0;
  screen = name;
  for (const s of SCREENS) $(`#s-${s}`).hidden = s !== name;
  const playing = name === null;
  document.body.classList.toggle('on-title', name === 'title');
  $('#s-title').style.opacity = 1;
  $('#hud').hidden = !playing;
  $('#touch').hidden = !((playing || name === 'title') && input.device === 'touch');
  if (!playing) $('#card').hidden = true;
  $('#signs').style.visibility = playing ? '' : 'hidden';
  input.enabled = playing || name === 'title';
  input.release();
  document.activeElement?.blur?.();
  if (name === 'title') fillTitle();
  if (name === 'levels') fillLevels();
  if (name === 'outfits') fillOutfits();
  if (name === 'settings') { disarm(); fillSettings(); }
  if (name && name !== 'title') $(`#s-${name} .go, #s-${name} button:not(:disabled)`)?.focus({ focusVisible: false });
}

function back() {
  const to = trail.pop() || 'title';
  if (to === 'title' && game.mode !== 'title') { goTitle(); return; }
  show(to, { back: true });
}

/** Close on Cubby, change the scene, open on Cubby. */
let wiping = false;
function wipe(change) {
  if (wiping) return;
  wiping = true;
  const w = $('#wipe');
  const aim = () => {
    const [x, y] = renderer.project(game.world.s.x, game.world.s.y);
    if (Number.isFinite(x + y)) { w.style.setProperty('--x', `${x}px`); w.style.setProperty('--y', `${y}px`); }
  };
  aim();
  w.className = 'out';
  setTimeout(() => {
    change();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      aim();
      w.className = 'in';
      wiping = false;
    }));
  }, 250);
}

function goTitle() { wipe(() => { game.title(save.cleared > 0); show('title'); }); }

function play(index) {
  wipe(() => { walkedIn = false; game.load(index); show(null); });
}

// -------------------------------------------------------------------- title

/** The first level that is open and not yet done. */
const nextIndex = () => {
  const i = LEVELS.findIndex((L, k) => !save.level(L.id) && save.isOpen(k, LEVELS));
  return i < 0 ? 0 : i;
};

function fillTitle() {
  const i = nextIndex(), fresh = save.cleared === 0, all = save.cleared >= LEVELS.length;
  $('#play-label').textContent = t(fresh || all ? 'Play' : 'Continue');
  $('#play-note').textContent = fresh || all ? '' : `${LEVELS[i].id} ${t(LEVELS[i].title)}`;
}

// ------------------------------------------------------------- level select

const BANDS = [
  { sky: ['#57b0ea', '#a9def3', '#ffe9c9'], top: '#46c48c', earth: '#e8937f' },
  { sky: ['#1f7fdc', '#5fb6ef', '#dff3ff'], top: '#e4573f', earth: '#c98f63', word: '#ffffff' },
  { sky: ['#4b3f8f', '#d9688a', '#ffc58a'], top: '#f6c653', earth: '#c0542f', word: '#ffffff' },
  { sky: ['#070b2c', '#1f2168', '#5b3a8c'], top: '#2fbfa9', earth: '#4c4fa3', word: '#ffffff' },
  { sky: ['#17131f', '#241d33', '#3a2d50'], top: '#e6def5', earth: '#8f6bff', word: '#ffffff' },
  { sky: ['#5a1433', '#8f1d3a', '#c4485a'], top: '#f0b429', earth: '#7c1733', word: '#ffffff' },
];

function marksOf(level) {
  const rec = save.level(level.id);
  return [
    ['--note', rec?.time != null && PARS[level.id] && rec.time <= PARS[level.id].par],
    ['--grace', !!rec?.grace],
    ['--gate', !!rec?.clean],
  ];
}

function fillLevels() {
  const host = $('#bands');
  host.replaceChildren();
  let marks = 0;
  WORLDS.forEach((world, w) => {
    const b = BANDS[w], open = save.isOpen(world.first, LEVELS);
    const band = el('div', { className: `band${open ? '' : ' shut'}` });
    b.sky.forEach((c, i) => band.style.setProperty(`--s${i}`, c));
    band.style.setProperty('--top', b.top);
    band.style.setProperty('--earth', b.earth);
    if (b.word && open) band.style.setProperty('--word', b.word);
    band.append(el('div', {}, el('h3', { textContent: t(world.name) }), el('p', { textContent: open ? t(world.note) : t('Finish {id} to open', { id: LEVELS[world.first - 1].id }) })));
    const tiles = el('div', { className: 'tiles' });
    world.levels.forEach((_, i) => {
      const index = world.first + i, L = LEVELS[index], rec = save.level(L.id), can = save.isOpen(index, LEVELS);
      const tile = el('button', { className: `tile${can ? ' open' : ''}${rec ? ' done' : ''}${L.boss ? ' boss' : ''}`, disabled: !can });
      const cube = el('span', { className: 'cube' }, L.boss ? el('span', { className: 'eyes' }) : el('b', { textContent: i + 1 }));
      const wrap = el('span', { className: 'wrap' }, cube);
      if (rec) {
        const pips = el('span', { className: 'pips' });
        for (const [c, on] of marksOf(L)) { const p = el('i', { className: on ? 'on' : '' }); p.style.setProperty('--c', `var(${c})`); pips.append(p); if (on) marks++; }
        wrap.append(pips);
      }
      const level = `${L.id} ${t(L.title)}`;
      tile.append(el('span', { className: 'name', textContent: can ? t(L.title) : '' }), wrap);
      tile.setAttribute('aria-label', !can ? t('{level}, locked', { level: L.id }) : rec ? t('{level}, best {time}', { level, time: clock(rec.time) }) : level);
      if (rec?.time != null) tile.title = t('Best {time}, par {par}', { time: clock(rec.time), par: clock(PARS[L.id]?.par) });
      tile.onclick = () => { audio.ui('go'); play(index); };
      if (index === nextIndex()) tile.dataset.next = '';
      tiles.append(tile);
    });
    band.append(tiles);
    host.append(band);
  });
  $('#map-note').textContent = t('{a} of {b} songs whole, {c} of {d} marks', { a: save.cleared, b: LEVELS.length, c: marks, d: LEVELS.length * 3 });
  requestAnimationFrame(() => { const n = host.querySelector('[data-next]'); n?.focus({ preventScroll: true }); n?.scrollIntoView({ block: 'nearest' }); });
}

// ----------------------------------------------------------------- outfits

function portrait(c) {
  const ears = c.ears || c.body;
  return c.plain
    ? `<svg viewBox="0 0 32 32"><rect x="3" y="4" width="26" height="26" rx="4" fill="${c.body}"/><g fill="#101528"><rect x="9" y="12" width="4.5" height="4.5" rx="1"/><rect x="18.5" y="12" width="4.5" height="4.5" rx="1"/></g></svg>`
    : `<svg viewBox="0 0 32 32"><g fill="${ears}"><rect x="3" y="2" width="9" height="9" rx="3"/><rect x="20" y="2" width="9" height="9" rx="3"/></g><rect x="3" y="6" width="26" height="24" rx="6" fill="${c.body}"/><rect x="9.5" y="20" width="13" height="8" rx="3" fill="${c.belly}"/><g fill="#101528"><rect x="9.5" y="12" width="4" height="6" rx="1.6"/><rect x="18.5" y="12" width="4" height="6" rx="1.6"/></g><g fill="#fff"><rect x="11.5" y="13" width="1.5" height="1.5"/><rect x="20.5" y="13" width="1.5" height="1.5"/></g></svg>`;
}

function fillOutfits() {
  const have = save.graces;
  $('#outfit-note').textContent = t('Every level hides one pink grace note. You have found {a} of {b}.', { a: have, b: LEVELS.length });
  $('#coats').replaceChildren(...COATS.map((c) => {
    const ok = have >= c.need;
    const b = el('button', { className: 'coat', disabled: !ok });
    b.innerHTML = portrait(c);
    b.append(el('span', { textContent: t(c.name) }), el('small', { textContent: ok ? '' : t('{n} grace notes', { n: c.need }) }));
    b.setAttribute('aria-pressed', save.coat === c.id);
    b.onclick = () => { save.coat = c.id; stage.setCoat(c.id); audio.ui('go'); fillOutfits(); [...$('#coats').children][COATS.indexOf(c)].focus(); };
    return b;
  }));
}

// ---------------------------------------------------------------- settings

/** Change language on the spot, signs and speech bubbles included. */
function speak(lang) {
  save.set('lang', lang);
  setLanguage(lang);
  disarm();
  stage.relabel();
  $('#pause-name').textContent = game.meta === LEVELS[game.index] ? `${game.meta.id} ${t(game.meta.title)}` : '';
}

const calmDefault = matchMedia('(prefers-reduced-motion: reduce)').matches;

function applySettings() {
  const s = save.settings;
  stage.calm = s.calm ?? calmDefault;
  stage.shakeOn = s.shake;
  if (s.high === true) { renderer.quality = 1; renderer.scale = 1; }
  audio.setLevels(s);
}

function fillSettings() {
  const f = $('#options'), s = save.settings;
  f.lang.value = language(); f.music.value = s.music; f.sfx.value = s.sfx; f.speed.value = String(s.speed);
  f.ghost.checked = s.ghost; f.shake.checked = s.shake; f.calm.checked = s.calm ?? calmDefault; f.high.checked = s.high === true;
}
$('#options').addEventListener('input', (e) => {
  const { name, type, checked, value } = e.target;
  if (name === 'lang') { speak(value); return; }
  save.set(name, type === 'checkbox' ? checked : Number(value));
  applySettings();
  if (name === 'sfx') audio.ui('move');
});
$('#options').addEventListener('submit', (e) => e.preventDefault());

let muted = null;
function mute() {
  if (muted) { save.set('music', muted[0]); save.set('sfx', muted[1]); muted = null; }
  else { muted = [save.settings.music, save.settings.sfx]; save.set('music', 0); save.set('sfx', 0); }
  applySettings();
  if (screen === 'settings') fillSettings();
}

// --------------------------------------------------------------------- HUD

function fillSlots() {
  const w = game.world, n = w.notesTotal, host = $('#slots');
  if (host.childElementCount !== n + w.level.graces.length || host.dataset.id !== game.meta.id) {
    host.dataset.id = game.meta.id;
    host.replaceChildren(
      ...Array.from({ length: n }, () => el('i', { innerHTML: ICON.note })),
      ...w.level.graces.map(() => el('i', { className: 'grace', innerHTML: ICON.grace })));
  }
  [...host.children].forEach((k, i) => k.classList.toggle('got', i < n ? i < w.notesTaken : !!w.s.graces));
  host.setAttribute('aria-label', t('{a} of {b} notes', { a: w.notesTaken, b: n }));
}

function card() {
  const c = $('#card');
  c.hidden = true;
  void c.offsetWidth;
  c.querySelector('.num').textContent = game.meta.id;
  c.querySelector('.name').textContent = t(game.meta.title);
  c.hidden = false;
}

let walkedIn = false;            // the card waits for the start line when Cubby is on foot
game.first = nextIndex;
game.on.level = () => {
  if (game.mode !== 'play') return;
  fillSlots();
  if (walkedIn) $('#card').hidden = true; else card();
};
game.on.begin = () => { if (walkedIn) card(); walkedIn = false; };
game.on.note = () => { if (game.mode === 'play') fillSlots(); };
let shown = '';
game.on.frame = () => {
  if (screen === 'title') {
    // Run off the end of the name and the menu lets you go.
    const x = game.world.s.x, o = Math.min(1, Math.max(0, 1 - (x - 41) / 7));
    $('#s-title').style.opacity = o;
    return;
  }
  if (screen !== null || game.mode !== 'play') return;
  const now = clock(game.world.time).slice(0, -1);
  if (now !== shown) { $('#clock').textContent = now; shown = now; }
};

// ----------------------------------------------------------------- results

game.on.through = (g, r) => {
  walkedIn = true;
  if (!r) { show(null); return; }
  // How it went, hung over the road to be read on the way past.
  stage.post(12.5, game.world.level.entry.y + 5.6, results(r));
};

game.on.end = (g, r) => {
  fillSlots();
  setTimeout(() => { if (game.mode === 'won' && screen === null) { fillEnd(r); show('end'); } }, 4200);
};

function mark(icon, colour, got, title, line) {
  const li = el('li', { className: got ? 'got' : '' }, el('i', { innerHTML: ICON[icon] }), el('span', {}, el('b', { textContent: title }), line ? ` ${line}` : ''));
  li.style.setProperty('--c', `var(${colour})`);
  return li;
}

function results(r) {
  let line = '';
  if (r.assisted) line = t('Played slowed down, so the time isn’t kept');
  else if (r.news.best && r.news.was != null) line = t('{n} s faster than your best', { n: (r.news.was - r.time).toFixed(2) });
  const coat = r.news.grace && COATS.find((c) => c.need === save.graces);
  if (coat) line = t('New outfit: {name}', { name: t(coat.name) });
  return el('div', { className: 'result' },
    el('strong', { textContent: t(r.meta.title) }),
    el('ul', {},
      mark('clock', '--note', r.par != null && r.time <= r.par && !r.assisted, clock(r.time), t('par {time}', { time: clock(r.par) })),
      mark('grace', '--grace', r.grace, t(r.grace ? 'Grace note' : 'Grace note missed')),
      mark('clean', '--gate', r.deaths === 0, r.deaths === 0 ? t('No deaths') : t(r.deaths === 1 ? '{n} death' : '{n} deaths', { n: r.deaths }))),
    ...(line ? [el('p', { textContent: line })] : []));
}

function fillEnd() {
  const total = LEVELS.reduce((sum, L) => sum + (save.level(L.id)?.time || 0), 0);
  $('#end-line').textContent = t('{n} levels, and your best runs add up to {time}.', { n: LEVELS.length, time: clock(total) });
  const left = LEVELS.length - save.graces;
  $('#end-more').textContent = left > 0 ? t(left === 1 ? '{n} grace note is still out there.' : '{n} grace notes are still out there.', { n: left }) : t('You found every grace note, too.');
}

// ----------------------------------------------------------------- actions

function restart() { walkedIn = false; game.restart(); }

const ACTIONS = {
  play() { if (save.cleared >= LEVELS.length) show('levels'); else play(nextIndex()); },
  levels() { show('levels'); },
  outfits() { show('outfits'); },
  settings() { show('settings'); },
  back() { audio.ui('back'); back(); },
  pause() { if (game.pause()) { $('#pause-name').textContent = `${game.meta.id} ${t(game.meta.title)}`; show('pause'); } },
  resume() { show(null); game.resume(); },
  restart() { restart(); show(null); },
  title() { goTitle(); },
  wipe() {
    const b = $('[data-do="wipe"]');
    if (!erasing) {
      b.textContent = t('Press again to erase every level, time and outfit');
      erasing = setTimeout(disarm, 4000);
      return;
    }
    disarm();
    b.textContent = t('Progress erased');
    save.wipe();
    stage.setCoat(save.coat);
    fillSettings();
  },
};

/** Erasing takes two presses, close together. */
let erasing = 0;
function disarm() {
  clearTimeout(erasing);
  erasing = 0;
  $('[data-do="wipe"]').textContent = t('Erase progress');
}

document.addEventListener('pointerdown', () => audio.unlock());
input.onAny = () => audio.unlock();
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (!b) return;
  if (!['back'].includes(b.dataset.do)) audio.ui('go');
  ACTIONS[b.dataset.do]();
});

// ------------------------------------------------- keyboard and pad in menus

function steer(dx, dy) {
  const root = $(`#s-${screen}`);
  if (!root) return;
  const all = [...root.querySelectorAll('button, a, input, select')].filter((n) => !n.disabled && n.offsetParent);
  const cur = document.activeElement;
  if (!all.includes(cur)) { (root.querySelector('.go') || all[0])?.focus(); return; }
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, score = Infinity;
  for (const n of all) {
    if (n === cur) continue;
    const b = n.getBoundingClientRect(), x = b.left + b.width / 2 - ax, y = b.top + b.height / 2 - ay;
    const along = x * dx + y * dy, across = Math.abs(x * dy) + Math.abs(y * dx);
    if (along < 6) continue;
    const k = along + across * 2.5;
    if (k < score) { score = k; best = n; }
  }
  if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); audio.ui('move'); }
}

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === 'KeyM' && !e.repeat) { mute(); return; }
  if (screen === null) {
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) ACTIONS.pause();
    else if (e.code === 'KeyR' && !e.repeat && game.mode === 'play') restart();
    return;
  }
  if (e.code === 'Escape' && !e.repeat) {
    if (screen === 'pause') ACTIONS.resume();
    else if (screen !== 'title') ACTIONS.back();
    return;
  }
  if (screen === 'title') {
    if (e.code === 'Enter' && document.activeElement === document.body) ACTIONS.play();
    return;
  }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
  if (!dir) return;
  const kind = document.activeElement?.type;
  if (dir[0] && (kind === 'range' || kind === 'select-one')) return;
  e.preventDefault();
  steer(...dir);
});

input.onPad = (b) => {
  if (screen === null) { if (b & 4) ACTIONS.pause(); return; }
  if (screen === 'title') { if (b & 4) ACTIONS.play(); return; }
  if (b & 8) steer(0, -1);
  if (b & 16) steer(0, 1);
  if (b & 32) steer(-1, 0);
  if (b & 64) steer(1, 0);
  if (b & 1) document.activeElement?.click?.();
  if (b & 2) { if (screen === 'pause') ACTIONS.resume(); else ACTIONS.back(); }
  if (b & 4 && screen === 'pause') ACTIONS.resume();
};

stage.onTalk = (voice, n) => audio.chatter(voice, n);
input.onDevice = (d) => {
  document.body.classList.toggle('touch', d === 'touch');
  $('#touch').hidden = !((screen === null || screen === 'title') && d === 'touch');
  stage.relabel(input.names);
};

document.addEventListener('visibilitychange', () => { if (document.hidden && screen === null) ACTIONS.pause(); });

// ---------------------------------------------------------------- start up

input.attachTouch($('#touch'));
document.body.classList.toggle('touch', input.device === 'touch');
stage.names = input.names;
stage.setCoat(save.coat);
applySettings();
game.title(save.cleared > 0);
show('title');
if (!new URLSearchParams(location.search).has('manual')) game.start();

// For the tests, and for anyone curious.
window.cubby = { game, stage, renderer, input, audio, save, show, LEVELS };
