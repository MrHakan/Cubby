/**
 * What is open, and when: an empty save, one from before there were doors, one
 * that was carried over, and whoever comes in by a link. No browser.
 */
import { DOORS, Doors, doorsOf } from '../docs/src/core/doors.js';
import { Save } from '../docs/src/core/save.js';
import { file, merge, readFile, readLink, wrap } from '../docs/src/core/carry.js';
import { LEVELS } from '../docs/src/levels/index.js';
import { getDaily } from '../docs/src/levels/daily.js';
import { Game } from '../docs/src/game.js';

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };
const KEY = 'cubby.save.v2', ALL = DOORS.map((d) => d.id).join();
/** The browser's drawer, with this in it. */
let drawer = {};
globalThis.localStorage = { getItem: (k) => drawer[k] ?? null, setItem: (k, v) => { drawer[k] = v; } };
const load = (data) => { drawer = data === undefined ? {} : { [KEY]: JSON.stringify(data) }; return new Save(); };
const reload = () => new Save();
const open = (save) => { const d = new Doors(save); return DOORS.map((k) => k.id).filter((id) => d.open(id)).join(); };
const done = (n) => Object.fromEntries(LEVELS.slice(0, n).map((L) => [L.id, { time: 40, grace: false, clean: false, run: null }]));
const before = (data) => { const { doors, ...rest } = load().data; return { ...rest, ...data }; };          // as the game used to write it

// --- somebody new
let s = load();
check('an empty save has nothing but play', open(s) === '', open(s));
check('and nothing to tell', new Doors(s).tell() === null && new Doors(s).arrive(DOORS.map((d) => d.id)).length === 0);
const order = [];
for (let n = 1; n <= 10; n++) {
  s.data.levels = done(n); s.flush(); s = reload();
  const d = new Doors(s), was = order.length, now = d.tell();
  if (now) order.push(now.id);
  check(`one door at most opens with level ${n}`, order.length - was <= 1 && d.tell() === null, order.join());
}
check('they are told of in order, once each', order.join() === ALL, order.join());
s.data.levels = done(6);
check('most of it is there after the first world', new Set(open(load({ v: 2, levels: done(6), doors: { all: false, seen: {} } })).split(',')).size >= DOORS.length * 0.7);
{
  const d = new Doors(load({ v: 2, levels: done(1), doors: { all: false, seen: {} } }));
  check('one level is one door', open(d.save) === 'levels', open(d.save));
  check('it arrives on the title screen, once', d.arrive(['levels', 'today']).join() === 'levels' && !d.arrive(['levels', 'today']).length && !d.tell());
  check('what is told of is written down', reload().data.doors.seen.levels === 2);
}

// --- what has been used, without a level to show for it
for (const [id, data] of Object.entries({ today: { daily: { log: { 20: { first: 30, tries: 1, best: 30, grace: false } }, run: null } }, rope: { ropes: { r1: { times: 1 } } }, workshop: { made: [{}] }, together: { teams: { '1-1': { 2: 50 } } }, extras: { levels: { '1-1': { time: 40, grace: true } } } }))
  check(`${id} is open to whoever has used it`, open(load({ v: 2, ...data, doors: { all: false, seen: {} } })).split(',').includes(id));

// --- everything at once
{
  const d = new Doors(load());
  d.openAll();
  check('one button opens everything', open(reload()) === ALL && d.allOpen);
  check('without a word about each on every road', d.tell() === null);
  check('but they do make an entrance', d.arrive(['levels', 'rope']).length === 2);
  d.save.wipe();
  check('and erasing progress leaves it so', open(reload()) === ALL);
  const e = load({ v: 2, levels: done(6), doors: { all: false, seen: { levels: 2 } } }); e.wipe();
  check('erasing begins at the beginning', open(reload()) === '', open(reload()));
}

// --- somebody who was here before there were doors
for (const [name, data] of Object.entries({ 'one level': { levels: done(1) }, 'all levels': { levels: done(36) }, 'only a daily song': { daily: { log: { 3: { first: 30, tries: 2, best: 30, grace: false } }, run: null } }, 'only a drawing': { made: [{}] }, 'only the rope': { ropes: { r1: { times: 1 } } }, 'only the rope of the day': { knots: { k3: { times: 1 } } }, 'only somebody else’s level': { posts: { '0123456789abcdef': 30 } }, 'only a sticker': { stickers: { photo: 1 } }, 'only a few deaths': { tally: { deaths: 3 } } })) {
  const old = load(before(data)), d = new Doors(old);
  check(`an old save with ${name} keeps everything`, open(old) === ALL, open(old));
  check(`an old save with ${name} is told nothing`, d.tell() === null && !d.arrive(DOORS.map((k) => k.id)).length);
  old.flush();
  check(`an old save with ${name} keeps it for good`, open(reload()) === ALL);
}
check('settings alone are not playing', open(load(before({ settings: { lang: 'tr' } }))) === '');
for (const doors of [null, 5, 'x', [], { seen: 3 }, { all: 'yes', seen: { levels: 9, __proto__: 1 } }]) { const d = load({ v: 2, levels: done(1), doors }); check(`rubbish does no harm: ${JSON.stringify(doors)}`, open(d).includes('levels')); }

// --- carried over
{
  const coats = ['blue'], bring = async (data, way) => (way === 'link' ? readLink((await wrap(data)).code) : readFile(file(data)));
  for (const way of ['link', 'file']) {
    const now = { ...load().data, levels: done(3), doors: { all: false, seen: { levels: 2, camera: 1 } } };
    let to = load(); to.data = merge(to.data, await bring(now, way), coats).data;
    check(`by ${way}: three levels bring their doors, and what was used`, open(to) === 'levels,together,extras,camera', open(to));
    const { doors, ...old } = now;
    to = load(); to.data = merge(to.data, await bring(old, way), coats).data;
    check(`by ${way}: one from before there were doors brings all of them`, open(to) === ALL, open(to));
    const all = { ...load().data, doors: { all: true, seen: {} } };
    to = load(); to.data = merge(to.data, await bring({ ...all, levels: done(1) }, way), coats).data;
    check(`by ${way}: everything open stays open`, open(to) === ALL);
    to = load({ v: 2, levels: done(8), doors: { all: false, seen: {} } });
    const was = open(to); to.data = merge(to.data, await bring({ ...load().data, levels: done(1) }, way), coats).data;
    check(`by ${way}: nothing closes`, was === ALL && open(to) === ALL);
  }
  check('an empty one opens nothing', open({ data: merge(load().data, await bring(load().data, 'link'), coats).data }) === '');
}

// --- in by a link, with an empty save. The way in never asks what is open; being there opens it
{
  const quiet = () => new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : quiet()), apply: () => undefined, set: () => true });
  const visit = (go) => { const save = load(), game = new Game({ stage: quiet(), renderer: quiet(), input: quiet(), audio: quiet(), save }); go(game); new Doors(save).notice(game); return open(reload()); };
  check('playing the first level opens nothing', visit((g) => g.load(0)) === '');
  check('#daily', visit((g) => g.open(...getDaily(40), 'daily')) === 'today');
  check('#join into the campaign', visit((g) => { g.load(12); g.net = { room: 'abc', at() {}, friends: new Map(), here: () => [], leave() {} }; }) === 'together');
  check('#join onto the rope', visit((g) => g.loadRope(3)) === 'together,rope');
  check('#knot', visit((g) => g.loadKnot(40)) === 'together,rope');
  check('a dare', visit((g) => { g.load(4); g.dare = { index: 4 }; }) === 'dare');
  check('#level', visit((g) => g.open(LEVELS[7], g.world?.level || (g.load(7), g.world.level), 'post')) === '');
}
check('an address says nothing about doors it has not got', doorsOf(null).all === false && doorsOf({}).all === false);

console.log(failed ? `${failed} FAILED` : `${DOORS.length} doors open when they should`);
process.exit(failed ? 1 : 0);
