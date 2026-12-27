/**
 * The parts of the game that sit on top of the simulation: helping hands,
 * replays of every try, levels in links. No browser: the stage and the band are
 * stood in for by things that do nothing.
 */
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { World, BIG, SMALL } from '../docs/src/sim/world.js';
import { Recorder, decodeInputs } from '../docs/src/sim/replay.js';
import { PARS } from '../docs/src/levels/pars.js';
import { HIGH, PIECES, STAMP, STRINGS, build, fresh, pack, problem, proven, unpack } from '../docs/src/levels/workshop.js';
import { Game, friendTime } from '../docs/src/game.js';
import { Save } from '../docs/src/core/save.js';
import { solve } from './solver.mjs';

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };
const rand = (seed) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const mash = (r, steps) => { const out = []; while (out.length < steps) { const m = (r() < 0.65 ? 2 : r() < 0.6 ? 1 : 0) | (r() < 0.45 ? 4 : 0) | (r() < 0.22 ? 8 : 0); for (let n = 3 + Math.floor(r() * 26); n > 0; n--) out.push(m); } return out; };

// --- helping hands: nobody dies, nobody gets stuck in a wall, nothing is lost for good
let rescues = 0;
for (const [i, L] of LEVELS.entries()) {
  const level = getLevel(i);
  for (let seed = 1; seed <= 3; seed++) {
    const w = new World(level);
    w.help = { shells: true, safe: true };
    for (const m of mash(rand(seed * 101 + i), 120 * 25)) {
      w.step(m);
      for (const e of w.events) if (e.type === 'rescue') rescues++;
      const s = w.s, k = s.big ? BIG : SMALL;
      if (s.won) break;
      if (s.dead > 0 || !Number.isFinite(s.x + s.y) || s.y < -30) { check(`${L.id} helped ${seed}`, false, `dead ${s.dead} at ${s.x},${s.y}`); break; }
      if (!w.free(s.x, s.y, k.hw - 0.13, k.hh - 0.13)) { check(`${L.id} helped ${seed}`, false, `inside a wall at ${s.x.toFixed(2)},${s.y.toFixed(2)}`); break; }
    }
  }
}

// --- a game with nobody watching
const quiet = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
function game() {
  const g = new Game({ stage: quiet(), renderer: quiet(), input: quiet(), audio: quiet(), save: new Save() });
  g._prepare = () => { g.ahead = null; };             // no road onwards: finishing is the end
  return g;
}
const feed = (g, masks) => { let i = 0; g.input.take = () => masks[i++] || 0; while (g.mode === 'play' && i < masks.length + 60) g.step(); };

/** A run that dies on purpose, twice before the first bell and twice after it. */
function clumsy(level) {
  const w = new World(level), out = [];
  const step = (m) => { w.step(m); out.push(m); };
  let luck = 1;
  const die = () => {
    const snap = w.save(), n = out.length;
    for (let tries = 0; tries < 60; tries++) {
      for (const m of mash(rand(luck++ * 77), 120 * 14)) {
        step(m);
        if (w.s.dead > 0) { while (w.s.dead > 0) step(0); if (w.s.bell === snap.s.bell) return true; break; }
        if (w.s.won || w.s.bell !== snap.s.bell) break;
      }
      w.load(snap); out.length = n;
    }
    return false;
  };
  if (!die() || !die()) return null;
  // Now properly, as far as the first bell and a little further.
  const first = solve(level, { greed: 3, hold: 14, budget: 60000, from: w.save() });
  if (!first.ok) return null;
  for (const m of first.inputs) { step(m); if (w.s.bell >= 0 && w.events.some((e) => e.type === 'bell')) break; }
  if (w.s.bell < 0) return w.s.won ? out : null;         // this way through misses the bell
  for (let k = 0; k < 2; k++) if (!die() || w.s.bell < 0) return null;
  const rest = solve(level, { greed: 3, hold: 14, budget: 60000, from: w.save() });
  if (!rest.ok) return null;
  for (const m of rest.inputs) step(m);
  return w.s.won ? out : null;
}

const diedPastBell = (level, masks) => { const w = new World(level); for (const m of masks) { w.step(m); if (w.s.bell >= 0 && w.s.dead > 0) return true; } return false; };
let watched = 0, belled = 0;
for (const id of ['1-3', '1-5', '2-3', '2-5', '3-4', '4-3', '5-2', '6-2', '6-4', '6-6']) {
  const index = LEVELS.findIndex((l) => l.id === id), level = getLevel(index), masks = clumsy(level);
  if (!masks) continue;
  watched++;
  if (diedPastBell(level, masks)) belled++;
  const g = game();
  let result = null, over = false;
  g.on.end = (_, r) => { result = r; };
  g.on.replayed = () => { over = true; };
  g.load(index);
  feed(g, masks);
  check(`${id} clumsy run finishes`, g.mode === 'won' && result, `${g.mode} deaths ${g.world.s.deaths}`);
  if (!result) continue;
  check(`${id} every try is kept`, g.last.tries.length === result.deaths + 1, `${g.last.tries.length} tries, ${result.deaths} deaths`);
  check(`${id} the run is saved`, g.save.level(id).time === Math.round(result.time * 1000) / 1000);
  // Its ghost finishes too, at the same moment.
  const ghost = new World(level);
  ghost.arrive(result.run.from);
  for (const m of decodeInputs(result.run.keys)) ghost.step(m);
  check(`${id} its ghost finishes`, ghost.s.won && ghost.time === result.time, `${ghost.time} against ${result.time}`);
  // And every try at once: the leader gets there, and the others fall by the way.
  g.watch();
  let most = 0, n = 0;
  while (!over && n++ < 120 * 90) { g.step(); most = Math.max(most, g.ghosts.length); }
  check(`${id} the replay finishes`, over && g.world.s.won, `after ${n} steps at ${g.world.s.x}`);
  check(`${id} the replay skips the deaths`, g.world.s.deaths <= result.deaths && n < masks.length, `${n} steps`);
  check(`${id} the others are in it`, most >= 2, `${most} at most`);
}
check('replays were tried', watched >= 6 && belled >= 3, `only ${watched}, ${belled} past a bell`);

// --- friends: beatable, and quicker than par
for (const L of LEVELS) check(`${L.id} friend`, friendTime(L.id) < PARS[L.id].par && friendTime(L.id) > PARS[L.id].time, `${friendTime(L.id)}`);

// --- the workshop: anything you can draw can be built, and a link gives back what went in
let built = 0, forTwo = 0;
for (let seed = 1; seed <= 60; seed++) {
  // Every third has pieces for two in it, with whatever goes with them, or the board would send all of them back.
  const two = seed % 3 === 0, greek = (ch) => ch >= 'α' && ch <= 'ω';
  const r = rand(seed * 31337), d = fresh(seed % 6), all = PIECES.flatMap(([, list]) => list.map(([ch]) => ch)).filter((ch) => ch !== 'a' && !'θω'.includes(ch) && (two || !greek(ch)));
  const grid = d.rows.map((row) => [...row]);
  for (let k = 0; k < 70; k++) {
    const ch = all[Math.floor(r() * all.length)], [w, h] = STAMP[ch] || [1, 1], x = Math.floor(r() * (48 - w)), y = Math.floor(r() * (HIGH - h));
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) grid[y + j][x + i] = ch;
  }
  if (seed % 2) { grid[12][5] = STRINGS[0]; grid[8][20] = STRINGS[0]; }
  if (two) [...'αδθω'].forEach((ch, i) => { grid[13][8 + i * 9] = ch; });
  d.rows = grid.map((g) => g.join(''));
  d.a = 1 + Math.floor(r() * 10); d.b = 1 + Math.floor(r() * 10);
  const p = problem(d);
  if (p) continue;
  const [, level] = build(d);
  built++;
  if (level.data.company) forTwo++;
  const w = new World(level);
  for (const m of mash(rand(seed), 1200)) w.step(m);
  check(`drawing ${seed}`, Number.isFinite(w.s.x + w.s.y));
}
check('drawings were built', built > 20 && forTwo > 5, `only ${built}, ${forTwo} for two`);

{
  const d = { ...fresh(3), title: 'Tuğla <i>şarkısı</i>', signs: ['Merhaba', '', ''] };
  d.rows[7] = `   x${d.rows[7].slice(4)}`;
  const [, level] = build(d), won = solve(level, { greed: 3, hold: 14 });
  const w = new World(level), rec = new Recorder();
  let from = null;
  for (const m of won.inputs) { if (from) rec.push(m); w.step(m); if (!from && w.s.started) from = w.arrival(); }
  d.proof = { from, keys: rec.toString() };
  check('its maker finished it', proven(level, d.proof) === w.time);
  const code = await pack(d), back = await unpack(code);
  check('a link gives back the level', JSON.stringify([back.draft.title, back.draft.rows, back.draft.signs, back.draft.a, back.time]) === JSON.stringify([d.title, d.rows, d.signs, d.a, w.time]));
  check('a link is short', code.length < 900, `${code.length} characters`);
  const refuse = async (what, change) => {
    const bad = structuredClone(d);
    change(bad);
    let ok = false;
    try { await unpack(await pack(bad)); } catch { ok = true; }
    check(`refuses ${what}`, ok);
  };
  await refuse('a run that never finishes', (b) => { b.proof.keys = '2a.'; });
  await refuse('a run that starts at the end', (b) => { b.proof.from.x = 88; });
  await refuse('a run that starts flying', (b) => { b.proof.from.vx = 400; });
  await refuse('a level changed after it was finished', (b) => { for (let y = 3; y < 16; y++) b.rows[y] = `${b.rows[y].slice(0, 10)}%${b.rows[y].slice(11)}`; });
  await refuse('unknown pieces', (b) => { b.rows[4] = `W${b.rows[4].slice(1)}`; });
  await refuse('a world that isn’t there', (b) => { b.world = 9; });
  await refuse('no notes', (b) => { b.rows[5] = b.rows[5].replace('*', ' '); });
  for (const junk of ['', '1', '1AAAA', '0e30', '9zzzz', code.slice(0, -9), `0${btoa('{"n":48,"r":[]}')}`]) {
    let ok = false;
    try { await unpack(junk); } catch { ok = true; }
    check(`refuses junk ${junk.slice(0, 12)}`, ok);
  }
}

// A dare: every level's demo, sent as a link and read by a stranger's game. The time is what the run takes, whatever anybody says.
{
  const { packDare, unpackDare } = await import('../docs/src/levels/dare.js'), { encodeInputs } = await import('../docs/src/sim/replay.js'), { seal } = await import('../docs/src/levels/workshop.js');
  let longest = 0;
  const refuses = async (code) => unpackDare(code, 9).then(() => false, () => true);
  for (const [index, L] of LEVELS.entries()) {
    const w = new World(getLevel(index)), all = decodeInputs(PARS[L.id].demo);
    let i = 0;
    while (!w.s.started) w.step(all[i++]);
    const run = { from: w.arrival(), keys: encodeInputs(all.slice(i)) };
    for (const m of all.slice(i)) if (!w.s.won) w.step(m);
    const code = await packDare({ index, run, coat: index % 9 }), d = await unpackDare(code, 9);
    longest = Math.max(longest, code.length);
    check(`${L.id} as a dare`, d.index === index && d.coat === index % 9 && Math.abs(d.time - w.time) < 1e-9, `${d.time} for ${w.time}`);
    if (index % 6) continue;
    const parts = run.keys.split('.');
    check(`${L.id} cut short`, await refuses(await seal({ i: index, f: run.from, k: parts.slice(0, parts.length >> 1).join('.'), c: 0 })));
    check(`${L.id} begun further on`, await refuses(await seal({ i: index, f: { ...run.from, x: run.from.x + 40 }, k: run.keys, c: 0 })));
    check(`${L.id} in another level`, await refuses(await seal({ i: (index + 7) % LEVELS.length, f: run.from, k: run.keys, c: 0 })));
    check(`${L.id} with a time of its own`, Math.abs((await unpackDare(await seal({ i: index, f: run.from, k: run.keys, c: 99, time: 0.1 }), 9)).time - w.time) < 1e-9);
  }
  for (const bad of ['', '0', '1', '1!!!', '0bnVsbA', '0e30', await seal([]), await seal({ i: 1e9 }), await seal({ i: 0, f: {}, k: 'zz' }), await seal({ i: 0, f: null, k: 5 }), 'x'.repeat(30000)]) check('nonsense is no dare', await refuses(bad), bad.slice(0, 20));
  check('a dare fits in a message', longest < 1500, `${longest}`);
}

// --- everything taken along to another device, and back
{
  const { ROOM, SHELF, file, merge, readFile, readLink, wrap } = await import('../docs/src/core/carry.js');
  const { ROPES } = await import('../docs/src/levels/ropes.js');
  const empty = () => new Save().data, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const played = (seed) => {
    const r = rand(seed), d = empty();
    for (const L of LEVELS.slice(0, 5 + Math.floor(r() * 30))) d.levels[L.id] = { time: Math.round(23000 + r() * 60000) / 1000, grace: r() < 0.5, clean: r() < 0.5, run: null, ...(r() < 0.3 ? { friend: true } : {}) };
    for (const L of LEVELS.slice(0, 12)) d.teams[L.id] = { 2: 30 + r() * 9 | 0, 3: 40 + r() * 9 | 0 };
    d.teams.d4 = { 4: 61.5 };
    for (const L of ROPES.slice(0, 3)) d.ropes[L.id] = { times: 1 + Math.floor(r() * 4), 2: 80 + (r() * 30 | 0) };
    for (let day = 1; day < 30; day++) if (r() < 0.5) d.knots[`k${day}`] = { times: 1 + Math.floor(r() * 3), 2: 70 + (r() * 40 | 0), ...(r() < 0.3 ? { 4: 150.25 } : {}) };
    for (let day = 1; day < 90; day++) if (r() < 0.7) d.daily.log[day] = { first: 30 + (r() * 30 | 0), tries: 1 + Math.floor(r() * 5), best: 25 + (r() * 5 | 0), grace: r() < 0.2 };
    d.runs.w1 = { time: 200 + (r() * 50 | 0), splits: [30, 70, 110, 150, 190] };
    d.stickers.whale = 1.7e12 + (r() * 1e9 | 0); if (r() < 0.5) d.stickers.photo = 1.7e12;
    d.tally = { deaths: Math.floor(r() * 90), heard: Math.floor(r() * 64), 'sign-open': 2 };
    d.coat = 'honey'; d.settings.speed = 0.85; d.settings.lang = 'tr';
    const m = fresh(1); m.title = `Ev ${seed} “ğ”`; m.rows[7] = `${' '.repeat(10 + seed % 9)}##*${' '.repeat(35)}`.slice(0, 48).padEnd(48); d.made.push(m);
    return d;
  };
  const coats = ['blue', 'honey'];
  {
    // The rope of the day has a row of days of its own, and its times stay apart from those of the song.
    const s = new Save(); s.recordRope('k7'); s.recordTeam('k7', 2, 91.23456); s.recordTeam('k7', 2, 95); s.recordTeam('d7', 2, 50); s.recordRope('k8'); s.recordTeam('k8', 3, 120); s.recordRope('k10'); s.recordTeam('k9', 2, 77);
    check('a rope of the day is written down', s.knot(7)?.times === 1 && s.team('k7', 2) === 91.235 && s.team('d7', 2) === 50 && s.team('k7', 3) === null && !s.data.ropes.k7 && !s.data.teams.k7);
    check('and counted in days', s.knots(8) === 2 && s.knots(9) === 2 && s.knots(10) === 1 && s.knots(12) === 0 && s.streak(8) === 0, `${s.knots(8)} ${s.knots(9)} ${s.knots(10)} ${s.knots(12)}`);
    check('a time alone is not a day finished', s.knot(9) === null);
  }
  for (let seed = 1; seed <= 12; seed++) {
    const a = played(seed), b = played(seed + 100), was = JSON.stringify(b), { code, left } = await wrap(a), got = await readLink(code);
    check(`save ${seed} fits in a link`, code.length <= ROOM && !left && !/[^\w-]/.test(code), `${code.length} ${left}`);
    const onNew = merge(empty(), got, coats).data;
    for (const k of ['levels', 'teams', 'ropes', 'knots', 'runs', 'stickers', 'tally', 'daily', 'coat']) check(`save ${seed}: ${k} arrive whole`, same(onNew[k], a[k]), `${JSON.stringify(onNew[k]).slice(0, 200)} ${JSON.stringify(a[k]).slice(0, 200)}`);
    check(`save ${seed}: a new game takes the habits, and keeps its language`, onNew.settings.speed === 0.85 && onNew.settings.lang === null);
    check(`save ${seed}: levels of one's own`, onNew.made.length === 1 && same(onNew.made[0].rows, a.made[0].rows) && onNew.made[0].title === a.made[0].title && onNew.made[0].id === a.made[0].id);
    const both = merge(b, got, coats).data, other = merge(a, await readLink((await wrap(b)).code), coats).data;
    check(`save ${seed}: what was there is untouched`, JSON.stringify(b) === was);
    for (const [id, v] of [...Object.entries(a.levels), ...Object.entries(b.levels)]) check(`save ${seed}: ${id} is never worse`, both.levels[id].time <= v.time && both.levels[id].grace >= v.grace && both.levels[id].clean >= v.clean);
    check(`save ${seed}: it does not matter which way round`, same(Object.entries(both.levels).map(([k, v]) => [k, v.time, v.grace, v.clean]).sort(), Object.entries(other.levels).map(([k, v]) => [k, v.time, v.grace, v.clean]).sort()) && same(both.stickers.whale, other.stickers.whale) && both.tally.heard === other.tally.heard && both.made.length === 2 && other.made.length === 2);
    check(`save ${seed}: with a game of its own, its habits stay`, both.settings.speed === b.settings.speed && both.coat === b.coat);
    const twice = merge(both, got, coats);
    check(`save ${seed}: a second time changes nothing`, same(twice.data, both) && !Object.values(twice.news).some(Boolean), JSON.stringify(twice.news));
  }
  // With the runs behind the times: they arrive if there is room, and a run has to be what it says.
  const big = played(3); big.levels = {};
  const g = game();
  for (const L of LEVELS) { g.load(L.index); feed(g, decodeInputs(PARS[L.id].demo)); big.levels[L.id] = { ...g.save.data.levels[L.id] }; }
  check('every level has its run', Object.values(big.levels).every((l) => l.run?.keys && l.time), Object.entries(big.levels).filter(([, l]) => !l.run).map(([k]) => k).join());
  const { code, left } = await wrap(big), light = await readLink(code), full = readFile(file(big));
  check('ghosts stay behind when there is no room', code.length <= ROOM && left === 'ghosts' && Object.values(light.levels).every((l) => l.time && !l.run), `${code.length} ${left}`);
  check('a file takes all of them', LEVELS.every((L) => full.levels[L.id].run?.keys === big.levels[L.id].run.keys && full.levels[L.id].time === big.levels[L.id].time));
  const lie = JSON.parse(file(big)); lie.l['1-1'].t = 4; lie.l['1-2'].k = '01'; delete lie.l['1-3'].k; lie.l['1-3'].t = 0.01; lie.l['9-9'] = { t: 5 }; lie.l.constructor = { t: 5 };
  const told = readFile(JSON.stringify(lie));
  check('a time is what its run says', told.levels['1-1'].time === big.levels['1-1'].time && told.levels['1-2'].run === null && told.levels['1-3'].time === null && !Object.hasOwn(told.levels, '9-9') && !Object.hasOwn(told.levels, 'constructor'));
  const lots = played(5); lots.made = Array.from({ length: SHELF }, (_, i) => { const m = fresh(i % 6), r = rand(i + 5); m.rows = m.rows.map((k) => [...k].map((c) => (r() < 0.3 ? '#^=_XO'[Math.floor(r() * 6)] : c)).join('')); return m; });
  const tight = await wrap(lots);
  check('and your own levels, last of all', tight.left === 'made' && tight.code.length <= ROOM && !(await readLink(tight.code)).made.length, `${tight.left} ${tight.code.length}`);
  const over = merge(played(6), readFile(file(lots)), coats);
  check('a workshop is never fuller than full', over.data.made.length === SHELF && over.news.full === 1 && over.news.made === SHELF - 1);
  // Strangers.
  for (const bad of ['', '1', '0e30', '1abc', code.slice(0, 900), `0${'A'.repeat(300000)}`]) check(`a broken link is refused: ${bad.slice(0, 8)}`, await readLink(bad).then(() => false, () => true));
  const r = rand(77), junk = () => [null, -1, 1e99, NaN, 'x', [], {}, true, '__proto__', { t: {} }, [1, 2]][Math.floor(r() * 11)];
  const worst = JSON.parse(file(played(9)));
  for (let i = 0; i < 400; i++) {
    const d = structuredClone(worst);
    for (let n = 0; n < 6; n++) { const k = Object.keys(d)[Math.floor(r() * Object.keys(d).length)]; if (k === 'cubby') continue; if (r() < 0.4 || !d[k] || typeof d[k] !== 'object') d[k] = junk(); else { const ks = Object.keys(d[k]); d[k][ks[Math.floor(r() * ks.length)] ?? 'x'] = junk(); } }
    let ok = true, why = '';
    try {
      const { data } = merge(played(10), readFile(JSON.stringify(d)), coats);
      const nums = [...Object.values(data.knots).flatMap((k) => Object.values(k)), ...Object.values(data.levels).map((l) => l.time), ...Object.values(data.teams).flatMap((k) => Object.values(k)), ...Object.values(data.tally), ...Object.values(data.stickers)];
      ok = nums.every((v) => v === null || Number.isFinite(v)) && data.made.every((m) => m.rows.length === HIGH && typeof m.title === 'string') && Object.keys(data.daily.log).every((k) => /^\d+$/.test(k));
    } catch (e) { ok = false; why = e.stack; }
    if (!ok) { check(`junk ${i} does no harm`, false, why); break; }
  }
}

// --- as much picture as a device can take
{
  const { Tempo } = await import('../docs/src/core/tempo.js');
  /** A device: how long a frame takes it at each size, on a screen of so many a second. */
const live = (t, cost, hz, seconds, how = {}) => { let now = 0, last = 0, seen = 0, drawn = 0, log = []; while (now < seconds) { now = (Math.floor(now * hz + 1e-6) + 1) / hz; const gap = now - seen; seen = now; if (!t.due(gap, how)) continue; const was = t.step; if (t.took(now - last, how.relief)) log.push([now, was, t.step]); last = now; drawn++; now += cost(t.scale, t.fine); } return { fps: drawn / seconds, log }; };
  const area = (ms) => (k, fine) => (ms * k * k * (fine ? 1 : 0.72) + 2) / 1000;
  let t = new Tempo(), r = live(t, area(6), 60, 60); check('a quick phone keeps all of it', t.step === 4 && !r.log.length && r.fps > 59, JSON.stringify(r.log));
  t = new Tempo(); r = live(t, area(30), 60, 120); check('a slower one settles where it is smooth', t.scale < 1 && t.scale >= 0.6 && !t.half && r.fps > 50, `${t.scale} ${r.fps.toFixed(1)}`); check('and is not for ever trying', r.log.filter(([at]) => at > 60).length <= 4, JSON.stringify(r.log));
  const found = t.step; r = live(t = new Tempo(found), area(30), 60, 10); check('the next time it begins there', !r.log.length && r.fps > 59, `${r.fps}`);
  // One bad spell is not the end of it: that is how it used to be.
  t = new Tempo(); for (let i = 0; i < 40; i++) t.took(0.08); const low = t.step; live(t, area(6), 60, 90); check('after a bad spell it comes back', low < 4 && t.step === 4, `${low} ${t.step}`);
  t = new Tempo(); r = live(t, area(90), 60, 60); check('one that can never do it goes evenly', t.step === 0 && t.half && r.fps > 27, `${t.step} ${t.half} ${r.fps.toFixed(1)}`); live(t, area(90), 60, 600); check('and stops asking', t.half && t.wait === Infinity, `${t.half} ${t.wait}`); t = new Tempo(); live(t, area(90), 60, 20); live(t, area(6), 60, 200); check('but not if it was only warm', !t.half && t.step === 4, `${t.half} ${t.step}`);
  t = new Tempo(); r = live(t, area(3), 120, 20); check('sixty a second are enough on a phone', r.fps > 58 && r.fps < 66, `${r.fps}`); t = new Tempo(); r = live(t, area(3), 120, 20, { quick: true }); check('unless more is wanted', r.fps > 110, `${r.fps}`);
  t = new Tempo(); r = live(t, area(3), 90, 20); check('a screen of ninety is left alone', r.fps > 85, `${r.fps}`);
  t = new Tempo(); r = live(t, area(3), 60, 20, { idle: true }); check('behind a menu half will do', r.fps > 28 && r.fps < 33, `${r.fps}`);
  let gone = 0; t = new Tempo(); live(t, area(30), 60, 30, { relief: () => gone++ < 1 }); check('something else goes before the picture does, once', gone >= 1);
  for (const odd of [null, undefined, -1, 9, 'x', 2.5, NaN]) check(`nonsense from last time: ${odd}`, new Tempo(odd).step === 4);
  t = new Tempo(); t.limit(2); live(t, area(1), 60, 60); check('no more than was asked for', t.step === 2 && t.scale === 0.72 && !t.fine);
}

// --- saying what is wrong
{
  const { FORMS, HOUSE, address, facts, formFor, listen, mishaps, pace, titleFor } = await import('../docs/src/ui/report.js');
  const { readFileSync, readdirSync } = await import('node:fs'), at = new URL('../.github/ISSUE_TEMPLATE/', import.meta.url);
  const { ROPES } = await import('../docs/src/levels/ropes.js');
  const there = readdirSync(at).filter((f) => !['config.yml', 'gallery.yml'].includes(f)).map((f) => f.replace('.yml', '')).sort();
  check('every form has a page on GitHub, and every page a form', there.join() === [...FORMS].sort().join(), there.join());
  for (const f of FORMS) { const y = readFileSync(new URL(`${f}.yml`, at), 'utf8'); check(`the ${f} form has labels, and somewhere for the facts`, /^labels: \["(bug|enhancement)", "from the game"/m.test(y) && /id: facts/.test(y) && /id: what/.test(y) && /id: picture/.test(y)); }
  const g = game(), about = (more = {}) => facts({ game: g, renderer: { scale: 0.85, quality: 1 }, device: 'touch', lang: 'tr', version: 'abc', browser: 'Some browser', screen: '390x760 at 3', ...more });
  g.load(3); g.frames.push(...Array(95).fill(1 / 60), ...Array(5).fill(0.05));
  check('a level', formFor(g) === 'level' && /^1-4 "/m.test(about()) && /at \d/.test(about()) && /60 frames a second/.test(about()) && titleFor(g) === '1-4: ', about());
  check('an idea is an idea wherever it is had', formFor(g, true) === 'idea');
  g.load(5); check('a boss', formFor(g) === 'boss' && /boss hare/.test(about()), about());
  g.loadRope(3); check('a rope', formFor(g) === 'rope' && /Rope 4 "The Crane"/.test(about()) && titleFor(g) === 'Rope 4: ');
  g.loadRope(ROPES.length - 1); check('and the boss at the end of it', formFor(g) === 'boss');
  check('how the frames went', pace([0.016, 0.016, 0.016, 0.05]).fps === 63 && pace([]) === null);
  // Nothing about who anybody is.
  const id = 'f'.repeat(64), room = '0123456789abcdef';
  g.load(0); g.net = { room, friends: new Map([[id, { id, line: 80 }]]), beside: () => true, office: { me: 'e'.repeat(64), line: { ms: 50 } }, here: () => [], leave() {} };
  check('it says how the lines are, and not whose', /with 1: our line 50 ms, theirs 80 ms/.test(about()) && !about().includes(room) && !/[ef]{8}/.test(about()), about());
  const url = new URL(address('rope', 'İp 4: ', about()));
  check('the address is one GitHub knows', url.href.startsWith(`${HOUSE}/issues/new?`) && url.searchParams.get('template') === 'rope.yml' && url.searchParams.get('facts') === about() && url.searchParams.get('title') === 'İp 4: ' && !url.searchParams.has('labels'));
  check('and never too long for it', address('level', 'x', Array(400).fill('Çok uzun bir satır, ğüşiöç').join('\n')).length <= 5600);
  const heard = {}; listen({ addEventListener: (k, f) => { heard[k] = f; } });
  for (let i = 0; i < 9; i++) heard.error({ message: `bad ${i >> 1}` }); heard.unhandledrejection({ reason: new Error('worse') });
  check('what went wrong unseen is kept, the last few', mishaps.length === 5 && mishaps.at(-1).text === 'worse' && mishaps.at(-1).at.length < 81 && /error x2: bad 3/.test(about()), about());
}

console.log(failed ? `${failed} failures` : `all good: ${rescues} rescues, ${watched} replays of every try, ${built} drawings built, links hold`);
process.exit(failed ? 1 : 0);
