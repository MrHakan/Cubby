/** Catch the drawing mistakes the solver is happy to play around. */
import { LEVELS, getLevel } from '../docs/src/levels/index.js';
import { T } from '../docs/src/sim/level.js';
import { readFileSync } from 'node:fs';

import { partyOf } from '../docs/src/levels/party.js';
import { ROPES, getRope } from '../docs/src/levels/ropes.js';

let bad = 0;
const say = (id, msg) => { bad++; console.log(`  ${id}  ${msg}`); };
const layouts = (list, get) => list.flatMap((L, i) => [1, 2, 3, 4].map((n) => [n > 1 ? { ...L, id: `${L.id}/${n}` } : L, partyOf(get(i), n)]));
for (const [L, l] of [...layouts(LEVELS, getLevel), ...layouts(ROPES, getRope)]) {
  const { w, h, tiles } = l, more = l.duets.length;
  const at = (x, y) => (y < 0 ? tiles[x] : x < 0 || x >= w || y >= h ? T.SOLID : tiles[y * w + x]);
  const firm = (t) => [T.SOLID, T.SLICK, T.SLAB_HI, T.SLAB_LO, T.CRACK, T.KEY].includes(t);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = at(x, y);
    const base = { [T.THORN_U]: [0, -1], [T.PISTON]: [0, -1], [T.SPRING]: [0, -1], [T.DRUM]: [0, -1], [T.SHEATH]: [0, -1], [T.PLATE_A]: [0, -1], [T.PLATE_B]: [0, -1], [T.THORN_D]: [0, 1], [T.THORN_L]: [1, 0], [T.THORN_R]: [-1, 0] }[t];
    if (base && !firm(at(x + base[0], y + base[1])) && !(t === T.SPRING && at(x, y - 1) === T.PLANK)) say(L.id, `tile ${t} at ${x},${y} is attached to nothing`);
  }
  const stand = (p, what) => { const t = at(Math.floor(p.x), Math.floor(p.y) - 1); if (!firm(t) && t !== T.PLANK) say(L.id, `${what} at ${p.x},${p.y} has no floor`); };
  stand(l.spawn, 'start');
  // The way out: floor at the right-hand edge, solid underneath, clear above.
  const X = w - 1, E = l.exit.y;
  if (!firm(at(X, E - 1))) say(L.id, 'nothing to stand on at the way out');
  if (firm(at(X, E)) || firm(at(X, E + 1)) || firm(at(X, E + 2))) say(L.id, 'the way out is walled up');
  // The way in: a level road, with nothing on it, onto the floor Cubby starts on.
  for (let x = 0; x < l.entry.len; x++) if (!firm(at(x, l.entry.y - 1)) || at(x, l.entry.y)) say(L.id, `the road in is broken at ${x}`);
  if (Math.floor(l.spawn.y) !== l.entry.y) say(L.id, `starts at height ${Math.floor(l.spawn.y)} but the road comes in at ${l.entry.y}`);
  for (let x = l.entry.len; x < l.spawn.x; x++) if (firm(at(x, l.entry.y)) || firm(at(x, l.entry.y + 1))) say(L.id, 'the road in is blocked');
  l.bells.forEach((b) => stand(b, 'bell'));
  l.walkers.forEach((b) => stand(b, 'hushling'));
  if (!L.rope && l.graces.length !== 1) say(L.id, `${l.graces.length} grace notes`);
  if (l.boss) stand({ x: l.boss.x, y: l.boss.y + 0.5 }, 'boss');
  if (l.notes.length < 3 + (l.redrawn ? 0 : more) || l.notes.length > (L.rope ? 8 : 5) + more) say(L.id, `${l.notes.length} notes`);
  l.holds.forEach((b) => stand({ x: b.x, y: b.y }, 'plate'));
  l.stands.forEach((b) => stand({ x: b.x, y: b.y }, 'mark'));
  // Every layout has to agree on which note is which.
  if (l.noteIds && (new Set(l.noteIds).size !== l.notes.length || l.noteIds.some((k) => k < 0 || k > 15))) say(L.id, `notes numbered ${l.noteIds}`);
  if (l.channels.length > 16) say(L.id, `${l.channels.length} channels`);
}
// The pages a link opens on: somebody else's program reads these, and only once.
for (const [dir, lang] of [['.', 'en'], ['gel', 'tr'], ['join', 'en'], ['gec', 'tr'], ['beat', 'en']]) {
  const html = readFileSync(new URL(`../docs/${dir}/index.html`, import.meta.url), 'utf8'), has = (k) => html.match(new RegExp(`(?:property|name)="${k}" content="([^"]+)"`))?.[1];
  for (const k of ['og:title', 'og:description', 'og:image', 'og:image:alt', 'og:url', 'twitter:card']) if (!has(k)) say(dir, `no ${k}`);
  if (!html.includes(`<html lang="${lang}">`)) say(dir, 'speaks another language');
  const jpg = readFileSync(new URL(`../docs/${has('og:image').split('/Cubby/')[1]}`, import.meta.url));
  if (jpg.length > 300000) say(dir, `its picture is ${jpg.length} bytes, too big for some`);
}
// Every word in the game has a Turkish one, with the same {blanks} in it.
{
  const { TR } = await import('../docs/src/lang/tr.js');
  const { WORLDS } = await import('../docs/src/levels/index.js');
  const { FRIENDS, FREED } = await import('../docs/src/levels/friends.js');
  const { COATS } = await import('../docs/src/render/cubby.js');
  const { NAMES } = await import('../docs/src/levels/daily.js');
  const { SECONDS, getKnot } = await import('../docs/src/levels/knot.js');
  const { STICKERS } = await import('../docs/src/core/stickers.js');
  const { DOORS } = await import('../docs/src/core/doors.js');
  const { PIECES } = await import('../docs/src/levels/workshop.js');
  const read = (p) => readFileSync(new URL(`../docs/${p}`, import.meta.url), 'utf8');
  const blanks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  const main = ['src/main.js', 'src/ui/workshop.js', 'src/ui/gallery.js', 'src/ui/editor.js', 'src/ui/extras.js', 'src/ui/portal.js', 'src/render/lessons.js'].map(read).join('\n'), page = read('index.html').split('<body>')[1].replace(/<script[\s\S]*|<noscript>.*<\/noscript>|<select name="lang"[\s\S]*?<\/select>/g, '');
  const words = new Set([
    ...LEVELS.map((l) => l.title), ...NAMES.flat(), ...DOORS.map((d) => d.name), ...SECONDS, ...Array.from({ length: 60 }, (_, d) => getKnot(d + 1)[1].signs.concat(partyOf(getKnot(d + 1)[1], 2).signs).map((s) => s.text)).flat(), ...STICKERS.flatMap((s) => [s.name, s.how]), ...PIECES.flatMap(([d, list]) => [d, ...list.map(([, name]) => name)]),
    'Rub out', 'Move along', 'Drums', 'Bass', 'Chords', 'Sparkle', 'Melody', 'Last song', 'Next song', 'Song', 'World',
    ...[...read('src/levels/workshop.js').matchAll(/return '([^']+ [^']+)';/g)].map((m) => m[1]), ...LEVELS.flatMap((l) => [1, 2, 3].flatMap((n) => partyOf(getLevel(l.index), n).signs.map((s) => s.text))), 'Solo', 'Duet', 'Trio', 'Quartet',
    ...ROPES.flatMap((L, i) => [L.title, ...[1, 2, 3, 4].flatMap((n) => partyOf(getRope(i), n).signs.map((s) => s.text))]),
    ...WORLDS.flatMap((w) => [w.name, w.note]), ...COATS.map((c) => c.name),
    ...FRIENDS.flatMap((f) => [f.name, ...f.lines]), ...Object.values(FREED), 'jump', 'size', 'stick',
    ...[...main.matchAll(/\bt\(([^;]*?)\)/g)].flatMap((m) => [...m[1].matchAll(/'((?:[^'\\]|\\.)+)'/g)].map((k) => k[1].replace(/\\'/g, "'"))),
    ...[...page.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim()).filter((s) => /[a-z]{2}/i.test(s) && s !== 'Cubby' && s !== 'Esc'),
    ...[...page.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]),
  ]);
  for (const w of words) {
    if (!(w in TR)) say('tr', `missing: ${w}`);
    else if (blanks(w) !== blanks(TR[w])) say('tr', `blanks differ: ${w}`);
  }
  for (const k of Object.keys(TR)) if (!words.has(k)) say('tr', `no longer used: ${k}`);
}
console.log(bad ? `${bad} problems` : `${LEVELS.length} levels clean`);
process.exit(bad ? 1 : 0);
