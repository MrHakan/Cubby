/**
 * Staying together: coming out of a portal wherever it was opened, coming out
 * beside a friend in another level, and the way out that waits for everybody.
 * The game's own code, without a screen.
 */
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { dayOf, getDaily } from '../docs/src/levels/daily.js';
import { partyOf } from '../docs/src/levels/party.js';
import { decodeInputs } from '../docs/src/sim/replay.js';
import { PARS } from '../docs/src/levels/pars.js';
import { BIG, SMALL, World } from '../docs/src/sim/world.js';
import { Game } from '../docs/src/game.js';

let failed = 0, landings = 0, exact = 0;
const check = (name, ok, detail = '') => { if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };
/** As much of a game as this needs. */
function game(level, friends = []) {
  const g = Object.create(Game.prototype); g.round = 0; g.on = {};
  return Object.assign(g, { world: new World(level), prev: {}, tries: [], stage: { land() {}, rewind() {}, handle() {}, restart() {} }, audio: { events() {} }, net: { here: () => friends, left: () => [], finish() {}, now: () => 0, clock: () => null } });
}

const levels = [...LEVELS.map((L, i) => [L.id, getLevel(i), decodeInputs(PARS[L.id].demo)]), [`day ${dayOf()}`, getDaily(dayOf())[1], null]];
for (const [id, level, demo] of levels) {
  const all = [1, 2, 3, 4].map((n) => partyOf(level, n));
  // Everywhere the demo could have opened a portal.
  const spots = [{ x: level.spawn.x, y: level.entry.y }];
  if (demo) {
    const w = new World(level);
    for (let i = 0; i < demo.length && !w.s.won; i++) {
      w.step(demo[i]);
      if (i % 150 === 0) { spots.push({ ...w.footing }); check(`${id} opens on firm ground`, w.firm(w.footing.x, w.footing.y), JSON.stringify(w.footing)); }
    }
  }
  for (const spot of spots) for (const l of all) {
    const g = game(l), w = g.world, s = w.s;
    g.land([{ ...spot, party: 1 }]);
    landings++;
    const b = s.big ? BIG : SMALL, where = `${id} for ${l.party} at ${spot.x.toFixed(1)},${spot.y.toFixed(1)}`;
    check(`${where} has room`, w.free(s.x, s.y, b.hw, b.hh - 0.02));
    check(`${where} has ground`, w.firm(s.x, s.y - b.hh - 0.02), `${s.x},${s.y}`);
    if (l.party === 1) { check(`${where} is where it was opened`, Math.abs(s.x - spot.x) < 3.01 && Math.abs(s.y - b.hh - spot.y) < 0.03, `${s.x},${s.y}`); }
    if (Math.abs(s.y - b.hh - spot.y) < 0.03) exact++;
    // Standing still there, nobody falls out of the world, now or after losing a life.
    let falls = 0;
    for (let round = 0; round < 2; round++) {
      for (let t = 0; t < 150; t++) { w.shield = 2; w.step(0); if (w.events.some((e) => e.type === 'die' && e.cause === 'fall') || s.y < 0) falls++; }
      check(`${where} can be stood on`, falls === 0 && (s.ground || s.g < 0 || !w.free(s.x, s.y - 0.1, b.hw, b.hh) || s.vy !== 0), `round ${round}: ${s.x.toFixed(2)},${s.y.toFixed(2)}`);
      if (round === 0) { w.shield = 0; w._die('thorn'); for (let t = 0; t < 100; t++) { w.shield = 2; w.step(0); } check(`${where} is come back to`, Math.abs(w.s.x - w.checkpoint.x) < 4, `${w.s.x} from ${w.checkpoint.x}`); }
    }
  }

  // At the way out there is somewhere to stand for everybody, and nobody leaves early.
  for (const l of all) {
    const w = new World(l), stand = [];
    for (let x = l.w - 6.5; x < l.w; x++) for (let y = Math.max(0, l.exit.y - 4); y < l.exit.y + 5; y++) if (w.firm(x, y) && w.free(x, y + SMALL.hh + 0.02, SMALL.hw, SMALL.hh - 0.02)) { stand.push({ x, y }); break; }
    check(`${id} for ${l.party} has room to wait`, stand.length >= 3, `${stand.length}`);
    if (!stand.length) continue;
    const at = stand.at(-1), pose = { place: l.place, round: 0, party: l.party, x: 40, y: l.entry.y }, friend = { pose: () => pose };
    const g = game(l, [friend]), s = g.world.s;
    g.world.s.notes = (1 << l.notes.length) - 1;
    if (s.boss) s.boss.mode = 'free';
    g.world.solved = 7;
    if (s.chase) s.chase = { on: false, x: -999 };
    check(`${id} is open`, g.world.open);
    const walk = (ticks) => { for (let t = 0; t < ticks && !s.won; t++) { if (t % 2 === 0) g._wait(); g.world.shield = 2; g.world.step(2); } };
    const put = () => Object.assign(s, { x: at.x, y: at.y + BIG.hh + 0.02, vx: 0, vy: 0, big: true, started: true });
    g._wait(); put(); walk(120);
    check(`${id} for ${l.party} waits`, !s.won && g.holding === 'here' && s.x < l.w, `${s.x} ${g.holding}`);
    // The one who is late is told so.
    Object.assign(s, { x: l.spawn.x, y: l.spawn.y, vx: 0 }); Object.assign(pose, { x: at.x, y: at.y + 0.5 }); g._wait();
    check(`${id} for ${l.party} says who is waiting`, g.holding === 'there', g.holding);
    // Dead at the way out is not there yet, but they come back.
    put(); walk(240);
    check(`${id} for ${l.party} goes on together`, s.won && g.holding === null, `${s.x} of ${l.w}`);
    // Alone again: the friend went to another level.
    const h = game(l, []); h.world.s.notes = g.world.s.notes; h.world.waiting = true; h._wait(); h.net.now = () => 1000; h._wait();
    check(`${id} waits for nobody who is gone`, !h.world.waiting && h.holding === null);
  }
}

// Ground that gives way is no place to come out on.
{
  const l = getLevel(LEVELS.findIndex((k) => k.id === '3-5')), g = game(l), T = l.tiles, paper = 5;
  const i = T.indexOf(paper), x = (i % l.w) + 0.5, y = Math.floor(i / l.w) + 1;
  g.land([{ x, y, party: 1 }, { x: l.spawn.x + 2, y: l.entry.y, party: 1 }]);
  const { s } = g.world;
  check('paper is passed over', i > 0 && T[(y - 1) * l.w + Math.floor(s.x)] !== paper && g.world.firm(s.x, s.y - (s.big ? BIG : SMALL).hh - 0.02), `${s.x},${s.y}`);
  const far = game(l);
  far.land([{ x: 699, y: 119, party: 4 }, { x: 0, y: 0, party: 2 }]);
  check('nonsense ends at the start', Number.isFinite(far.world.s.x) && far.world.firm(far.world.s.x, far.world.s.y - BIG.hh - 0.02), `${far.world.s.x},${far.world.s.y}`);
}
// Everybody presses the button at once. Nobody may pass anybody on the way.
// The desk belongs to a page. This is as much of one as it asks for.
globalThis.NodeFilter = {};
globalThis.document = { documentElement: { lang: 'en' }, body: null, title: '', createTreeWalker: () => ({ nextNode: () => null }), querySelector: () => ({ blur() {} }), querySelectorAll: () => [], createElement: () => ({}) };
const { PortalDesk } = await import('../docs/src/ui/portal.js');
const { Portals, hash } = await import('../docs/src/net/portals.js');
let races = 0, back = 0, slowest = 0;
{
  let seed = 7;
  const r = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 16777216; };
  const crew = ({ start, lag, ids }) => {
    let clock = 1000;
    const board = [], room = hash('room'), team = [];
    ids.forEach((id, k) => {
      const net = new Portals({ coats: 9, now: () => clock, random: r, office: { me: id, listen() {}, say: (word, what) => { for (const o of team) if (o.id !== id) board.push({ at: clock + lag * (0.7 + 0.6 * r()), to: o, word, from: id, what: JSON.parse(JSON.stringify(what)) }); } } });
      const g = game(getLevel(start[k]));
      const p = { id, net, g, moves: 0, wipe: null };
      Object.assign(g, { net, kind: 'song', mode: 'play', meta: LEVELS[start[k]], index: start[k], holding: null, held: null, team: 0, mates: [], finish: null, helped: false, slowed: false, load(i, mode, round = 0) { g.index = i; g.round = round; g.meta = LEVELS[i]; g.world = new World(getLevel(i)); net.at(g.world.level.place, round); p.moves++; } });
      p.desk = new PortalDesk({ game: g, save: { settings: { portals: true } }, audio: { portal() {} }, enter: (open) => { if (p.wipe) return false; p.wipe = { open, at: clock + 250 }; return true; } });
      p.desk.office = { up: true }; p.desk.sign = () => {};
      net.place = g.world.level.place; net._enter(room);
      team.push(p);
    });
    const run = (ms, each) => {
      for (const end = clock + ms; clock < end;) {
        clock += 1000 / 60;
        each?.();
        for (let i = 0; i < board.length;) { const m = board[i]; if (m.at <= clock) { board.splice(i, 1); m.to.net.hear(m.word, m.from, m.what); } else i++; }
        for (const p of team) {
          if (p.wipe?.open && clock >= p.wipe.at) { p.wipe.open(); p.wipe.open = null; }
          if (p.wipe && !p.wipe.open && clock >= p.wipe.at + 34) p.wipe = null;
          if (p.drive === 'frames') p.g.advance(1 / 60);
          else if (p.drive === 'hidden') { if (clock - (p.beat || 0) >= 1000) { p.g.behindYou(); p.beat = clock; } }
          else { p.g.world.step(0); p.net.tick(p.g._me()); }
          if (p.net.going && p.net.place === p.net.going.place) p.desk._back();
        }
      }
    };
    return { team, run, now: () => clock };
  };
  const race = ({ start, lag, press, ids }) => {
    const { team, run, now } = crew({ start, lag, ids });
    // Something to lose, and somewhere to come back to.
    run(4000);
    for (const p of team) { const { s } = p.g.world; s.notes = 1; if (s.boss) s.boss.hits = 1; p.was = p.g.world; }
    const offered = team.map((p) => p.desk.offer), t0 = now(), pressed = team.map(() => false);
    let last = t0;
    const at = () => team.map((p) => p.net.place).join();
    let before = at();
    run(6000, () => { team.forEach((p, k) => { if (!pressed[k] && now() - t0 >= press[k]) { pressed[k] = true; if (p.desk.offer === 'follow') p.desk.press(); } }); if (at() !== before) { before = at(); last = now(); } });
    races++; slowest = Math.max(slowest, last - t0 - Math.max(...press));
    return { team, offered };
  };
  for (let k = 0; k < 160; k++) {
    const lag = [15, 90, 180, 300, 600, 1100][k % 6], start = [Math.floor(r() * 12), 12 + Math.floor(r() * 12)], gap = k % 2 ? 0 : r() * 900, ids = r() < 0.5 ? ['aa', 'bb'] : ['bb', 'aa'];
    const { team: [a, b], offered } = race({ start, lag, press: r() < 0.5 ? [0, gap] : [gap, 0], ids }), where = `${start} ${lag} ms, ${gap.toFixed(0)} apart, ${ids}`;
    check(`${where}: both could go`, offered.every((o) => o === 'follow'), offered.join());
    check(`${where}: together`, a.net.place === b.net.place, `${a.g.index} and ${b.g.index}`);
    check(`${where}: in a level one of them was in`, start.includes(a.g.index));
    check(`${where}: side by side`, Math.abs(a.g.world.s.x - b.g.world.s.x) < 4, `${a.g.world.s.x} and ${b.g.world.s.x}`);
    check(`${where}: nobody to and fro`, a.moves + b.moves <= 3 && Math.min(a.moves, b.moves) <= 1, `${a.moves} and ${b.moves}`);
    if (lag * 1.3 + Math.abs(gap) < 230) check(`${where}: only one moves`, a.moves + b.moves === 1, `${a.moves} and ${b.moves}`);
    const stayed = [a, b].find((p) => p.moves !== 1);
    if (stayed.moves === 2) back++;
    check(`${where}: whoever stays loses nothing`, stayed.moves ? stayed.g.world.s.notes === 1 && (stayed.g.world.s.boss?.hits ?? 1) === 1 : stayed.g.world === stayed.was, `${stayed.moves} ${stayed.g.world.s.notes}`);
  }
  // Two in one level, one in another: the one goes to the two, whatever they are called.
  for (const ids of [['aa', 'bb', 'cc'], ['cc', 'bb', 'aa'], ['bb', 'cc', 'aa']]) for (const lag of [40, 500]) {
    const { team } = race({ start: [2, 2, 14], lag, press: [0, 0, 0], ids });
    check(`three, ${ids} at ${lag} ms`, team.every((p) => p.g.index === 2), team.map((p) => p.g.index).join());
  }
  // Together from the start line to the way out: one time, the same for everybody.
  for (const n of [2, 3, 4]) for (const lag of [20, 150, 400]) for (const how of ['fair', 'fair', 'late', 'helped']) {
    const { team, run } = crew({ start: Array(n).fill(3), lag, ids: ['aa', 'bb', 'cc', 'dd'].slice(0, n) }), l = partyOf(getLevel(3), n), where = `${n} of them, ${lag} ms, ${how}`;
    for (const p of team) { p.kept = {}; p.g.save = { recordTeam(id, k, time) { p.kept[`${id}/${k}`] = time; return { was: null, best: true }; } }; p.g.world = new World(l); p.g.world.tick = 0; }
    const each = () => { for (const p of team) { p.g._wait(); p.g._team(); if (p.g.world.s.won) p.g.load(4); } };
    run(1500, each);
    if (how === 'late') for (const p of team) p.g.team = 0;
    if (how === 'helped') team[0].g.helped = true;
    // Everybody sets off; the clocks are a little apart, as they would be.
    team.forEach((p, k) => { const { s } = p.g.world; Object.assign(s, { x: 40 + k, started: true, notes: (1 << l.notes.length) - 1 }); p.g.world.solved = 7; p.g.world.tick = 5000 + k * 9; });
    run(300, each);
    // One after the other to the way out, pushing.
    team.forEach((p, k) => { p.push = false; p.due = k * 700; });
    let gone = 0;
    run(9000, () => { gone += 1000 / 60; for (const p of team) if (gone > p.due && p.g.index === 3) { const { s } = p.g.world; if (!p.push) { p.push = true; Object.assign(s, { x: l.w - 4, y: l.exit.y + 0.5, vx: 0, vy: 0 }); } p.g.world.shield = 2; p.g.world.step(2); p.g.world.step(2); } each(); });
    check(`${where}: all through`, team.every((p) => p.g.index === 4), team.map((p) => `${p.g.index} ${p.g.world.s.x.toFixed(1)}`).join());
    const times = team.map((p) => p.kept[`1-4/${n}`]);
    if (how === 'fair') check(`${where}: one time for all`, times.every((x) => x > 41 && x === times[0]), times.join());
    else check(`${where}: no time`, times.every((x) => x === undefined), times.join());
  }

  // One of them opens a menu, or looks at something else. For the other nothing stops, and nothing happens to whoever is away.
  const live = (p) => { Object.assign(p.g, { acc: 0, ghosts: [], camera: null, jam: null, synced: 0, rested: 0, unseen: false, coming: null, input: { take: () => 0, release() {} }, save: { settings: { speed: 1 } }, sets: new Map() }); Object.assign(p.g.stage, { draw() {}, handle() {}, _repaint() {} }); Object.assign(p.g.audio, { events() {}, frame() {}, hush() {} }); p.g._muster = () => {}; p.g._ready = () => {}; p.drive = 'frames'; };
  for (const how of ['menu', 'hidden']) for (const lag of [30, 200]) for (const index of [5, 28, 7]) {
    const { team, run } = crew({ start: [index, index], lag, ids: ['aa', 'bb'] }), [away, stays] = team, l = partyOf(getLevel(index), 2), where = `${LEVELS[index].id} ${how} ${lag} ms`;
    for (const p of team) { live(p); p.g.world = new World(l); }
    run(1500);
    for (const p of team) { const { s } = p.g.world; Object.assign(s, { started: true, x: l.boss ? l.boss.x - 6 : l.chase ? 70 : 40, y: l.entry.y + BIG.hh + 0.01 }); p.g.world.tick = 500; p.g.world.solved = 7; if (s.chase) s.chase = { on: true, x: 50 }; }
    const keep = () => { for (const p of team) p.g.world.shield = 2; };
    run(1500, keep);
    away.g.pause(); if (how === 'hidden') away.drive = 'hidden';
    run(400, keep);
    const was = { tick: stays.g.world.tick, hush: stays.g.world.s.chase?.x }, trail = [];
    // Whoever stays keeps ahead of it.
    run(5000, () => { const w = stays.g.world; w.shield = 2; if (w.s.chase) { w.s.x = Math.max(w.s.x, w.s.chase.x + 9); w.s.y = 9; w.s.vy = 0; } trail.push(w.s.boss ? w.s.boss.x + w.s.boss.y : 0); });
    const a = away.g.world, b = stays.g.world;
    check(`${where}: the world goes on`, Math.abs(b.tick - was.tick - 600) < 30, `${b.tick - was.tick}`);
    if (l.boss) check(`${where}: so does the boss`, trail.slice(1).reduce((m, x, i) => m + Math.abs(x - trail[i]), 0) > 8, trail.slice(1).reduce((m, x, i) => m + Math.abs(x - trail[i]), 0).toFixed(1));
    if (l.chase) check(`${where}: and the Hush`, b.s.chase.x > was.hush + 15, `${was.hush} to ${b.s.chase.x}`);
    check(`${where}: clocks stay together`, Math.abs(a.tick - b.tick) < (how === 'hidden' ? 200 : 60), `${a.tick} ${b.tick}`);
    check(`${where}: they can see who is away`, [...stays.net.friends.values()][0].resting && ![...away.net.friends.values()][0].resting);
    check(`${where}: and nothing happens to them`, a.s.deaths === 0 && a.s.dead <= 0 && !a.s.won, `${a.s.deaths}`);
    away.drive = 'frames'; away.g.resume(); run(600);
    check(`${where}: nor on coming back`, away.g.world.s.deaths === 0 && ![...stays.net.friends.values()][0].resting, `${away.g.world.s.deaths}`);
    check(`${where}: and then the clocks are right`, Math.abs(away.g.world.tick - stays.g.world.tick) < 60, `${away.g.world.tick} ${stays.g.world.tick}`);
    // Starting over from the menu closes the menu.
    away.g.pause(); away.g.audio.song = () => {}; away.g.recorder = null; away.g.now = null; away.g._start = () => {}; away.g.restart();
    check(`${where}: starting over from the menu plays on`, away.g.mode === 'play' && away.g.round === 1, `${away.g.mode} ${away.g.round}`);
    away.g.round = 0; away.net.at(away.g.world.level.place, 0); away.g.world.settle(7, 0); run(1500);
    if (index === 7) {
      // Gone for good, as far as the others can tell. And back.
      away.g.pause(); if (how === 'hidden') away.drive = 'hidden';
      run(60000); check(`${where}: a minute is not long`, stays.net.friends.size === 1);
      run(45000); check(`${where}: two are`, stays.net.friends.size === 0);
      away.drive = 'frames'; away.g.resume(); run(1500);
      check(`${where}: and back again`, stays.net.friends.size === 1 && stays.net.here().length === 1);
    }
  }

  // Three in three levels: at least two of them meet.
  for (let k = 0; k < 24; k++) {
    const ids = ['aa', 'bb', 'cc'].sort(() => r() - 0.5), { team } = race({ start: [1, 9, 17], lag: [30, 150, 500][k % 3], press: [r() * 300, r() * 300, r() * 300], ids }), n = new Set(team.map((p) => p.net.place)).size;
    check(`three apart, ${ids}`, n < 3, team.map((p) => p.g.index).join());
  }
}

// The pictures: the same eight as ever, and eight others for whoever wears a talisman, and for nobody else.
{
  const { EMOTES, PICTURES, SIGHTS, LASTS, drawEmote, icon } = await import('../docs/src/render/emotes.js'), sent = [], drawn = [];
  const g = { mode: 'play', world: { wear: -1, s: { dead: 0 } }, net: { here: () => [1], now: () => (g.clock += 1000), emote: (k) => sent.push(k) }, clock: 0 };
  const desk = new PortalDesk({ game: g, save: {}, stage: { emote: (id, what, eye) => drawn.push(`${what}${eye}`) }, audio: { emote() {} }, toast() {}, enter() {} });
  desk.tray = () => {};
  check('old copies still know the first eight', EMOTES.length === 8 && SIGHTS.length === 8 && PICTURES.slice(0, 8).join() === 'wave,here,go,wait,yes,love,laugh,cry' && PICTURES.length <= 32);
  desk.emote(2); desk.mute = true; g.world.wear = 1; for (let k = 0; k < 8; k++) desk.emote(k);
  check('whoever wears one has others', sent.join() === '2,8,9,10,11,12,13,14,15' && drawn[0] === 'go0' && drawn[1] === 'upnear1', `${sent} ${drawn}`);
  for (const id of PICTURES) {
    let boxes = 0, odd = 0; const out = { box: (...a) => { boxes++; if (!a.slice(0, 6).every(Number.isFinite) || a[3] < 0 || a[4] < 0) odd++; } };
    for (let t = 0; t < LASTS; t += 0.05) for (const calm of [false, true]) drawEmote(out, id, 3, 4, t, { calm, face: -1 });
    check(`${id} is drawn, and has a button`, boxes > 500 && !odd && icon(id).startsWith('<svg') && !/NaN|undefined/.test(icon(id)), `${boxes} ${odd}`);
  }
}

// What an address may say about a room.
{
  const desk = new PortalDesk({ game: {}, save: {}, stage: {}, audio: {}, toast() {}, enter() {} }), id = '0123456789abcdef', now = Math.floor(Date.now() / 6e4);
  check('a link is read', desk.read(`#join=${id}.7`)?.where === 7 && desk.read(`#join=${id}.7`).room === id && !!desk.read(`#join=${id}.7`).way && !desk.read(`#join=${id}.7`).again);
  check('today’s song too', !!desk.read(`#join=${id}.${1000 + dayOf()}`).way);
  check('a level nobody has', desk.read(`#join=${id}.999`).way === null);
  check('our own address leads back', desk.read(`#back=${id}.7.${(now - 5).toString(36)}`)?.again === true);
  check('but not the next day', desk.read(`#back=${id}.7.${(now - 1440).toString(36)}`) === null && desk.read(`#back=${id}.7`) === null);
  for (const bad of ['', '#join=', `#join=${id}`, `#join=${id}.`, `#join=${id}.-1`, `#join=${id.slice(1)}.7`, `#join=${id}.7<b>`, `#join=${id}.123456`, '#back=x.1.1']) check(`nonsense is not: ${bad}`, desk.read(bad) === null);
}

console.log(`everybody at once ${races} times, ${back} had to turn back, settled ${(slowest / 1000).toFixed(1)} s after the last press at the slowest`);
console.log(failed ? `${failed} failures` : `all good: came out ${landings} times in ${levels.length} levels, ${((exact / landings) * 100).toFixed(0)}% at the very height, and left them all together`);
process.exit(failed ? 1 : 0);
