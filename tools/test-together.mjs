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
  const g = Object.create(Game.prototype);
  return Object.assign(g, { world: new World(level), prev: {}, tries: [], stage: { land() {}, handle() {} }, audio: { events() {} }, net: { here: () => friends, now: () => 0, clock: () => null } });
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
    const at = stand.at(-1), pose = { place: l.place, party: l.party, x: 40, y: l.entry.y }, friend = { pose: () => pose };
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
    const h = game(l, []); h.world.s.notes = g.world.s.notes; h.world.waiting = true; h._wait();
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
console.log(failed ? `${failed} failures` : `all good: came out ${landings} times in ${levels.length} levels, ${((exact / landings) * 100).toFixed(0)}% at the very height, and left them all together`);
process.exit(failed ? 1 : 0);
