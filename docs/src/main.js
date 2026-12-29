/** Start-up, screens, and the wires between the game and the page. */
import { Renderer } from './render/renderer.js';
import { Stage } from './render/stage.js';
import { COATS } from './render/cubby.js';
import { Input } from './core/input.js';
import { Save, clock } from './core/save.js';
import { t, setLanguage, preferred } from './core/i18n.js';
import { Audio } from './audio/audio.js';
import { Game, friendOf, friendTime } from './game.js';
import { LEVELS, WORLDS } from './levels/index.js';
import { PARS } from './levels/pars.js';
import { ROPES, ROPE_AT } from './levels/ropes.js';
import { KNOT_AT, getKnot } from './levels/knot.js';
import { dateOf, dayOf, getDaily } from './levels/daily.js';
import { MADE_AT, posted, unpack } from './levels/workshop.js';
import { Scrapbook } from './core/stickers.js';
import { $, el, guest, hand, here, home, ICON } from './ui/dom.js';
import { bars, cubs, glyph, outline, sign } from './ui/icons.js';
import { Clips, handFile } from './core/clip.js';
import { HOUSE, address, facts, formFor, listen, titleFor } from './ui/report.js';
import { icon as cartoon } from './render/emotes.js';
import { file as asFile, merge, readFile, readLink, wrap } from './core/carry.js';
import { packDare, unpackDare } from './levels/dare.js';
import { SKIES } from './ui/draw.js';
import { Workshop } from './ui/workshop.js';
import { Gallery } from './ui/gallery.js';
import { PortalDesk } from './ui/portal.js';
import { BandRoom, Camera, fillScrapbook, stickerCount } from './ui/extras.js';
import { Doors } from './core/doors.js';
import { Doorway } from './ui/doors.js';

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
const book = new Scrapbook(save, (s) => toast(t('New in your scrapbook: {name}', { name: t(s.name) })));
const band = new BandRoom({ game, audio, save });
const doors = new Doors(save), doorway = new Doorway({ doors, audio, go: (id) => meet(id) });
const camera = new Camera({ game, stage, canvas: renderer.canvas, title: () => game.meta.id });
// ?relay=ws://… is for the tests, and for playing on a network of your own.
const relay = new URLSearchParams(location.search).get('relay');
const portals = new PortalDesk({ game, save, stage, audio, toast: (s) => toast(s), enter: (open) => enter(open), relays: relay ? [relay] : undefined, known: () => doors.open('together') });
const workshop = new Workshop({ save, show, ui: (k) => audio.ui(k), play: (data, level) => enter(() => game.open(data, level, 'made')) });
const gallery = new Gallery({ save, toast: (s, ms) => toast(s, ms), ui: (k) => audio.ui(k), open: (level, friend) => { if (friend) callInto(level); else enter(() => portals.know(level).go(0)); }, draft: () => workshop.draft });

// ------------------------------------------------------------------ screens

const SCREENS = ['title', 'levels', 'rope', 'pause', 'report', 'invite', 'carry', 'dare', 'clip', 'end', 'done', 'post', 'extras', 'outfits', 'scrapbook', 'band', 'workshop', 'gallery', 'submit', 'editor', 'photo', 'settings'];
/** What each screen needs doing as it opens, and as it closes. */
const OPEN = {
  title: fillTitle, levels: fillLevels, rope: fillRope, outfits: fillOutfits, settings() { disarm(); fillSettings(); pocket(); }, pause: fillPause, carry: fillCarry, report: fillReport,
  extras() { $('#sticker-count').textContent = stickerCount(save); }, scrapbook() { fillScrapbook(save); },
  band() { band.enter(); }, photo() { camera.enter(); }, workshop() { workshop.shelf(); }, gallery() { gallery.enter(); }, submit() { gallery.offer(); },
  clip() { const v = $('#clip-video'); v.src = clip.url; v.currentTime = 0; v.play().catch(() => {}); }, end() { $('#end-dare').hidden = !boast(); },
};
const CLOSE = { clip() { $('#clip-video').pause(); }, band() { band.leave(); }, photo() { camera.leave(); }, gallery() { gallery.leave(); } };
let screen = null;
const trail = [];              // where Back goes

function show(name, { back = false } = {}) {
  if (!back && screen && screen !== name && name) trail.push(screen);
  if (!name || name === 'title') trail.length = 0;
  if (screen !== name) CLOSE[screen]?.();
  screen = name;
  for (const s of SCREENS) $(`#s-${s}`).hidden = s !== name;
  const playing = name === null;
  document.body.classList.toggle('on-title', name === 'title');
  $('#s-title').style.opacity = 1;
  $('#hud').hidden = !playing;
  $('#company').style.visibility = $('#emotes').style.visibility = playing ? '' : 'hidden';
  $('#touch').hidden = !((playing || name === 'title') && input.device === 'touch');
  if (!playing) $('#card').hidden = true;
  $('#signs').style.visibility = playing ? '' : 'hidden';
  if (!playing) doorway.hush();
  doorway.fit();
  input.enabled = playing || name === 'title';
  input.release();
  document.activeElement?.blur?.();
  OPEN[name]?.();
  if (name) caption($(`#s-${name} .cubes .go:not([hidden]), #s-${name} .cubes .key:not([hidden]), #s-${name} nav .key:not([hidden])`));
  if (name === 'title') { const last = doorway.welcome(); if (last) caption(last); }
  if (name && name !== 'title' && name !== 'editor') $(`#s-${name} .go, #s-${name} button:not(:disabled)`)?.focus({ focusVisible: false });
}

/** Cubes have no words on them. The name of the one you are on is said once, underneath. */
function caption(node) {
  const key = node?.closest?.('.key'), cap = key?.closest('.screen')?.querySelector('.cap');
  if (cap) cap.textContent = key.getAttribute('aria-label');
}
for (const kind of ['pointerover', 'pointerdown', 'focusin']) document.addEventListener(kind, (e) => caption(e.target));

function back() {
  const to = trail.pop() || 'title';
  if (to === 'title' && game.mode !== 'title') { goTitle(); return; }
  show(to, { back: true });
}

/** Close on Cubby, change the scene, open on Cubby. False if that is already going on. */
let wiping = false;
function wipe(change) {
  if (wiping) return false;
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
  return true;
}

function goTitle() { wipe(() => { game.title(save.cleared > 0); show('title'); }); }

/** Into a level, whichever kind it is. */
function enter(open) { return wipe(() => { walkedIn = false; open(); show(null); }); }
function play(index) { enter(() => { game.run = null; game.load(index); }); }

let hush = 0;
function toast(text, ms = 3600) {
  const b = $('#toast');
  b.textContent = text;
  b.hidden = false;
  clearTimeout(hush);
  hush = setTimeout(() => { b.hidden = true; }, ms);
}

/** What a level is called. A daily song's name is two words, each with its own translation. */
const nameOf = (meta) => (meta.words ? meta.words.map((w) => t(w)).join(' ') : t(meta.title));
const dateText = (day, opt = { day: 'numeric', month: 'long' }) => dateOf(day).toLocaleDateString(language(), { ...opt, timeZone: 'UTC' });
const labelOf = (meta) => (meta.day ? dateText(meta.day, { day: 'numeric', month: 'short' }) : meta.nthRope >= 0 ? String(meta.nthRope + 1) : LEVELS.includes(meta) ? meta.id : '');

// -------------------------------------------------------------------- title

/** The first level that is open and not yet done. */
const nextIndex = () => {
  const i = LEVELS.findIndex((L, k) => !save.level(L.id) && save.isOpen(k, LEVELS));
  return i < 0 ? 0 : i;
};

function fillTitle() {
  const i = nextIndex(), fresh = save.cleared === 0, all = save.cleared >= LEVELS.length;
  $('#play').setAttribute('aria-label', t(fresh || all ? 'Play' : 'Continue'));
  $('#play-note').textContent = fresh || all ? '' : `${LEVELS[i].id} ${t(LEVELS[i].title)}`;
  const day = dayOf(), done = save.data.daily.log[day], n = save.streak(day);
  // Whoever has been on a rope before hears that there is a new one.
  const k = save.knots(day), knot = save.knot(day), best = knot && TEAMS.map((n) => knot[n]).find(Boolean);
  $('#knot-note').textContent = best ? clock(best) : k > 1 ? t('{n} days in a row', { n: k }) : save.rope(ROPES[0].id) && !knot ? dateText(day) : '';
  $('#daily-note').textContent = done?.best != null ? clock(done.best) : n > 1 ? t('{n} days in a row', { n }) : dateText(day);
}

// ------------------------------------------------------------- level select

const BANDS = [
  { top: '#46c48c', earth: '#e8937f' },
  { top: '#e4573f', earth: '#c98f63', word: '#ffffff' },
  { top: '#f6c653', earth: '#c0542f', word: '#ffffff' },
  { top: '#2fbfa9', earth: '#4c4fa3', word: '#ffffff' },
  { top: '#e6def5', earth: '#8f6bff', word: '#ffffff' },
  { top: '#f0b429', earth: '#7c1733', word: '#ffffff' },
];

function marksOf(level) {
  const rec = save.level(level.id);
  return [
    ['--note', rec?.time != null && PARS[level.id] && rec.time <= PARS[level.id].par],
    ['--grace', !!rec?.grace],
    ['--gate', !!rec?.clean],
    // Nothing says this one exists until you have it.
    ...(rec?.friend ? [['--friend', true]] : []),
  ];
}

/** Several levels against one clock. */
function runButton(id, from, to, label, short = label) {
  const best = save.data.runs[id];
  const b = el('button', { className: 'runit', title: label, innerHTML: glyph('flag') }, ...(short ? [short] : []), ...(best ? [el('small', { textContent: clock(best.time) })] : []));
  b.setAttribute('aria-label', best ? `${label}, ${clock(best.time)}` : label);
  b.onclick = () => { audio.ui('go'); enter(() => { game.race(id, from, to); $('#split').textContent = ''; }); };
  return b;
}

/** Whose times the map shows: names for 0, or the best of 1, 2, 3 or 4. */
let mapFor = 0;
function fillTeams() {
  const some = Object.keys(save.data.teams).some((id) => LEVELS.some((L) => L.id === id));
  if (!some) mapFor = 0;
  $('#map-teams').hidden = !some;
  $('#map-teams').replaceChildren(...[1, 2, 3, 4].map((n) => {
    const b = el('button', {}, ...Array.from({ length: n }, () => el('i')));
    b.setAttribute('aria-pressed', String(mapFor === n));
    b.setAttribute('aria-label', t(['Your own times', 'Times for two', 'Times for three', 'Times for four'][n - 1]));
    b.onclick = () => { mapFor = mapFor === n ? 0 : n; audio.ui('move'); const at = $('#bands').scrollTop; fillLevels(true); $('#bands').scrollTop = at; $('#map-teams').children[n - 1].focus(); };
    return b;
  }));
}
const mapTime = (id) => (mapFor === 1 ? save.level(id)?.time : save.team(id, mapFor));

function fillLevels(still = false) {
  fillTeams();
  const host = $('#bands');
  host.replaceChildren();
  let marks = 0;
  WORLDS.forEach((world, w) => {
    const b = BANDS[w], open = save.isOpen(world.first, LEVELS);
    const band = el('div', { className: `band${open ? '' : ' shut'}` });
    SKIES[w].forEach((c, i) => band.style.setProperty(`--s${i}`, c));
    band.style.setProperty('--top', b.top);
    band.style.setProperty('--earth', b.earth);
    if (b.word && open) band.style.setProperty('--word', b.word);
    const name = el('h3', { textContent: t(world.name) });
    const about = el('div', {}, name, el('p', { textContent: open ? t(world.note) : t('Finish {id} to open', { id: LEVELS[world.first - 1].id }) }));
    const last = world.first + world.levels.length - 1;
    if (LEVELS.slice(world.first, last + 1).every((L) => save.level(L.id))) name.append(runButton(`w${w + 1}`, world.first, last, t('Run the whole world'), ''));
    band.append(about);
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
      tile.append(el('span', { className: 'name', textContent: !can ? '' : mapFor ? clock(mapTime(L.id)) : t(L.title) }), wrap);
      tile.setAttribute('aria-label', !can ? t('{level}, locked', { level: L.id }) : rec ? t('{level}, best {time}', { level, time: clock(rec.time) }) : level);
      if (rec?.time != null) tile.title = t('Best {time}, par {par}', { time: clock(rec.time), par: clock(PARS[L.id]?.par) });
      tile.onclick = () => { audio.ui('go'); play(index); };
      if (index === nextIndex()) tile.dataset.next = '';
      tiles.append(tile);
    });
    band.append(tiles);
    host.append(band);
  });
  if (save.cleared >= LEVELS.length) host.append(el('div', { className: 'band all' }, runButton('all', 0, LEVELS.length - 1, t('Run the whole song, start to finish'))));
  $('#map-note').innerHTML = `${glyph('music')}${save.cleared}/${LEVELS.length}<span></span>${glyph('star')}${marks}`;
  $('#map-note').setAttribute('aria-label', t('{a} of {b} songs whole, {c} marks', { a: save.cleared, b: LEVELS.length, c: marks }));
  $('#map-note').setAttribute('role', 'img');
  requestAnimationFrame(() => { const n = host.querySelector('[data-next]'); if (still) return; n?.focus({ preventScroll: true }); n?.scrollIntoView({ block: 'nearest' }); });
}

// ------------------------------------------------------------ tied together

/** The level picked, -1 for the one of the day, and whether there is anybody to go there with. */
let ropeAt = null;
const company = () => !!game.net?.friends.size;
const nextRope = () => { const i = ROPES.findIndex((L, k) => !save.rope(L.id) && save.ropeOpen(k, ROPES)); return i < 0 ? 0 : i; };

/** The one of the day is for whoever has learnt the ropes, and has not been there today. */
const firstRope = () => (save.rope(ROPES[2].id) && !save.knot(dayOf()) ? -1 : nextRope());

/** Today's: the date, and the last seven days, those finished lit. */
function fillKnot() {
  const day = dayOf(), b = $('#rope-today'), n = save.knots(day);
  b.replaceChildren(el('i', { innerHTML: glyph('today') }), el('b', { textContent: dateText(day) }),
    el('span', { className: 'week' }, ...Array.from({ length: 7 }, (_, i) => el('i', { className: `${save.knot(day - 6 + i) ? 'on' : ''}${i === 6 ? ' now' : ''}` }))));
  b.setAttribute('aria-label', [t('The rope of the day'), dateText(day), n > 1 && t('{n} days in a row', { n })].filter(Boolean).join(', '));
  b.onclick = () => chooseRope(-1);
}
function chooseRope(i) {
  ropeAt = i;
  // With somebody to go with, there is nothing left to ask.
  if (company()) { ACTIONS.tieup(); return; }
  audio.ui('move'); pickRope(); $('#rope-go').focus();
}

function fillRope() {
  ropeAt = game.roped && game.mode !== 'title' ? game.meta.nthRope : ropeAt ?? firstRope();
  fillKnot();
  $('#rope-tiles').replaceChildren(...ROPES.map((L, i) => {
    const can = save.ropeOpen(i, ROPES), rec = save.rope(L.id), b = BANDS[L.world];
    const tile = el('button', { className: `tile${can ? ' open' : ''}${rec ? ' done' : ''}${L.boss ? ' boss' : ''}`, disabled: !can }, el('span', { className: 'name', textContent: can ? t(L.title) : '' }), el('span', { className: 'wrap' }, el('span', { className: 'cube' }, L.boss ? el('span', { className: 'eyes' }) : el('b', { textContent: i + 1 }))));
    tile.style.setProperty('--top', b.top); tile.style.setProperty('--earth', b.earth);
    tile.setAttribute('aria-label', can ? `${i + 1} ${t(L.title)}` : t('{level}, locked', { level: i + 1 }));
    tile.onclick = () => chooseRope(i);
    return tile;
  }));
  const band = $('#rope-band .band');
  SKIES[1].forEach((c, k) => band.style.setProperty(`--s${k}`, c));
  pickRope();
  requestAnimationFrame(() => $('#rope-go').focus({ focusVisible: false }));
}

function pickRope() {
  const L = ropeAt < 0 ? getKnot(dayOf())[0] : ROPES[ropeAt], go = $('#rope-go'), alone = !company();
  $('#rope-today').setAttribute('aria-pressed', String(ropeAt < 0));
  [...$('#rope-tiles').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === ropeAt)));
  $('#rope-name').textContent = ropeAt < 0 ? nameOf(L) : `${ropeAt + 1} ${t(L.title)}`;
  $('#rope-line').textContent = t(alone ? 'A rope needs somebody at the other end. Ask a friend along: two to four of you fit' : 'Everybody is here. Off you go');
  $('#rope-times').innerHTML = TEAMS.filter((n) => save.team(L.id, n) !== null).map((n) => `<span>${cubs(n)}${clock(save.team(L.id, n))}</span>`).join('');
  go.innerHTML = glyph(alone ? 'invite' : 'play');
  go.setAttribute('aria-label', t(alone ? 'Invite a friend' : 'Play'));
  caption(go);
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
  fillPause();
}

function fillPause() {
  const { kind } = game;
  $('#pause-name').textContent = `${kind === 'song' ? `${game.meta.id} ` : ''}${nameOf(game.meta)}`;
  // Only on the road, before the next level has begun: there is nothing there to lose.
  $('#pause-watch').hidden = !(kind === 'song' && game.last?.tries.length && game.last.index === game.index - 1 && !game.world.s.started && !game.run);
  $('#pause-levels').hidden = kind !== 'song';
  $('#pause-rope').hidden = kind !== 'rope' && !company();
  $('#pause-workshop').hidden = kind !== 'made' && !game.meta.mine;
  $('#pause-line').hidden = !game.resting;
  $('#pause-dare').hidden = !boast();
  if (game.resting) fillLines();
  $('#pause-part').hidden = !portals.tied;
  $('#pause-invite').hidden = !portals.canInvite;
}

/** Who is here and how their line is, ours first. Behind it: they play on, and nothing can hurt us. */
let linesAt = 0;
function fillLines() {
  linesAt = performance.now();
  $('#pause-line').innerHTML = `${portals.lines().map((l) => `<span class="who">${cubs(1, [l.colour])}${bars(l.q)}<small>${l.ms === null ? '' : `${l.ms} ms`}</small></span>`).join('')}${glyph('play')}${glyph('shield')}`;
}

const calmDefault = matchMedia('(prefers-reduced-motion: reduce)').matches;

function applySettings() {
  const s = save.settings;
  stage.calm = s.calm ?? calmDefault;
  stage.shakeOn = s.shake;
  game.look();
  clips.on = s.clips && !s.light;
  audio.setLevels(s);
  input.rumbles = s.rumble;
  game.helping();
}

function fillSettings() {
  const f = $('#options'), s = save.settings;
  $('#open-all').hidden = doors.allOpen;
  f.lang.value = language(); f.music.value = s.music; f.sfx.value = s.sfx; f.speed.value = String(s.speed);
  f.ghost.value = s.ghost; f.rumble.checked = s.rumble; f.portals.checked = s.portals; f.clips.checked = s.clips; f.shells.checked = s.shells; f.safe.checked = s.safe; f.shake.checked = s.shake; f.calm.checked = s.calm ?? calmDefault; f.high.checked = s.high === true; f.light.checked = s.light;
}
$('#options').addEventListener('input', (e) => {
  const { name, type, checked, value } = e.target;
  if (name === 'lang') { speak(value); return; }
  save.set(name, type === 'checkbox' ? checked : name === 'ghost' ? value : Number(value));
  // They ask for opposite things.
  if (checked && (name === 'high' || name === 'light')) { save.set(name === 'high' ? 'light' : 'high', name === 'high' ? false : null); fillSettings(); }
  applySettings();
  if (name === 'sfx') audio.ui('move');
  if (name === 'rumble') input.rumble(0.8, 120);
  if (name === 'portals') portals.wake();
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
  const tries = game.last?.tries.length;
  c.querySelector('.num').textContent = game.mode === 'replay' ? t(tries === 1 ? '{n} try' : '{n} tries', { n: tries }) : labelOf(game.meta);
  c.querySelector('.name').textContent = nameOf(game.meta);
  c.hidden = false;
}

let walkedIn = false;            // the card waits for the start line when Cubby is on foot
game.first = nextIndex;
game.on.level = () => {
  doors.notice(game); doorway.fit();
  book.fresh();
  portals.wake();
  if (game.mode !== 'play') return;
  if (!game.run && !walkedIn) split(null);
  fillSlots();
  if (walkedIn) $('#card').hidden = true; else card();
};
game.on.begin = () => { news = line = null; if (walkedIn) card(); walkedIn = false; if (!game.run) split(null); };
game.on.note = () => { if (game.mode === 'play' || game.mode === 'replay') fillSlots(); };

/** The level has been rebuilt for however many there are now. */
game.on.party = (g, n) => {
  const b = $('#party');
  b.hidden = true;
  void b.offsetWidth;
  b.querySelector('b').textContent = t(['Solo', 'Duet', 'Trio', 'Quartet'][n - 1]);
  b.querySelector('span').innerHTML = cubs(n, [COATS.find((c) => c.id === save.coat)?.body, ...(g.net?.here() || []).map((f) => stage.coatOf(f).body)]);
  b.setAttribute('aria-label', `${b.querySelector('b').textContent}. ${n === 1 ? t('The level is all yours again') : t('The level makes room for {n}', { n })}`);
  b.hidden = false;
  $('#card').hidden = true;
  setTimeout(() => { b.hidden = true; }, 3300);
  input.rumble(1, 500);
};

/** The time we took together. It can come a moment after the board it belongs on. */
let news = null, line = null;
const TEAMS = [2, 3, 4];
game.on.team = (r) => { gallery.together(r, game.world.level); news = r; if (line?.id === r.id) teamLine(line.el); };
const teamText = (r) => t(['Time for two: {time}', 'Time for three: {time}', 'Time for four: {time}'][r.n - 2], { time: clock(r.time) }) + (r.was === null || !r.best ? '' : `, ${t('{n} s faster than your best', { n: (r.was - r.time).toFixed(2) })}`);
function teamLine(p) {
  p.className = 'bit'; p.innerHTML = cubs(news.n);
  p.append(`${clock(news.time)}${news.was === null || !news.best ? '' : `  −${(news.was - news.time).toFixed(2)}`}`);
  p.setAttribute('role', 'img'); p.setAttribute('aria-label', teamText(news));
  news = line = null;
}
/** @param {string} id the level, or d and a day */
function teamResult(id) {
  const p = el('p', { textContent: t('For a time together, cross the start line together') });
  line = { id, el: p };
  if (news?.id === id) teamLine(p);
  return p;
}

/** What each thing that happens feels like: how hard, and for how long. */
const FEEL = { die: [0.9, 180], slamland: [0.6, 90], bosshit: [1, 220], peck: [0.45, 90], topple: [0.6, 260], bossland: [0.7, 160], break: [0.8, 140], squash: [0.7, 90], toot: [0.7, 120], spring: [0.35, 60], leap: [0.4, 60], taut: [0.2, 40], solved: [0.5, 160], wear: [0.5, 300], mist: [0.4, 90], uncurse: [1, 600], pop: [0.35, 50], walljump: [0.15, 30], bell: [0.2, 60], note: [0.3, 90] };
game.on.events = (events, world) => {
  book.events(events, world);
  for (const e of events) {
    if (e.type === 'drum') input.rumble(e.good ? 0.6 : 0.25, 70);
    else if (FEEL[e.type]) input.rumble(...FEEL[e.type]);
  }
};
/** A talisman is on somebody. Say what that means: to them, and to those who only see them stare. */
let staring = '', stared = 0;
function wonder(dt) {
  const w = game.world, L = w.level;
  if (!L.talismans.length || game.mode !== 'play') { staring = ''; return; }
  const d = L.duets.find((k) => k.slot === L.talismans[0].slot), about = !w.broken && w.s.x > d.x0 - 6 && w.s.x < d.x1;
  const now = !about ? '' : w.wear >= 0 ? 'me' : L.talismans.some((k) => w.wearer(k.eye) !== null) ? 'them' : '';
  if (now === 'me') { const was = stared; stared += dt; if (was < 14 && stared >= 14) toast(t('Hold {key} to take it off', { key: t(input.names.shift) }), 5200); }
  if (now === staring) return;
  staring = now; stared = 0;
  if (now === 'me') toast(t('You can’t look away. Show them where to step'), 5200);
  else if (now === 'them') toast(t('They can see a way across. You can’t'), 5200);
}
let seenAt = 0;
let shown = '';
game.on.frame = () => {
  const at = performance.now(), dt = Math.min(0.1, (at - seenAt) / 1000);
  seenAt = at;
  portals.frame(dt);
  // Somebody has gone on while we were still looking at how it went.
  if (screen === 'done') $('#done-follow').hidden = !portals.gone;
  if (game.net?.room && !doors.open('together')) { doors.notice(game); doorway.fit(); }
  clips.frame(dt, screen === null && ['play', 'won', 'replay'].includes(game.mode));
  if ($('#clip').hidden === clips.can) $('#clip').hidden = !clips.can;
  offerDare();
  // Nobody has to answer. It goes when the next level begins.
  if (!$('#ask').hidden && (screen !== null || game.mode !== 'play' || game.world.s.started)) noMore();
  if (screen === 'pause' && game.resting && at - linesAt > 1000) fillLines();
  if (game.jam) { band.frame(); return; }
  if (screen === 'title') {
    // Run off the end of the name and the menu lets you go.
    const x = game.world.s.x, o = Math.min(1, Math.max(0, 1 - (x - 41) / 7));
    $('#s-title').style.opacity = o;
    return;
  }
  if (screen !== null || (game.mode !== 'play' && game.mode !== 'replay')) return;
  if (game.mode === 'play') book.frame(game.world, dt);
  wonder(dt);
  const now = clock(game.clock).slice(0, -1);
  if (now !== shown) { $('#clock').textContent = now; shown = now; }
};

// ----------------------------------------------------------------- results

game.on.through = (g, r) => {
  walkedIn = true;
  if (!r) { show(null); return; }
  book.finished(r, {});
  split(r.run_);
  won = !!r.dare?.won;
  if (r.dare) toast(won ? t('You beat them by {n} s. Your turn to dare them', { n: (r.dare.time - r.time).toFixed(2) }) : t(r.assisted ? 'Helping hands don’t count in a race' : 'So close: they are {n} s ahead', { n: (r.time - r.dare.time).toFixed(2) }), 5200);
  // How it went, hung over the road to be read on the way past.
  stage.post(12.5, game.world.level.entry.y + 4.5, results(r));
  // One thing at a time.
  if (r.kind !== 'song' || !doorway.tell()) wonderHow(r);
};

/** Ahead or behind, at every road. */
function split(k) {
  const s = $('#split');
  if (!k) { s.textContent = ''; return; }
  s.className = k.ahead == null ? '' : k.ahead <= 0 ? 'up' : 'down';
  s.textContent = k.ahead == null ? clock(k.total) : `${k.ahead <= 0 ? '−' : '+'}${Math.abs(k.ahead).toFixed(2)}`;
}

let done = null;                 // the last level finished outside the campaign
game.on.end = (g, r) => {
  fillSlots();
  if (r.kind === 'made') workshop.finished(r);
  gallery.finished(r, game.world.level);
  book.finished(r, { helped: r.helped, streak: r.kind === 'daily' ? save.streak(r.meta.day) : 0 });
  if (r.kind !== 'song') done = r;
  setTimeout(() => {
    if (game.mode !== 'won' || screen !== null) return;
    if (r.kind === 'song') { fillEnd(r); show('end'); if (news?.id === r.meta.id) { toast(teamText(news)); news = null; } } else { fillDone(); show('done'); }
  }, r.kind === 'song' ? 4200 : 2300);
};

/** A replay is over, or somebody has seen enough. */
let after = null;
game.on.replayed = () => {
  if (after) { show(after); after = null; } else enter(() => game.afterReplay());
};

function watch() {
  if (!game.last?.tries.length) return;
  after = screen === 'end' || screen === 'done' ? screen : null;
  book.give('watch');
  wipe(() => { walkedIn = false; game.watch(); show(null); fillSlots(); card(); });
}

/** One thing that can be won: lit or not, with a number if there is one. The words are for whoever can't see it. */
function mark(icon, colour, got, name, figure = '', more = null) {
  const li = el('li', { className: got ? 'got' : '' }, el('i', { innerHTML: ICON[icon] }), el('b', { textContent: figure }), ...(more ? [more] : []));
  li.style.setProperty('--c', `var(${colour})`);
  li.setAttribute('role', 'img'); li.setAttribute('aria-label', name);
  return li;
}
const parOf = (r) => el('small', { innerHTML: `${glyph('flag')}${clock(r.par)}` });

const marksFor = (r) => el('ul', {},
  // What we took together has a line of its own.
  ...(r.together ? [] : [mark('clock', '--note', r.par != null ? r.time <= r.par && !r.assisted : r.news.best || r.kind === 'made', `${clock(r.time)}${r.par != null ? `, ${t('par {time}', { time: clock(r.par) })}` : ''}`, clock(r.time), r.par != null ? parOf(r) : null)]),
  ...(r.kind === 'song' || r.grace ? [mark('grace', '--grace', r.grace, t(r.grace ? 'Grace note' : 'Grace note missed'))] : []),
  mark('clean', '--gate', r.deaths === 0, r.deaths === 0 ? t('No deaths') : t(r.deaths === 1 ? '{n} death' : '{n} deaths', { n: r.deaths }), r.deaths || ''),
  ...(r.news.friend ? [mark('friend', '--friend', true, t('Quicker than {name}', { name: t(friendOf(r.meta).name) }), clock(friendTime(r.meta.id)))] : []));

/** A line under them: a picture and a number, with the whole sentence for whoever has it read out. */
function bit(icon, text, said) {
  const p = el('p', { className: 'bit', innerHTML: glyph(icon) }, text);
  p.setAttribute('role', 'img'); p.setAttribute('aria-label', said);
  return p;
}

function results(r) {
  const lines = [], k = r.run_;
  if (r.dare) {
    const n = (r.time - r.dare.time).toFixed(2), p = bit('dare', r.dare.won ? `−${Math.abs(n).toFixed(2)}` : r.assisted ? clock(r.dare.time) : `+${n}`, t(r.dare.won ? 'You beat them' : 'They are still ahead'));
    p.classList.add(r.dare.won ? 'won' : 'lost');
    lines.push(p);
  }
  if (r.together) lines.push(teamResult(r.meta.id));
  else if (r.assisted) lines.push(bit('hands', '', t('Played with a helping hand, so the time isn’t kept')));
  else if (r.news.best && r.news.was != null) { const n = (r.news.was - r.time).toFixed(2); lines.push(bit('go', `−${n}`, t('{n} s faster than your best', { n }))); }
  const coat = r.news.grace && COATS.find((c) => c.need === save.graces);
  if (coat) lines.push(bit('outfits', t(coat.name), t('New outfit: {name}', { name: t(coat.name) })));
  if (k?.done) lines.push(bit('flag', clock(k.total), t(k.best && k.was != null ? 'The whole run: {time}, your best yet' : 'The whole run: {time}', { time: clock(k.total) })));
  else if (r.tries > 1 && !k) lines.push(bit('watch', String(r.tries), t('Pause here to watch all {n} tries', { n: r.tries })));
  return el('div', { className: 'result' }, el('strong', { textContent: nameOf(r.meta) }), marksFor(r), ...lines);
}

/** The end of a daily song, a level of your own, or one from a link. */
function fillDone() {
  const r = done, knot = r.kind === 'rope' && r.meta.day, day = !knot && r.meta.day, n = knot ? save.knots(knot) : day ? save.streak(day) : 0, first = day && save.data.daily.log[day].first;
  $('#done-name').textContent = nameOf(r.meta);
  const marks = el('div', { className: 'result' }, marksFor(r), ...(r.together && r.kind !== 'made' ? [teamResult(day ? `d${day}` : r.meta.id)] : []));
  $('#done-marks').replaceChildren(marks);
  $('#done-line').textContent = {
    daily: () => [first != null && t('Your first finish today was {time}.', { time: clock(first) }), n > 1 && t('{n} days in a row.', { n }), t('There is a new song tomorrow.')].filter(Boolean).join(' '),
    made: () => t(r.helped ? 'Finish it without helping hands to share it.' : 'You finished it, so it’s fair. Now you can share it.'),
    rope: () => knot ? [n > 1 && t('{n} days in a row.', { n }), t('There is a new rope tomorrow.')].filter(Boolean).join(' ') : t('That was the last of the rope. Now you know each other.'),
    post: () => r.together ? t('You made it to the end together.') : r.meta.mine ? t('This is how it looks to whoever gets it from you.') : t(r.time < r.meta.theirs ? 'You beat its maker’s {time}.' : 'Its maker took {time}.', { time: clock(r.meta.theirs) }),
  }[r.kind]();
  $('#done-share').hidden = (r.kind === 'rope' && !knot) || (r.kind === 'made' && !workshop.draft?.proof);
  $('#done-watch').hidden = !game.last.tries.length;
  $('#done-keep').hidden = r.kind !== 'post' || r.meta.mine;
  $('#done-workshop').hidden = r.kind !== 'made' && !r.meta.mine;
  $('#done-rope').hidden = r.kind !== 'rope';
  $('#done-follow').hidden = !portals.gone;
  $('#done-gallery').hidden = !r.meta.hung;
}

/** Words first, so that it reads as well as it looks. */
function dailyText() {
  const { meta } = done, log = save.data.daily.log[meta.day], n = save.streak(meta.day);
  const lines = [t('Cubby, {date}: {name}', { date: dateText(meta.day), name: nameOf(meta) })];
  if (log.first != null) lines.push(t(log.tries === 1 ? 'Finished in {time}, first try' : 'Finished in {time} after {n} tries', { time: clock(log.first), n: log.tries }));
  else lines.push(t('Finished with a helping hand'));
  if (log.best != null && log.best < log.first) lines.push(t('Best so far {time}', { time: clock(log.best) }));
  if (n > 1) lines.push(t('{n} days in a row', { n }));
  return lines.join('\n');
}

/** The same for a rope: how long it took however many of us there were. */
function knotText() {
  const { meta } = done, n = save.knots(meta.day), lines = [t('Cubby, {date}: {name}', { date: dateText(meta.day), name: nameOf(meta) })];
  for (const k of TEAMS) if (save.team(meta.id, k) !== null) lines.push(t(['Time for two: {time}', 'Time for three: {time}', 'Time for four: {time}'][k - 2], { time: clock(save.team(meta.id, k)) }));
  if (n > 1) lines.push(t('{n} days in a row', { n }));
  return lines.join('\n');
}

async function share() {
  const how = done.kind === 'rope' ? await hand(knotText(), `${home()}#knot`) : done.kind === 'daily' ? await hand(dailyText(), `${home()}#daily`)
    : done.kind === 'made' ? await workshop.send()
      : await hand(t('I finished {name} in Cubby in {time}.', { name: nameOf(done.meta), time: clock(done.time) }), `${home()}#level=${done.meta.code}`);
  if (how === 'copied') toast(t('Copied. Paste it anywhere.'));
  else if (how === 'no') toast(t('This browser won’t let me copy it.'));
}

function fillEnd() {
  $('#end-watch').hidden = !game.last?.tries.length;
  const total = LEVELS.reduce((sum, L) => sum + (save.level(L.id)?.time || 0), 0);
  $('#end-line').textContent = t('{n} levels, and your best runs add up to {time}.', { n: LEVELS.length, time: clock(total) });
  const left = LEVELS.length - save.graces;
  $('#end-more').textContent = left > 0 ? t(left === 1 ? '{n} grace note is still out there.' : '{n} grace notes are still out there.', { n: left }) : t('You found every grace note, too.');
}

// ------------------------------------------------------- saying what is wrong

listen();
let paper = null, version = '';
/** A picture of the game as it stands, and what is going on in it. */
async function report(idea = false) {
  // Drawn and read back in one go: the browser clears the canvas in between frames.
  game.advance(0);
  const shot = new Promise((ok) => renderer.canvas.toBlob(ok, 'image/png'));
  const text = () => facts({ game, renderer, version, device: input.device, lang: language(), browser: navigator.userAgent, screen: `${innerWidth}x${innerHeight} at ${devicePixelRatio || 1}` });
  if (paper) URL.revokeObjectURL(paper.src);
  paper = { idea, form: formFor(game, idea), title: titleFor(game, idea), text: text(), blob: null, src: '' };
  const mine = paper;
  show('report');
  mine.blob = await shot;
  if (!version) version = await fetch('sw.js').then((r) => r.text()).then((t) => /cubby-(\w+)/.exec(t)?.[1] || '', () => '');
  mine.text = mine.text.replace(/^Cubby \S+?,/, `Cubby ${version || '?'},`);
  if (mine.blob) mine.src = URL.createObjectURL(mine.blob);
  if (screen === 'report') fillReport();
}
function fillReport() {
  if (!paper) return;
  $('#report-name').textContent = t(paper.idea ? 'What would you change?' : 'Something wrong?');
  $('#report-facts').textContent = paper.text;
  $('#report-picture').hidden = !paper.src;
  if (paper.src) $('#report-picture').src = paper.src;
}
const picture = () => new File([paper.blob], `cubby-${paper.form}-${Date.now().toString(36)}.png`, { type: 'image/png' });
/** @returns {Promise<boolean>} whether the picture is on the clipboard now */
const copyPicture = async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': paper.blob })]); return true; } catch { return false; } };
const leaveFor = (url) => el('a', { href: url, target: '_blank', rel: 'noopener' }).click();
async function issue() {
  if (!paper) return;
  // The clipboard first: once the other page is open, this one may not touch it.
  const got = paper.blob && await Promise.race([copyPicture(), new Promise((ok) => setTimeout(ok, 700, false))]);
  toast(t(got ? 'Picture copied. Paste it into the form' : 'Save the picture and drop it into the form'), 6000);
  leaveFor(address(paper.form, paper.title, paper.text));
}

/** How is it going? Asked on the road, once somebody has seen enough of it to say, and not again and again. */
let asking = 0;
function wonderHow(r) {
  const { tally } = save.data;
  if (r.kind !== 'song' || save.cleared < 4 || tally['asked-done'] || (tally.asked || 0) >= 3 || asking++ % 3) return;
  setTimeout(() => {
    if (screen !== null || game.mode !== 'play' || game.world.s.started) { asking--; return; }
    save.tally('asked'); save.flush();
    ask(t('How do you like it so far?'), [['love', t('I love it'), liked], ['yes', t('It’s good'), liked], ['cry', t('Not really'), disliked]]);
  }, 2600);
}
function ask(text, answers) {
  const box = $('#ask');
  box.replaceChildren(el('p', { textContent: text }), el('div', {}, ...answers.map(([pic, said, then]) => {
    const b = el('button', { className: 'key small', innerHTML: pic === 'star' || pic === 'report' || pic === 'close' ? glyph(pic) : cartoon(pic) });
    b.setAttribute('aria-label', said); b.title = said;
    if (pic === 'star' || pic === 'report') b.classList.add('go');
    b.onclick = () => { audio.ui('go'); b.blur(); then(); };
    return b;
  })));
  box.hidden = false;
}
const noMore = () => { $('#ask').hidden = true; };
const answered = () => { save.data.tally['asked-done'] = 1; save.flush(); };
function liked() { answered(); ask(t('That is good to hear! A star on GitHub helps others find it'), [['star', t('Give it a star'), () => { noMore(); leaveFor(HOUSE); toast(t('Thank you!')); }], ['close', t('Not now'), noMore]]); }
function disliked() { answered(); ask(t('Thanks for saying so. What would you change?'), [['report', t('Tell us'), () => { noMore(); if (game.pause()) report(true); }], ['close', t('Not now'), noMore]]); }

// ------------------------------------------------------- taking it all along

/** The save as a link, made ready while somebody looks at the settings: sharing has to follow a press at once. */
let pocketed = null, bag = null, before = null;
function pocket() {
  pocketed = null;
  wrap(save.data).then((k) => { pocketed = { url: `${home()}#save=${k.code}`, left: k.left }; }, () => {});
}
async function carry() {
  if (!pocketed) return;
  const { url, left } = pocketed, how = await hand(t('My progress in Cubby. Open this on the device it should go to'), url);
  if (how === 'no') { toast(t('This browser won’t let me copy it.')); return; }
  if (how === 'copied') toast(t('Link copied. Open it on your other device'));
  const short = left === 'made';
  if (left) setTimeout(() => toast(t(short ? 'Your own levels don’t fit in a link. A file takes them too' : 'Your ghosts don’t fit in a link. A file takes them too'), 5200), how === 'copied' ? 3800 : 300);
}
async function toFile() {
  const f = new File([asFile(save.data)], `cubby-${new Date().toISOString().slice(0, 10)}.txt`, { type: 'text/plain' });
  if (await handFile(f) === 'saved') toast(t('Saved to your device'));
}
/** Somebody's progress has arrived, by link or as a file. Say what is in it, and ask. */
async function unpacked(read) {
  bag = before = null;
  try { bag = await read(); } catch (err) { console.warn('No progress in this:', err.message); }
  const tell = () => { if (game.mode !== 'title') game.title(save.cleared > 0); show('carry'); trail.splice(0, trail.length, 'title'); };
  if (game.mode !== 'title') wipe(tell); else tell();
}
function fillCarry() {
  const n = { levels: Object.keys(bag?.levels || {}).length + Object.keys(bag?.ropes || {}).length, graces: Object.values(bag?.levels || {}).filter((l) => l.grace).length, stickers: Object.keys(bag?.stickers || {}).length, made: bag?.made.length || 0 };
  const said = [['levels', 'levels', t(n.levels === 1 ? '{n} level finished' : '{n} levels finished', { n: n.levels })], ['graces', 'star', t(n.graces === 1 ? '{n} grace note' : '{n} grace notes', { n: n.graces })], ['stickers', 'scrapbook', t(n.stickers === 1 ? '{n} sticker' : '{n} stickers', { n: n.stickers })], ['made', 'workshop', t(n.made === 1 ? '{n} level of your own' : '{n} levels of your own', { n: n.made })]];
  $('#carry-name').textContent = t(!bag ? 'There is nothing in it' : before ? 'It is all here' : 'Your progress from another device');
  $('#carry-marks').replaceChildren(...(bag ? said.filter(([k]) => n[k]).map(([k, icon, text]) => bit(icon, String(n[k]), text)) : []));
  $('#carry-line').textContent = before ? before.said : t(!bag ? 'It may have been cut short on the way. Make a new one on the other device.' : 'It is added to what is already on this device. Nothing here is lost, and of two times the better one stays.');
  $('#carry-go').hidden = !bag || !!before; $('#carry-play').hidden = $('#carry-undo').hidden = !before;
}
function unwrap() {
  const { data, news } = merge(save.data, bag, COATS.map((c) => c.id)), any = Object.values(news).some(Boolean);
  before = { data: save.data, said: t(news.full ? 'Your workshop was too full for some of the levels. Throw a few away and open it again.' : any ? 'The game carries on from here.' : 'There was nothing in it that this device didn’t have.') };
  keepAll(data);
}
/** Put one save in the place of another, on the screen too. */
function keepAll(data) {
  save.data = data;
  save.flush();
  stage.setCoat(save.coat);
  applySettings();
  portals.wake();
  game.title(save.cleared > 0);
  show('carry');
}
$('#carry-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) unpacked(async () => readFile(await f.text())); });

// ----------------------------------------------------------------- the last few seconds

/** In the corner of every clip: whose game it is, and where to find it. */
const face = new Path2D(outline('cub'));
function stamp(ctx, w, h) {
  const u = Math.max(13, Math.min(w, h) * 0.034), x = u * 0.9, y = h - u * 1.1;
  ctx.save();
  ctx.lineJoin = 'round'; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1a1430';
  ctx.font = `700 ${u}px Rubik, sans-serif`; ctx.textBaseline = 'middle'; ctx.lineWidth = u * 0.3;
  const text = home().replace(/^https?:\/\/|\/(index\.html)?$/g, '');
  ctx.strokeText(text, x + u * 1.5, y); ctx.fillText(text, x + u * 1.5, y);
  ctx.translate(x, y - u * 0.62); ctx.scale(u * 1.24 / 16, u * 1.24 / 16); ctx.lineWidth = 4;
  ctx.stroke(face); ctx.fill(face, 'evenodd');
  ctx.restore();
}
const clips = new Clips({ canvas: renderer.canvas, sound: () => audio.tap(), stamp });
// The game comes first: on a device that can't keep up, this is the next thing to go.
game.on.slow = () => { if (!clips.can || clips.force) return false; clips.tired = true; return true; };
let clip = null, cardAt = 0;
async function takeClip() {
  if (!clips.can || clips.busy) return;
  const got = await clips.take(`cubby-${game.meta.id}-${Date.now().toString(36)}`);
  // Twice in a row is no question: there is one already.
  if (got) { doors.use('camera'); doorway.fit(); }
  if (!got) { if ($('#clipcard').hidden) toast(t('Play for a moment first')); return; }
  if (clip) URL.revokeObjectURL(clip.url);
  clip = { ...got, url: URL.createObjectURL(got.file) };
  audio.ui('go');
  input.rumble(0.3, 50);
  const card = $('#clipcard'), v = card.querySelector('video');
  v.src = clip.url; v.play().catch(() => {});
  card.hidden = false;
  $('#clip').classList.add('hot');
  clearTimeout(cardAt);
  cardAt = setTimeout(hideCard, 9000);
}
function hideCard() { clearTimeout(cardAt); $('#clipcard').hidden = true; $('#clipcard video').pause(); $('#clip').classList.remove('hot'); }

// ----------------------------------------------------------------- dares

/** The run that could be sent from here, with its link made ready: sharing has to follow a press at once. */
let ready = null, won = false, daring = '';
function boast() {
  const b = game.boast;
  if (b && ready?.run !== b.run) {
    const mine = ready = { ...b, url: null };
    packDare({ index: b.index, run: b.run, coat: Math.max(0, COATS.findIndex((c) => c.id === save.coat)) }).then((code) => { mine.url = `${home()}${language() === 'tr' ? 'gec' : 'beat'}/${location.search}#${code}`; });
  }
  return b;
}
/** Lost to somebody just now, and still on the road: it is one press back to the start. */
const again = () => game.mode === 'play' && !!game.dare && game.dare.index === game.index - 1 && !game.world.s.started && !game.net?.friends.size;
/** On the road out of a level, for as long as the run is still warm: send it, or have another go. */
function offerDare() {
  const now = screen !== null || game.mode !== 'play' ? '' : again() ? 'again' : game.proud && game.boast === game.proud ? 'dare' : '';
  if (now === daring) return;
  daring = now;
  const b = $('#dare');
  b.hidden = !now;
  if (!now) return;
  if (now === 'dare') boast();
  b.innerHTML = glyph(now);
  b.setAttribute('aria-label', { again: t('Race them again'), dare: t('Dare a friend to beat this') }[now]);
  b.classList.toggle('hot', won || now === 'again');
}
async function sendDare() {
  const b = boast();
  if (!b || !ready.url) return;
  const L = LEVELS[b.index], how = await hand(t('{level} in {time}. Can you beat that?', { level: `${L.id} ${t(L.title)}`, time: clock(b.time) }), ready.url);
  if (how === 'copied') toast(t('Link copied. Send it to a friend'));
  else if (how === 'no') toast(t('This browser won’t let me copy it.'));
}

// ----------------------------------------------------------------- actions

function restart() { walkedIn = false; game.restart(); }

/** Into a level somebody made, with an invitation on its way to somebody else. */
function callInto(level) { enter(() => { portals.know(level).go(0); portals.invite(language()); }); }

/** Straight through a door that has just opened. */
function meet(id) {
  if (id === 'together' || id === 'dare') { ACTIONS[id === 'dare' ? 'dare' : 'invite'](); return; }
  if (!game.pause()) return;
  show('pause');
  ACTIONS[id === 'camera' ? 'photo' : id]();
}

const ACTIONS = {
  today() { const day = dayOf(); enter(() => game.open(...getDaily(day), 'daily')); },
  play() { if (save.cleared >= LEVELS.length) show('levels'); else play(nextIndex()); },
  levels() { show('levels'); },
  rope() { show('rope'); },
  /** Into a level on the rope. Alone, that means calling somebody, and waiting for them where they will turn up. */
  tieup() {
    const alone = !company(), i = ropeAt;
    enter(() => { if (i < 0) game.loadKnot(dayOf()); else game.loadRope(i); if (alone) portals.invite(language()); });
  },
  outfits() { show('outfits'); },
  settings() { show('settings'); },
  extras() { show('extras'); },
  scrapbook() { show('scrapbook'); },
  band() { show('band'); },
  songback() { band.step(-1); },
  songnext() { band.step(1); },
  portal() { if (screen === null) portals.press(); },
  invite() { portals.invite(language()); },
  clip: takeClip,
  openclip() { hideCard(); if (clip && game.pause()) show('clip'); },
  async sendclip() { if (await handFile(clip.file, { text: `${t('Come and play Cubby with me')} ${home()}` }) === 'saved') toast(t('Saved to your device')); },
  async saveclip() { await handFile(clip.file, { save: true }); toast(t('Saved to your device')); },
  carry,
  tofile: toFile,
  fromfile() { $('#carry-file').click(); },
  openall() { doors.openAll(); doorway.fit(); fillSettings(); $('#s-settings [data-do="back"]').focus(); toast(t('It is all on the title screen now')); },
  unwrap,
  putback() { const { data } = before; before = null; keepAll(data); },
  dare() { if (daring === 'again') ACTIONS.rematch(); else sendDare(); },
  rematch() { const { dare } = game; enter(() => { game.run = null; game.dare = dare; game.load(dare.index); }); },
  race() { if (dared) enter(() => { game.run = null; game.dare = dared; game.load(dared.index); }); },
  accept() { if (call) portals.accept(call); },
  emotes() { portals.tray(); },
  follow() { if (portals.gone) portals.follow(); },
  part() { portals.part(); show(null); game.resume(); },
  photo() { show('photo'); },
  report() { report(); },
  issue,
  async copypicture() { const got = paper?.blob && await copyPicture(); toast(t(got ? 'Picture copied' : 'This browser won’t let me copy it.')); },
  async savepicture() { if (paper?.blob) { await handFile(picture(), { save: true }); toast(t('Saved to your device')); } },
  async sendreport() {
    if (!paper) return;
    const f = paper.blob && picture();
    // A phone hands over both. Elsewhere the words are copied, for wherever they are to go.
    if (f && matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) { await handFile(f, { text: paper.text }); return; }
    const got = await hand(paper.text) === 'copied';
    toast(t(got ? 'Copied. Paste it anywhere.' : 'This browser won’t let me copy it.'));
  },
  async snap() { if (await camera.snap()) { book.give('photo'); toast(t('Picture saved')); } },
  watch,
  share,
  again() { const { meta, level, kind } = game.last; enter(() => (kind === 'rope' ? (meta.day ? game.loadKnot(meta.day) : game.loadRope(meta.nthRope)) : game.open(meta, level, kind))); },
  openpost() { if (post) enter(() => portals.know(post).go(0)); },
  /** The same with somebody: call them, and wait where they will turn up. */
  openwith() { if (post) callInto(post); },
  async together() { const mine = await workshop.out(); if (mine) callInto(mine); },
  edrope() { workshop.rope(); },
  keep() {
    if (!post) return;
    if (!workshop.adopt(post.draft)) toast(t('Your workshop is full. Throw a level away first.'));
    else trail.splice(0, trail.length, 'title', 'workshop');
  },
  workshop() {
    // From the board to the shelf, or from trying a level out back to the board.
    if ((game.kind === 'made' || game.meta.mine) && workshop.draft && screen !== 'editor' && game.mode !== 'title') {
      wipe(() => { game.title(save.cleared > 0); workshop.edit(); trail.splice(0, trail.length, 'title', 'workshop'); });
      return;
    }
    show('workshop');
    trail.splice(0, trail.length, 'title');
  },
  gallery() {
    const go = () => { if (game.mode !== 'title') game.title(save.cleared > 0); show('gallery'); };
    if (game.mode === 'title') go(); else wipe(() => { go(); trail.splice(0, trail.length, 'title'); });
  },
  hang() { show('submit'); },
  submit() { gallery.submit(); },
  submitcopy() { gallery.copyLink(); },
  undo() { workshop.board.undo(); },
  redo() { workshop.board.redo(); },
  longer() { workshop.board.stretch(8); },
  shorter() { workshop.board.stretch(-8); },
  tryout() { workshop.tryout(); },
  async send() {
    const how = await workshop.send();
    if (how === 'copied') toast(t('Link copied. Send it to somebody.'));
    else if (how === 'no') toast(t('This browser won’t let me copy it.'));
  },
  back() { audio.ui('back'); back(); },
  pause() { if (game.mode === 'replay') { game.on.replayed(); return; } if (game.pause()) show('pause'); },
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
  const say = e.target.closest('[data-emote]');
  if (say) { say.blur(); portals.emote(Number(say.dataset.emote)); return; }
  const b = e.target.closest('[data-do]');
  if (!b) return;
  if (['invite', 'emotes-open', 'clip', 'dare'].includes(b.id)) b.blur();
  if (!['back', 'portal', 'part'].includes(b.dataset.do)) audio.ui('go');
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
  const typing = document.activeElement?.matches?.('input:not([type]), input[type="text"]');
  if (e.code === 'KeyM' && !e.repeat && !typing) { mute(); return; }
  if (screen === null) {
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) ACTIONS.pause();
    else if (game.mode === 'replay' && !e.repeat && ['Space', 'Enter'].includes(e.code)) game.on.replayed();
    else if (e.code === 'KeyR' && !e.repeat && game.mode === 'play') { if (again()) ACTIONS.rematch(); else restart(); }
    else if (e.code === 'KeyT' && !e.repeat) portals.press();
    else if (e.code === 'KeyV' && !e.repeat) { if ($('#clipcard').hidden) takeClip(); else ACTIONS.openclip(); }
    else if (e.code === 'KeyQ' && !e.repeat && !$('#emotes').hidden) portals.tray();
    else if (/^(Digit|Numpad)[1-8]$/.test(e.code) && !e.repeat) portals.emote(Number(e.code.at(-1)) - 1);
    return;
  }
  if (e.code === 'Escape' && !e.repeat) {
    if (screen === 'pause') ACTIONS.resume();
    else if (screen !== 'title') ACTIONS.back();
    return;
  }
  if (screen === 'photo') {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.code];
    if (by) { e.preventDefault(); camera.pan(...by); return; }
    if (e.key === '+' || e.key === '=') camera.zoom(0.9);
    if (e.key === '-') camera.zoom(1.11);
    return;
  }
  if (screen === 'title') {
    if (e.code === 'Enter' && document.activeElement === document.body) ACTIONS.play();
    return;
  }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
  if (!dir) return;
  const kind = document.activeElement?.type;
  if (dir[0] && (typing || kind === 'range' || kind === 'select-one')) return;
  e.preventDefault();
  steer(...dir);
});

input.onStick = (k) => { if (screen === null) portals.emote(k); };
input.onPad = (b) => {
  if (screen === null && b & 128) portals.press();
  if (screen === null && b & 256) { if ($('#clipcard').hidden) takeClip(); else ACTIONS.openclip(); }
  if (screen === null) { if (b & 4 || (game.mode === 'replay' && b & 3)) ACTIONS.pause(); return; }
  if (screen === 'title') { if (b & 4) ACTIONS.play(); return; }
  if (b & 8) steer(0, -1);
  if (b & 16) steer(0, 1);
  if (b & 32) steer(-1, 0);
  if (b & 64) steer(1, 0);
  if (b & 1) document.activeElement?.click?.();
  if (b & 2) { if (screen === 'pause') ACTIONS.resume(); else ACTIONS.back(); }
  if (b & 4 && screen === 'pause') ACTIONS.resume();
};

stage.onTalk = (voice, n, world) => { audio.chatter(voice, n); if (game.mode === 'play' && game.kind === 'song') book.heard(world); };
input.onDevice = (d) => {
  document.body.classList.toggle('touch', d === 'touch');
  $('#touch').hidden = !((screen === null || screen === 'title') && d === 'touch');
  stage.relabel(input.names);
  $('#portal-key').textContent = input.names.portal;
};

document.addEventListener('visibilitychange', () => { if (document.hidden) { if (screen === null) ACTIONS.pause(); } else game.seen(); });

// ---------------------------------------------------------------- start up

sign();
input.attachTouch($('#touch'));
document.body.classList.toggle('touch', input.device === 'touch');
stage.names = input.names;
stage.known = (id) => !!save.level(id);
stage.pads = $('#touch');
$('#portal-key').textContent = input.names.portal;
stage.setCoat(save.coat);
applySettings();
game.title(save.cleared > 0);
show('title');

// ------------------------------------------------------------------- links

/** Somebody has sent us a link to where they are. Asking first also lets the sound start. */
let call = null;
async function ring(k) {
  if (!k) return;                       // our own address, from long ago
  if (k.code) { const made = await openLevel(k.code); if (made) { k.way = portals.know(made); k.name = made.meta.title; k.rope = made.meta.rope; } }
  call = k.way ? k : null;
  const tell = () => {
    if (game.mode !== 'title') game.title(save.cleared > 0);
    $('#invite-name').textContent = t(!call ? 'That link didn’t work' : k.again ? 'Back to your friends?' : 'A friend is calling you');
    $('#invite-line').textContent = !call ? t('It leads to a level this game does not have. Ask for it again.')
      : k.where === MADE_AT ? t(k.rope ? 'They are holding a rope in {level}, and the other end is yours.' : 'They are in {level}.', { level: `“${k.name}”` })
      : k.where >= ROPE_AT ? t('They are holding a rope in {level}, and the other end is yours.', { level: k.where >= KNOT_AT ? nameOf(getKnot(k.where - KNOT_AT)[0]) : t(ROPES[k.where - ROPE_AT].title) })
      : k.where < LEVELS.length ? t('They are in {level}.', { level: `${LEVELS[k.where].id} ${t(LEVELS[k.where].title)}` }) : t('They are playing today’s song.');
    $('#invite-go').setAttribute('aria-label', t(k.again ? 'Go back' : 'Go to them'));
    $('#invite-go').hidden = !call;
    show('invite');
  };
  if (game.mode !== 'title') wipe(tell); else tell();
}

/** Somebody says we can't beat them. */
let dared = null;
async function answer(code) {
  dared = null;
  try { dared = await unpackDare(code, COATS.length); } catch (err) { console.warn('This link holds no run:', err.message); }
  const tell = () => {
    if (game.mode !== 'title') game.title(save.cleared > 0);
    $('#dare-name').textContent = t(dared ? 'Can you beat this?' : 'That link didn’t work');
    $('#dare-line').textContent = dared ? `${LEVELS[dared.index].id} ${t(LEVELS[dared.index].title)}` : t('It may have been cut short on the way, or the level has changed since. Ask for it again.');
    $('#dare-time').textContent = dared ? clock(dared.time) : '';
    $('#dare-go').hidden = !dared;
    show('dare');
  };
  if (game.mode !== 'title') wipe(tell); else tell();
}

/** What somebody made, out of its link. Null if there is no level in it. */
async function openLevel(code) {
  try {
    const got = posted(await unpack(code), code);
    got.meta.title ||= t('Untitled');
    return got;
  } catch (err) { console.warn('This link holds no level:', err.message); return null; }
}

/** #save=… brings our progress from somewhere else. #daily opens today's song. #knot shows the rope of the day. #level=… opens somebody's level. #join=… goes to somebody. */
let post = null;
async function follow() {
  const link = location.hash;
  if (!link) return;
  // What was after the question mark stays: it may say which relay to use, and an invitation has to pass that on.
  try { history.replaceState(null, '', here() + location.search); } catch { /* some frames won't allow it */ }
  if (link === '#daily') { ACTIONS.today(); return; }
  if (link === '#knot') { const tell = () => { if (game.mode !== 'title') game.title(save.cleared > 0); ropeAt = -1; doors.use('rope'); show('rope'); }; if (game.mode !== 'title') wipe(tell); else tell(); return; }
  if (/^#(join|back)=/.test(link)) { ring(portals.read(link)); return; }
  if (link.startsWith('#dare=')) { answer(link.slice(6)); return; }
  if (link.startsWith('#save=')) { unpacked(() => readLink(link.slice(6))); return; }
  if (!link.startsWith('#level=')) return;
  post = await openLevel(link.slice(7));
  const leave = game.mode !== 'title';
  const tell = () => {
    if (leave) game.title(save.cleared > 0);
    $('#post-name').textContent = post ? post.meta.title : t('That link didn’t work');
    $('#post-line').textContent = post ? t('Somebody made you a level. They finished it in {time}, and their ghost will show you how.', { time: clock(post.meta.theirs) }) : t('It may have been cut short on the way. Ask for it again.');
    $('#post-play').hidden = $('#post-with').hidden = $('#post-keep').hidden = !post;
    $('#post-rope').hidden = !post?.meta.rope;
    $('#post-two').hidden = !post?.meta.company;
    show('post');
  };
  if (leave) wipe(tell); else tell();
}
addEventListener('hashchange', follow);
follow();
if (!new URLSearchParams(location.search).has('manual')) game.start();

// For the tests, and for anyone curious.
window.cubby = { gallery, clips, game, stage, renderer, input, audio, save, show, LEVELS, workshop, band, camera, book, portals, doors };

// Keep a copy for when there is no connection.
if ('serviceWorker' in navigator && location.protocol === 'https:' && !guest) navigator.serviceWorker.register('sw.js').catch(() => {});
