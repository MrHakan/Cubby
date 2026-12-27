/**
 * Changing the level under somebody's feet: a run carried from one layout into
 * another has to be the same run. And the rules that only matter in company.
 */
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { getDaily } from '../docs/src/levels/daily.js';
import { across, partyOf } from '../docs/src/levels/party.js';
import { transplant } from '../docs/src/sim/transplant.js';
import { BIG, SMALL, World } from '../docs/src/sim/world.js';
import { catchUp } from '../docs/src/sim/boss.js';
import { decodeInputs } from '../docs/src/sim/replay.js';
import { PARS } from '../docs/src/levels/pars.js';

let failed = 0, changes = 0;
const check = (name, ok, detail = '') => { if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };
const rand = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const inWall = (w) => { const s = w.s, b = s.big ? BIG : SMALL; return s.dead <= 0 && !w.free(s.x, s.y, b.hw - 0.13, b.hh - 0.13); };

const levels = [...LEVELS.map((L, i) => [L.id, getLevel(i), decodeInputs(PARS[L.id].demo)]), ...[1, 2, 3].map((d) => [`day ${d}`, getDaily(d)[1], null])];
for (const [id, level, demo] of levels) {
  const all = [1, 2, 3, 4].map((n) => partyOf(level, n));
  check(`${id} is one place`, all.every((l) => l.place === level.place && l.entry.y === level.entry.y && l.exit.y === level.exit.y));
  check(`${id} there and back`, all.every((a) => all.every((b) => [5, 31, level.w - 1.2].every((x) => { const y = across(level, a, x), z = across(a, b, y); return Math.abs(across(b, level, z) - x) < 1e-9; }))));

  // The solver's own run, with the level changing size again and again while it goes on.
  // In a room both layouts have, everything it touches has to be where it was.
  if (demo) {
    const plain = new World(level);
    let w = new World(level), n = 1;
    const r = rand(level.w + level.h);
    for (let i = 0; i < demo.length; i++) {
      if (plain.open && !level.boss) break;                    // from here on there are duets left to finish
      plain.step(demo[i]);
      w.step(demo[i]);
      if (i % 90 === 89 && !w.s.won) {
        let to = n;
        while (to === n) to = 1 + Math.floor(r() * 4);
        const got = transplant(w, partyOf(level, to));
        changes++;
        n = to; w = got.world;
        // Pretend that whoever the duets are for has already been.
        w.solved = 15; w.shield = 0; if (w.on.length) w._ensemble();
        const home = across(w.level, level, w.s.x);
        if (home === null) break;                              // it has run into a room of its own
        if (Math.abs(home - plain.s.x) > 1e-6 || Math.abs(w.s.y - plain.s.y) > 1e-6) { check(`${id} step ${i} into ${to}`, false, `${home.toFixed(3)},${w.s.y.toFixed(3)} for ${plain.s.x.toFixed(3)},${plain.s.y.toFixed(3)}`); break; }
        check(`${id} keeps its notes`, w.level.boss ? w.s.notes === plain.s.notes : (w.found & 1023) === plain.s.notes, `${w.found} for ${plain.s.notes}`);
      }
      const home = across(w.level, level, w.s.x);
      if (home === null || Math.abs(home - plain.s.x) > 0.5) break;
    }
  }

  // Mashing, with people coming and going, holding things or not. Nobody ends up in a wall.
  for (let seed = 1; seed <= 2; seed++) {
    const r = rand(seed * 991 + level.w);
    let w = new World(partyOf(level, 1)), m = 0, left = 0;
    for (let i = 0; i < 120 * 40; i++) {
      if (--left < 0) { left = 4 + r() * 26; m = (r() < 0.66 ? 2 : r() < 0.6 ? 1 : 0) | (r() < 0.45 ? 4 : 0) | (r() < 0.2 ? 8 : 0); }
      if (i % 400 === 399) { w = transplant(w, partyOf(level, 1 + Math.floor(r() * 4))).world; changes++; }
      if (i % 50 === 0) w.crowd = w.level.holds.concat(w.level.stands).filter(() => r() < 0.6).map((h, id) => ({ id, x: h.x, y: h.y - 0.5 + BIG.hh, big: true, ground: true }));
      w.step(m);
      if (w.s.won) break;
      if (!Number.isFinite(w.s.x + w.s.y + w.s.vx + w.s.vy) || inWall(w)) { check(`${id} mash ${seed}`, false, `for ${w.level.party} at ${w.s.x.toFixed(2)},${w.s.y.toFixed(2)} step ${i}`); break; }
    }
  }

  // Being left behind in a room that is about to go.
  for (const d of partyOf(level, 2).duets) {
    const w = new World(partyOf(level, 2));
    Object.assign(w.s, { x: (d.x0 + d.x1) / 2, y: d.y + 1, started: true });
    const out = transplant(w, level).world;
    for (let i = 0; i < 240; i++) out.step(0);
    check(`${id} left behind in ${d.name}`, !inWall(out) && out.s.deaths === 0 && out.s.ground, `${out.s.x.toFixed(1)},${out.s.y.toFixed(1)}`);
  }
}

// Holding, letting go, and being let through for good.
{
  const L = partyOf(getLevel(0), 2), w = new World(L), d = L.duets[0], h = L.holds.find((k) => L.channels[k.ch].slot === 0), gate = L.tiles.findIndex((t, i) => t === 25 && L.channels[L.chan[i] - 1].slot === 0);
  const gx = gate % L.w, friend = { id: 'f', x: h.x, y: h.y - 0.5 + BIG.hh, big: true, ground: true };
  Object.assign(w.s, { x: gx - 2, y: d.y + BIG.hh + 0.01, started: true });
  const shut = () => !w.free(gx + 0.5, d.y + 0.6, 0.3, 0.3);
  w.step(0); check('a gate is shut', shut());
  w.crowd = [friend]; w.step(0); check('until it is held', !shut());
  w.crowd = [{ ...friend, ground: false }]; w.step(0); check('by somebody standing there', shut());
  w.crowd = [friend]; w.step(0); w.s.x = gx + 0.5; w.step(0); w.crowd = [];
  for (let i = 0; i < 30; i++) w.step(0);
  check('it never closes on anybody', !inWall(w) && w.s.dead <= 0);
  w.s.x = d.x1 + 0.4; w.step(0); w.step(0); check('and past the far end it is open for good', w.solved === 1 && !shut());
  const b = new World(L); b.settle(1, 0); b.step(0); b._ensemble(); check('for everybody', b.on[0] === 1);
  // Off a friend's head.
  const j = new World(getLevel(0)); j.crowd = [{ id: 'f', x: 36, y: getLevel(0).entry.y + BIG.hh, big: true, ground: true }];
  Object.assign(j.s, { x: 36, y: getLevel(0).entry.y + 4, started: true, big: true });
  let top = 0, leaps = 0;
  for (let i = 0; i < 120; i++) { j.step(4); leaps += j.events.filter((e) => e.type === 'leap').length; if (leaps) top = Math.max(top, j.s.y - getLevel(0).entry.y); }
  check('a friend is a step', leaps >= 1 && top > 5, `${leaps} leaps, ${top.toFixed(1)} high`);
}
// A boss that somebody else has hit.
for (const L of LEVELS.filter((l) => l.boss)) {
  const w = new World(getLevel(L.index));
  w.s.started = true; w.s.x = 33;
  for (let i = 0; i < 1500 && w.s.boss.hits < 2; i++) { w.shield = 1; w.step(0); catchUp(w, 2); }
  check(`${L.id} is hit from afar`, w.s.boss.hits === 2 && w.s.loose.filter(Boolean).length === 2);
}
console.log(failed ? `${failed} failures` : `all good: ${levels.length} levels in four sizes, changed ${changes} times under somebody's feet`);
process.exit(failed ? 1 : 0);
