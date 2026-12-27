/**
 * Something is wrong, or could be better: a picture of the game and a few lines
 * about where it was, ready for an issue on GitHub.
 *
 * Nothing is sent from here. Whoever reports it sees all of it first, and posts it
 * themselves. It is public, so there is nothing in it about who they are or who
 * they play with, and no room's name.
 *
 * The labels are in the forms (.github/ISSUE_TEMPLATE), not in the address: from
 * somebody who may not label things here, GitHub answers such an address with 404.
 */
import { LEVELS } from '../levels/index.js';
import { pieceAt } from '../levels/party.js';

export const HOUSE = 'https://github.com/MrHakan/Cubby';
export const FORMS = ['level', 'rope', 'boss', 'workshop', 'idea'];
export const LONGEST = 5600;                    // characters in an address. GitHub turns longer ones away at about 8000

/** The last few things that went wrong without anybody saying so. */
export const mishaps = [];
export function listen(where = window) {
  const note = (what) => { const text = String(what?.message || what || '?').slice(0, 160), last = mishaps.at(-1); if (last?.text === text) last.n++; else mishaps.push({ text, at: String(what?.stack || '').split('\n').find((l) => /\.js/.test(l))?.replace(/^.*\/(src\/[^)]*).*$/, '$1').trim().slice(0, 80) || '', n: 1 }); if (mishaps.length > 5) mishaps.shift(); };
  where.addEventListener('error', (e) => note(e.error || e.message));
  where.addEventListener('unhandledrejection', (e) => note(e.reason));
}

/** Which form fits. */
export function formFor(game, idea = false) {
  if (idea) return 'idea';
  if (game.world?.level.boss) return 'boss';
  return ['made', 'post'].includes(game.kind) ? 'workshop' : game.kind === 'rope' ? 'rope' : 'level';
}

const place = (game) => {
  const { kind, meta } = game;
  return kind === 'rope' ? (meta.day ? `Rope of day ${meta.day}` : `Rope ${meta.nthRope + 1}`) : kind === 'daily' ? `Daily ${meta.day}` : kind === 'made' || kind === 'post' ? 'Made level' : LEVELS.includes(meta) ? meta.id : 'Title';
};

/** How the last few hundred frames went. `list` is seconds each of them took. */
export function pace(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b), at = (k) => s[Math.min(s.length - 1, Math.floor(s.length * k))];
  return { fps: Math.round(1 / at(0.5)), slow: Math.round(at(0.95) * 1000), worst: Math.round(s.at(-1) * 1000) };
}

/** What happened to be going on, one thing to a line. Always in English: it is for whoever mends it. */
export function facts({ game, renderer, device, lang, version, browser, screen: size }) {
  const w = game.world, s = w.s, L = w.level, room = L.pieces ? pieceAt(L, s.x) : null, f = (v) => v.toFixed(1), out = [];
  const net = game.net, friends = net ? [...net.friends.values()] : [], p = pace(game.frames.slice()), b = s.boss;
  out.push(`Cubby ${version || '?'}, ${lang}`);
  out.push(`${place(game)}${game.meta.title ? ` "${game.meta.title}"` : ''}${L.party > 1 ? `, drawn for ${L.party}` : ''}${game.round ? `, start ${game.round}` : ''}, ${game.mode}`);
  out.push(`at ${f(s.x)}, ${f(s.y)}${room ? ` (room ${room.key}, ${f(s.x - room.x)} in)` : ''}; ${s.big ? 'big' : 'small'}, ${s.dead > 0 ? 'dead' : s.rail >= 0 ? 'on a string' : s.horn >= 0 ? 'in a horn' : s.ground ? 'standing' : 'in the air'}${s.g < 0 ? ', upside down' : ''}; moving ${f(s.vx)}, ${f(s.vy)}`);
  out.push(`clock ${f(w.time)} s, notes ${w.notesTaken}/${w.notesTotal}, deaths ${s.deaths}, solved ${w.solved}`);
  if (b) out.push(`boss ${L.boss.kind}: ${b.mode} ${b.stage}, at ${f(b.x)}, hits ${b.hits}/${L.boss.hits}`);
  if (friends.length) out.push(`with ${friends.length}: our line ${net.office.line?.ms ?? '?'} ms, theirs ${friends.map((k) => `${k.line ?? '?'} ms${net.beside(k) ? '' : ' (elsewhere)'}`).join(', ')}`);
  if (w.ropes?.length) out.push(`rope: ${w.ropes.map((r) => `${f(Math.hypot(r.x - s.x, r.y - s.y))} away, pull ${f(r.strain || 0)}`).join('; ')}`);
  const { speed, shells, safe } = game.save.settings;
  if (speed < 1 || shells || safe) out.push(`helping hands: ${[speed < 1 && `${Math.round(speed * 100)}%`, shells && 'shells', safe && 'nothing hurts'].filter(Boolean).join(', ')}`);
  if (p) out.push(`${p.fps} frames a second, one in twenty takes ${p.slow} ms, the longest ${p.worst} ms; drawn at ${Math.round(renderer.scale * 100)}%, ${renderer.quality ? 'full' : 'less'} detail${game.tempo?.rate ? `, a screen of ${Math.round(1 / game.tempo.rate)} a second` : ''}${game.tempo?.half ? ', held at thirty' : ''}`);
  out.push(`${size}, ${device}`, browser);
  for (const m of mishaps) out.push(`error${m.n > 1 ? ` x${m.n}` : ''}: ${m.text}${m.at ? ` (${m.at})` : ''}`);
  // A level nobody else has can only be looked at if it comes along.
  if (game.kind === 'post' && game.meta.code?.length < 2600) out.push(`#level=${game.meta.code}`);
  return out.join('\n');
}

/** Where a new issue begins, filled in as far as we can. */
export function address(form, title, text) {
  const q = (t) => `${HOUSE}/issues/new?${new URLSearchParams({ template: `${form}.yml`, title, facts: t })}`;
  let url = q(text);
  // Whatever is too long goes from the end, a line at a time.
  for (let lines = text.split('\n'); url.length > LONGEST && lines.length > 1; url = q(lines.join('\n'))) lines = lines.slice(0, -1);
  return url;
}
export const titleFor = (game, idea) => (idea ? '' : `${place(game)}: `);
