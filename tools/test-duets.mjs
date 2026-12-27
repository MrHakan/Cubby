/**
 * Changing the level under somebody's feet: a run carried from one layout into
 * another has to be the same run. And the rules that only matter in company.
 */
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { getDaily } from '../docs/src/levels/daily.js';
import { across, partyOf } from '../docs/src/levels/party.js';
import { transplant } from '../docs/src/sim/transplant.js';
import { BIG, SMALL, World } from '../docs/src/sim/world.js';
import { awake, bossView, catchUp, follow, guarded } from '../docs/src/sim/boss.js';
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
        if (level.boss) {
          // An arena is not the same arena, but it is the same fight.
          const p = plain.s.boss, q = w.s.boss;
          check(`${id} step ${i} into ${to}`, !inWall(w) && w.s.notes === plain.s.notes && Math.abs(q.x - p.x) + Math.abs(q.y - p.y) < 1e-6 && q.mode === p.mode && q.hits === p.hits, `${q.mode} ${q.x} for ${p.mode} ${p.x}`);
          break;
        }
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
    Object.assign(w.s, d.below ? { x: level.entry.len + 14.5, y: d.below + 2.5, started: true } : { x: (d.x0 + d.x1) / 2, y: d.y + 1, started: true });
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
// In company it keeps its ink on until every plate is held, and not one fewer.
for (const L of LEVELS.filter((l) => l.boss)) for (const n of [2, 3, 4]) {
  const l = partyOf(getLevel(L.index), n), w = new World(l), on = (k) => l.holds.slice(0, k).map((h, id) => ({ id: String(id), x: h.x, y: h.y - 0.5 + BIG.hh, big: true, ground: true }));
  check(`${L.id} for ${n} has a plate for all but one`, l.holds.length === n - 1);
  const hit = (k) => {
    w.crowd = on(k);
    const b = w.s.boss; Object.assign(b, { mode: 'rest', arg: 9, i: 0, t: 0.1, open: true, hits: 0, reel: 0 });
    Object.assign(w.s, { x: b.x, y: b.y + l.boss.h + BIG.hh + 0.4, vx: 0, vy: -8, big: true, slam: false, ground: false, started: true, dead: 0 });
    for (let i = 0; i < 20 && !b.hits; i++) w.step(0);
    return b.hits;
  };
  check(`${L.id} for ${n} keeps its ink on`, hit(n - 2) === 0 && guarded(w));
  check(`${L.id} for ${n} loses it when held`, hit(n - 1) === 1);
}

// One Hush for everybody: after whoever is last, and never on top of somebody new.
{
  const base = getLevel(LEVELS.findIndex((l) => l.chase)), l = partyOf(base, 3), LATE = 26, EVERY = 19, mail = [];
  const team = [[150, 7.2], [146, 6.4], [142, 5.6]].map(([x, pace], i) => { const w = new World(l); w.id = 'abc'[i]; w.solved = 7; Object.assign(w.s, { x, y: 9, started: true }); w.s.chase = { on: true, x: x - 9.5 }; return { w, pace, x }; });
  let apart = 0, looks = 0, unfair = 0;
  const run = (steps, look) => {
    for (let t = 0; t < steps; t++) {
      for (const p of team) {
        // On rails, as if the ground were flat, so that only the Hush is being tested.
        p.x = Math.min(p.x + p.pace / 120, l.w - 6);
        Object.assign(p.w.s, { x: p.x, y: 9, vx: 0, vy: 0, dead: 0 });
        p.w.crowd = team.filter((q) => q !== p).map((q) => ({ id: q.w.id, x: q.x - q.pace * 0.25, y: 9, big: true, ground: false }));
        p.w._chase();
        if (p.w.s.dead > 0) { unfair++; p.w.s.dead = 0; }
        if (t % EVERY === 0 && p.w.s.chase.on) mail.push({ at: t + LATE, from: p, x: p.w.s.chase.x });
      }
      while (mail.length && mail[0].at <= t) { const m = mail.shift(); for (const p of team) if (p !== m.from) p.w.hush(m.x); }
      if (look && t > 240) { looks++; const xs = team.map((p) => p.w.s.chase.x); if (Math.max(...xs) - Math.min(...xs) > 4) apart++; }
    }
    mail.length = 0;
  };
  run(1200, true);
  check('one Hush', apart / looks < 0.05, `apart ${((apart / looks) * 100).toFixed(0)}% of the time`);
  check('it takes nobody who keeps ahead of it', unfair === 0, `${unfair}`);
  // Somebody comes through the portal while the others are far along.
  const late = new World(l); late.id = 'd'; Object.assign(late.s, { x: 31, y: 5, started: true });
  for (let i = 0; i < 40; i++) { late.hush(team[0].w.s.chase.x); late._chase(); }
  check('it does not fall on somebody new', late.s.dead <= 0 && !late.s.chase.on);
  const was = team[0].w.s.chase.x;
  team.push({ w: late, pace: 7, x: 38 });
  run(480, false);
  check('it goes back for whoever is last', team[0].w.s.chase.x < was - 40 && team.every((p) => p.w.s.chase.x < 80), team.map((p) => p.w.s.chase.x.toFixed(0)).join());
  // Slower where people have to stand still.
  const w = new World(partyOf(base, 2)), d = w.level.duets[0];
  Object.assign(w.s, { x: d.x0 + 4, y: 9, started: true }); w.s.chase = { on: true, x: d.x0 - 6 };
  const a = w.s.chase.x; for (let i = 0; i < 120; i++) w._chase();
  const slow = w.s.chase.x - a; w.solved = 1; for (let i = 0; i < 120; i++) w._chase();
  check('it creeps up on a duet, and then runs', slow > 0.2 && slow < 1 && w.s.chase.x - a - slow > 4, `${slow.toFixed(2)} then ${(w.s.chase.x - a - slow).toFixed(2)}`);
}

// Wherever a boss catches its breath, it can be got at: not only in the open, but
// under a ledge and beside a tower too. Many ways of going for it, and how many land.
{
  let worst = [1, ''];
  for (const [i, L] of LEVELS.entries()) if (L.boss) for (const n of [1, 2, 4]) {
    const l = partyOf(getLevel(i), n), spec = l.boss, w = new World(l), base = w.save(), rest = spec.phases[0].findIndex((m) => m[0] === 'rest');
    const plates = l.holds.map((h, k) => ({ id: String(k), x: h.x, y: h.y - 0.5 + BIG.hh, big: true, ground: true }));
    const lo = (spec.range ? spec.range[0] : l.entry.len + 1.5) + spec.hw, hi = (spec.range ? spec.range[1] : l.w - 0.6) - spec.hw;
    w.silent = true; w.id = '9';
    for (let x = lo; x <= hi; x += 1.5) {
      let hit = 0, all = 0;
      for (const side of [-1, 1]) for (const d of [4, 6]) for (const hold of [20, 45]) for (const [cut, slam] of [[0, 0], [30, 75], [30, 100], [45, 85], [45, 110]]) for (const until of [35, 60, 90]) {
        w.load(base); w.crowd = plates;
        const s = w.s, b = s.boss;
        Object.assign(s, { started: true, x: x + side * d, y: spec.y + BIG.hh + 0.001, big: true, ground: true, charge: true });
        Object.assign(b, { x, mode: 'rest', arg: spec.phases[0][rest][1], i: rest, t: 0, open: true });
        if (s.x < l.entry.len + 1 || s.x > l.w - 1 || !w.free(s.x, s.y, BIG.hw, BIG.hh - 0.02)) continue;
        all++;
        for (let t = 0; t < 200 && !b.hits; t++) w.step((t < until ? (side < 0 ? 2 : 1) : 0) | (t < hold ? 4 : 0) | (cut && ((t >= cut && t < cut + 4) || (t >= slam && t < slam + 4)) ? 8 : 0));
        if (b.hits) hit++;
      }
      const k = hit / all;
      if (k < worst[0]) worst = [k, `${L.id} for ${n} at ${x.toFixed(1)}`];
      check(`${L.id} for ${n} can be hit at ${x.toFixed(1)}`, k > 0.25, `${hit} of ${all}`);
    }
  }
  console.log(`a boss at rest can be hit anywhere, ${(worst[0] * 100).toFixed(0)}% of tries at the worst (${worst[1]})`);
}

// A plate that works the same gate from the other side still asks for feet, until all of it is settled.
{
  const l = partyOf(getLevel(LEVELS.findIndex((k) => k.id === '1-2')), 2), w = new World(l), [near, far] = l.holds.filter((h) => l.channels[h.ch].name === '0a').sort((a, b) => a.x - b.x);
  const on = (h) => ({ id: 'b', x: h.x, y: h.y - 0.5 + BIG.hh, big: true, ground: true });
  Object.assign(w.s, { x: near.x + 4, y: 4.47, started: true });
  w.crowd = [on(near)]; w._ensemble();
  check('the gate is open', w.on[near.ch] === 1);
  check('the plate behind it is down, the one ahead is not', w.isDown(near) && !w.isDown(far));
  w.crowd = [on(far)]; w._ensemble();
  check('and then the other way round', w.on[near.ch] === 1 && !w.isDown(near) && w.isDown(far));
  w.solved = 1; w.crowd = [];
  check('once it is settled neither asks', w.isDown(near) && w.isDown(far));
}

// A stranger's boss can say anything that passes for eleven numbers. It must not break ours.
for (const L of LEVELS.filter((l) => l.boss)) {
  const w = new World(partyOf(getLevel(L.index), 2)), r = rand(L.index + 5);
  Object.assign(w.s, { x: 40, started: true });
  w.crowd = [{ id: 'z', x: 45, y: 5, big: true, ground: true }];
  let fine = true;
  for (let i = 0; i < 3000; i++) {
    follow(w, Array.from({ length: 11 }, (_, k) => (k === 10 ? w.s.boss.hits : r() < 0.5 ? Math.floor(r() * 12) : Math.floor((r() - 0.5) * 120000))), 0.12);
    w.shield = 1;
    for (let k = 0; k < 3; k++) w.step(i % 50 < 25 ? 2 : 1);
    const b = w.s.boss;
    if (!Number.isFinite(b.x + b.y + b.t + b.from + b.to) || w.s.shots.length > 60) { fine = false; break; }
  }
  for (let i = 0; i < 120 * 30; i++) w.step(0);
  check(`${L.id} shrugs off a nonsense boss`, fine && w.s.boss.x > w.level.entry.len && w.s.boss.x < w.w && w.s.boss.y < 40, `${w.s.boss.mode} at ${w.s.boss.x},${w.s.boss.y}`);
}

// One boss for everybody, though every game runs its own and hears from the others late.
const agree = [];
for (const L of LEVELS.filter((l) => l.boss)) for (const n of [2, 3]) {
  const l = partyOf(getLevel(L.index), n), LATE = 26, EVERY = 19, post = [];
  const all = Array.from({ length: n }, (_, i) => { const w = new World(l); Object.assign(w, { id: 'abc'[i] }); Object.assign(w.s, { x: 36 + i * 2, y: l.boss.y + 1, started: true }); return { w, r: rand(L.index * 7 + i + 1), m: 0, left: 0, trail: [], heard: new Map() }; });
  let same = 0, counted = 0, most = 0, moved = 0;
  for (let t = 0; t < 120 * 60; t++) {
    for (const p of all) {
      if (--p.left < 0) { p.left = 6 + p.r() * 30; p.m = (p.r() < 0.5 ? 2 : p.r() < 0.8 ? 1 : 0) | (p.r() < 0.4 ? 4 : 0) | (p.r() < 0.1 ? 8 : 0); }
      // Where the others were a quarter of a second ago is all anybody ever sees.
      p.w.crowd = all.filter((q) => q !== p).flatMap((q) => { const k = q.trail.at(-31); return k && !k.dead ? [{ id: q.w.id, ...k }] : []; });
      const s = p.w.s;
      let lead = null;
      for (const [id, v] of p.heard) if (awake(v.view) && id < (lead?.id ?? (s.boss.mode !== 'sleep' && s.dead <= 0 ? p.w.id : '~'))) lead = { id, v };
      if (lead?.v.news) { lead.v.news = false; if (follow(p.w, lead.v.view, 0.12)) moved++; }
      for (const v of p.heard.values()) if (v.view[10] > s.boss.hits) catchUp(p.w, v.view[10]);
      p.w.step(p.m);
      p.trail.push({ x: s.x, y: s.y, big: s.big, ground: s.ground, dead: s.dead > 0 });
      if (t % EVERY === 0 && s.dead <= 0) post.push({ at: t + LATE, from: p, view: bossView(s.boss) });
    }
    while (post.length && post[0].at <= t) { const m = post.shift(); for (const p of all) if (p !== m.from) p.heard.set(m.from.w.id, { view: m.view, news: true }); }
    const up = all.filter((p) => p.w.s.dead <= 0 && p.w.s.boss.mode !== 'sleep');
    if (t < 600 || up.length < 2) continue;
    counted++;
    const [a, b] = up.map((p) => p.w.s.boss), gap = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    if (gap < 2.2) same++;
    most = Math.max(most, Math.abs(a.hits - b.hits));
  }
  agree.push(same / counted);
  check(`${L.id} for ${n} is one boss`, counted > 1500 && same / counted > 0.85 && most <= 1, `together ${((same / counted) * 100).toFixed(0)}% of ${counted}, put right ${moved} times`);
}
console.log(`one boss for everybody ${(Math.min(...agree) * 100).toFixed(0)} to ${(Math.max(...agree) * 100).toFixed(0)}% of the time`);

console.log(failed ? `${failed} failures` : `all good: ${levels.length} levels in four sizes, changed ${changes} times under somebody's feet`);
process.exit(failed ? 1 : 0);
