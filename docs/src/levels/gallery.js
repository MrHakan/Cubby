/**
 * The gallery: levels people made and sent in, for everybody to play.
 *
 * They are in one file, gallery.json, beside the game. Only the owner's say-so
 * puts one in (tools/gallery.mjs does the writing), but they come from
 * strangers all the same: the script reads them with what is in here, and so
 * does the game, all over again.
 */
import { build, pack, problem, proven, readDraft, unseal } from './workshop.js';

export const SITE = 'https://mrhakan.github.io/Cubby/';
export const MOST = 200;                      // levels in the gallery
export const LONGEST_CODE = 12000;            // characters in one of them
export const HEAVIEST = 900000;               // and in the whole file
const CODE = /^[01][A-Za-z0-9_-]{20,}$/;

/** Words from a stranger, fit to be shown: nothing invisible, nothing that turns the line round, no towers of accents. */
export const tidy = (text, most) => {
  const s = String(text).normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}\u115f\u1160\u3164\uffa0]/gu, ' ').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, most).join('').trim();
};

/** What makes it this level and no other: how it is drawn, whatever it is called. */
export const drawing = (d) => JSON.stringify([d.world, d.a, d.b, d.rope, d.rows]);

/** The drawing in a code, piece by piece, without playing it through. Enough for a picture of it. */
export async function look(code) {
  if (typeof code !== 'string' || code.length > LONGEST_CODE || !CODE.test(code)) throw new Error('not a code');
  const draft = readDraft(await unseal(code));
  draft.title = tidy(draft.title, 40);
  draft.signs = draft.signs.map((s) => tidy(s, 90));
  if (!draft.proof || problem(draft)) throw new Error('not finished');
  return draft;
}

/** A code as it goes into the gallery: read, played to the end, and packed again, so that nothing else is in it. */
export async function admit(code) {
  const draft = await look(code), [data, level] = build(draft), time = proven(level, draft.proof);
  if (time === null) throw new Error('not finished');
  const clean = await pack(draft);
  if (clean.length > LONGEST_CODE) throw new Error('not a code');
  return { draft, data, level, time, code: clean };
}

/** The file, with whatever makes no sense left out. Newest first. @returns {{n:number, code:string}[]} */
export function readGallery(text) {
  if (typeof text !== 'string' || text.length > HEAVIEST * 1.1) throw new Error('too big');
  const all = JSON.parse(text), seen = new Set(), out = [];
  if (all?.v !== 1 || !Array.isArray(all.levels)) throw new Error('no gallery');
  for (const k of all.levels) {
    if (out.length >= MOST) break;
    if (!Number.isSafeInteger(k?.n) || k.n < 1 || seen.has(k.n) || typeof k.code !== 'string' || k.code.length > LONGEST_CODE || !CODE.test(k.code)) continue;
    seen.add(k.n);
    out.push({ n: k.n, code: k.code });
  }
  return out;
}
/** One level to a line, so that a change to the file can be read. */
export const writeGallery = (list) => `{ "v": 1, "levels": [${list.map(({ n, code }) => `\n  ${JSON.stringify({ n, code })}`).join(',')}${list.length ? '\n' : ''}] }\n`;
