/**
 * Taking everything along to another device: the whole save as one link, or as
 * a file when it has grown too big for one. Nobody keeps a copy in between.
 *
 * What arrives is added to what is there. Of two times the quicker one stays, of
 * two levels both do, and nothing is ever taken away. A link may come from
 * anybody, so every number in it is looked at, and a run has to finish its level.
 */
import { LEVELS, getLevel } from '../levels/index.js';
import { ROPES } from '../levels/ropes.js';
import { STICKERS } from './stickers.js';
import { doorsOf, joined } from './doors.js';
import { folded, proven, readDraft, readRun, seal, unseal } from '../levels/workshop.js';

export const ROOM = 6000;                     // characters that a link may have. More, and some messengers cut it
export const SHELF = 40;                      // levels of your own, at most
const HEAVY = 4e6;                            // and characters in a file
const QUICKEST = 3;                           // seconds. Nothing in the game can be finished in less

// What of the settings goes along, and only to a game that has not been played yet.
const HABITS = { music: 'number', sfx: 'number', speed: 'number', shake: 'boolean', ghost: 'string', calm: 'boolean', rumble: 'boolean', shells: 'boolean', safe: 'boolean', portals: 'boolean', clips: 'boolean' };

const entries = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.entries(o) : []);
const time = (v) => (Number.isFinite(v) && v >= QUICKEST && v < 36000 ? Math.round(v * 1000) / 1000 : null);
const count = (v, most = 1e6) => (Number.isInteger(v) && v >= 0 && v <= most ? v : null);
const quicker = (a, b) => (a == null ? b : b == null ? a : Math.min(a, b));
const TEAMS = [2, 3, 4];

/** Everything worth taking along. `ghosts` for the runs behind the best times, `made` for the levels of one's own. */
export function bundle(data, { ghosts = true, made = true } = {}) {
  const run = (r) => (ghosts && r?.keys ? { f: r.from, k: r.keys } : {});
  return {
    cubby: 1,
    l: Object.fromEntries(entries(data.levels).map(([id, v]) => [id, { t: v.time, b: (v.grace ? 1 : 0) | (v.clean ? 2 : 0) | (v.friend ? 4 : 0), ...run(v.run) }])),
    t: data.teams, o: data.ropes, k: data.knots, ...(Object.keys(data.posts || {}).length ? { p: data.posts } : {}), u: data.runs, s: data.stickers, y: data.tally, c: data.coat, w: data.doors,
    d: Object.fromEntries(entries(data.daily.log).map(([day, v]) => [day, [v.first, v.tries, v.best, v.grace ? 1 : 0]])),
    ...(ghosts && data.daily.run ? { e: { n: data.daily.run.day, ...run(data.daily.run) } } : {}),
    g: Object.fromEntries(entries(data.settings).filter(([k]) => HABITS[k])),
    ...(made ? { m: data.made.map((d) => ({ i: d.id, j: d.time, ...folded(d) })) } : {}),
  };
}

/** As a link takes it. @returns {Promise<{code:string, left:''|'ghosts'|'made'}>} and what there was no room for */
export async function wrap(data) {
  let code = '', left = '';
  for (const [name, how] of [['', {}], ['ghosts', { ghosts: false }], ['made', { ghosts: false, made: false }]]) {
    left = name;
    const all = bundle(data, how);
    if (JSON.stringify(all).length > 190000) continue;
    code = await seal(all);
    if (code.length <= ROOM) break;
  }
  return { code, left };
}
export const file = (data) => JSON.stringify(bundle(data));

export const readLink = async (code) => read(await unseal(code));
export function readFile(text) {
  if (text.length > HEAVY) throw new Error('too big');
  return read(JSON.parse(text));
}

/** What somebody handed us, with whatever makes no sense left out. */
export function read(d) {
  if (!d || typeof d !== 'object' || d.cubby !== 1) throw new Error('no save in it');
  const out = { levels: {}, teams: {}, ropes: {}, knots: {}, posts: {}, runs: {}, stickers: {}, tally: {}, daily: { log: {}, run: null }, settings: {}, made: [], coat: typeof d.c === 'string' ? d.c.slice(0, 20) : null };
  const run = (v) => { try { return v.k === undefined ? null : readRun(v); } catch { return null; } };
  const team = (v) => Object.fromEntries(TEAMS.flatMap((n) => (time(v?.[n]) === null ? [] : [[n, time(v[n])]])));
  const at = new Map(LEVELS.map((L) => [L.id, L.index]));
  for (const [id, v] of entries(d.l)) {
    if (!at.has(id) || !v || typeof v !== 'object') continue;
    // A time that comes with its run is whatever the run says.
    const r = run(v), real = r && proven(getLevel(at.get(id)), r);
    const best = real == null ? time(v.t) : Math.round(real * 1000) / 1000, b = count(v.b, 7) || 0;
    out.levels[id] = { time: best, grace: !!(b & 1), clean: !!(b & 2), run: real == null ? null : r, ...(b & 4 ? { friend: true } : {}) };
  }
  for (const [id, v] of entries(d.t).slice(0, 4000)) if ((at.has(id) || /^d\d{1,5}$/.test(id)) && Object.keys(team(v)).length) out.teams[id] = team(v);
  for (const [id, v] of entries(d.p).slice(0, 4000)) if (/^[0-9a-f]{16}$/.test(id) && time(v) !== null) out.posts[id] = time(v);
  for (const L of ROPES) { const v = d.o?.[L.id]; if (v && count(v.times)) out.ropes[L.id] = { times: v.times, ...team(v) }; }
  for (const [id, v] of entries(d.k).slice(0, 4000)) if (/^k\d{1,5}$/.test(id) && v && count(v.times)) out.knots[id] = { times: v.times, ...team(v) };
  for (const [id, v] of entries(d.u)) if (/^[a-z0-9]{1,8}$/.test(id) && !(id in {}) && time(v?.time) !== null && Array.isArray(v.splits) && v.splits.length <= LEVELS.length && v.splits.every((k, i) => Number.isFinite(k) && k > (v.splits[i - 1] || 0))) out.runs[id] = { time: v.time, splits: v.splits.slice() };
  for (const [day, v] of entries(d.d).slice(0, 4000)) if (/^\d{1,5}$/.test(day) && Array.isArray(v)) out.daily.log[day] = { first: time(v[0]), tries: count(v[1]) || 1, best: time(v[2]), grace: v[3] === 1 };
  const e = d.e && run(d.e);
  if (e && count(d.e.n, 99999)) out.daily.run = { day: d.e.n, ...e };
  for (const { id } of STICKERS) if (Number.isFinite(d.s?.[id])) out.stickers[id] = d.s[id];
  for (const [id, v] of entries(d.y)) if (/^[a-z-]{1,24}$/.test(id) && !(id in {}) && count(v) !== null) out.tally[id] = v;
  for (const [k, v] of entries(d.g)) if (Object.hasOwn(HABITS, k) && typeof v === HABITS[k] && (typeof v !== 'number' || (v >= 0 && v <= 1)) && (k !== 'ghost' || ['best', 'friend', 'off'].includes(v))) out.settings[k] = v;
  if (Array.isArray(d.m)) for (const m of d.m.slice(0, SHELF)) {
    try { const draft = readDraft(m, String(m.i).replace(/[^a-z0-9]/g, '').slice(0, 10)); if (draft.proof && time(m.j) !== null) draft.time = time(m.j); else draft.proof = null; out.made.push(draft); } catch { /* that one did not make it */ }
  }
  // A link from before there were doors comes from somebody who had all of them.
  out.doors = doorsOf({ ...out, doors: d.w });
  return out;
}

/** Both of them in one. @returns {{data:object, news:{levels:number, faster:number, graces:number, stickers:number, made:number, full:number}}} */
export function merge(mine, theirs, coats = []) {
  const data = structuredClone(mine), news = { levels: 0, faster: 0, graces: 0, stickers: 0, made: 0, full: 0 };
  const isNew = !Object.keys(mine.levels).length && !Object.keys(mine.ropes).length;
  for (const [id, v] of Object.entries(theirs.levels)) {
    const was = data.levels[id], now = was ? { ...was } : { time: null, grace: false, clean: false, run: null };
    if (!was) news.levels++;
    if (v.time !== null && (now.time == null || v.time < now.time)) { if (was) news.faster++; now.time = v.time; now.run = v.run; }
    // The same time, and only they have the ghost that goes with it.
    else if (!now.run && v.run && v.time === now.time) now.run = v.run;
    if (v.grace && !now.grace) news.graces++;
    now.grace ||= v.grace; now.clean ||= v.clean;
    if (v.friend) now.friend = true;
    data.levels[id] = now;
  }
  const teams = (to, id, v) => { const now = (to[id] ||= {}); for (const n of TEAMS) if (v[n] !== undefined) { if (now[n] === undefined || v[n] < now[n]) news.faster++; now[n] = quicker(now[n], v[n]); } return now; };
  for (const [id, v] of Object.entries(theirs.teams)) teams(data.teams, id, v);
  for (const [id, v] of Object.entries(theirs.ropes)) { if (!data.ropes[id]) news.levels++; const now = teams(data.ropes, id, v); now.times = Math.max(now.times || 0, v.times); }
  for (const [id, v] of Object.entries(theirs.knots)) { const now = teams(data.knots, id, v); now.times = Math.max(now.times || 0, v.times); }
  data.posts ||= {};
  for (const [id, v] of Object.entries(theirs.posts || {})) { if (v < data.posts[id]) news.faster++; data.posts[id] = quicker(data.posts[id], v); }
  for (const [id, v] of Object.entries(theirs.runs)) if (!data.runs[id] || v.time < data.runs[id].time) data.runs[id] = v;
  for (const [day, v] of Object.entries(theirs.daily.log)) {
    const was = data.daily.log[day];
    data.daily.log[day] = was ? { ...was, best: quicker(was.best, v.best), grace: was.grace || v.grace } : v;
  }
  const a = data.daily.run, b = theirs.daily.run;
  if (b && (!a || b.day > a.day || (b.day === a.day && theirs.daily.log[b.day]?.best < (mine.daily.log[a.day]?.best ?? Infinity)))) data.daily.run = b;
  for (const [id, v] of Object.entries(theirs.stickers)) { if (!data.stickers[id]) news.stickers++; data.stickers[id] = quicker(data.stickers[id], v); }
  for (const [id, v] of Object.entries(theirs.tally)) data.tally[id] = id === 'heard' ? (data.tally[id] || 0) | v : Math.max(data.tally[id] || 0, v);
  for (const d of theirs.made) {
    const same = (k) => k.rows.join() === d.rows.join() && k.a === d.a && k.b === d.b && k.world === d.world && !k.rope === !d.rope && k.signs.join() === d.signs.join();
    const twin = data.made.find(same);
    if (twin) { if (!twin.proof && d.proof) Object.assign(twin, { proof: d.proof, time: d.time }); continue; }
    if (data.made.length >= SHELF) { news.full++; continue; }
    // One that has been changed on both sides is two levels from now on.
    data.made.push(!d.id || data.made.some((k) => k.id === d.id) ? { ...d, id: Math.random().toString(36).slice(2, 10) } : d);
    news.made++;
  }
  data.doors = joined(mine, theirs);
  if (isNew) { Object.assign(data.settings, theirs.settings); if (coats.includes(theirs.coat)) data.coat = theirs.coat; }
  return { data, news };
}
