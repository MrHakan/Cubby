/**
 * Hang a level in the gallery, or take it down: what .github/workflows/gallery.yml runs.
 *
 *   node tools/gallery.mjs           act on the event in GITHUB_EVENT_PATH
 *   node tools/gallery.mjs --check   say whether the levels in docs/gallery.json still work
 *
 * What an issue says was written by a stranger. It is data here and nothing else: it is
 * never run, never printed, and all that is kept of it is a level that this game has read,
 * played through to the end and packed again itself.
 *
 *   adding the label      puts the level in, if whoever added it may write to the repository
 *   removing the label,
 *   closing, deleting or
 *   moving the issue      takes it out
 *
 * Nothing else does anything. Editing an issue changes nothing in the gallery, and neither
 * does opening it again: its author can do both, and nobody would have looked at the result.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { HEAVIEST, LONGEST_CODE, MOST, SITE, admit, drawing, look, readGallery, writeGallery } from '../docs/src/levels/gallery.js';

/** The label that lets a level in. No issue form may carry it: a form labels a stranger's issue by itself. */
export const LABEL = 'in the gallery';
const FILE = 'docs/gallery.json';
const same = (label) => String(label?.name).toLowerCase() === LABEL;

/** Something the owner should hear about, in words of our own. */
export class No extends Error {}

/**
 * The one level in an issue. It has to stand on a line by itself, in the open, and be the
 * only one: what the owner sees and clicks is what goes in, and nothing hidden beside it.
 */
export function findCode(body) {
  const text = typeof body === 'string' ? body : '';
  if (text.includes('<!--')) throw new No('There is a hidden comment in the issue. Look at its source before trusting it.');
  if ((text.match(/#level=/gi) || []).length > 1) throw new No('There is more than one level in the issue.');
  const line = text.split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith(`${SITE}#level=`));
  if (!line) throw new No('There is no link to a level on a line of its own.');
  const code = line.slice(`${SITE}#level=`.length);
  if (code.length > LONGEST_CODE) throw new No('The level is too big for the gallery.');
  if (!/^[01][A-Za-z0-9_-]+$/.test(code)) throw new No('The link is broken.');
  return code;
}

/** What an event asks for. @returns {'in'|'out'|null} */
export function wanted(event) {
  const { action, label, issue } = event;
  if (!Number.isSafeInteger(issue?.number) || issue.number < 1 || issue.pull_request) return null;
  if (action === 'labeled') return same(label) && issue.state === 'open' ? 'in' : null;
  if (action === 'unlabeled') return same(label) ? 'out' : null;
  return ['closed', 'deleted', 'transferred'].includes(action) ? 'out' : null;
}

/** A list with this level in it. */
export async function hang(list, n, code) {
  let got;
  try { got = await admit(code); } catch { throw new No('The game can’t read this level, or its maker’s run does not finish it.'); }
  const mine = drawing(got.draft);
  for (const k of list) {
    if (k.n === n) continue;
    const other = await look(k.code).catch(() => null);
    if (other && drawing(other) === mine) throw new No(`This level is in the gallery already, from issue ${k.n}.`);
  }
  const entry = { n, code: got.code }, there = list.some((k) => k.n === n);
  if (!there && list.length >= MOST) throw new No(`The gallery is full: ${MOST} levels. Take one down first.`);
  const next = there ? list.map((k) => (k.n === n ? entry : k)) : [entry, ...list];
  if (writeGallery(next).length > HEAVIEST) throw new No('The gallery’s file is full. Take a level down first.');
  return next;
}
export const takeDown = (list, n) => list.filter((k) => k.n !== n);

/**
 * From an event to a new file, by way of GitHub's API: its file is compared and replaced in
 * one go, so two of these at once can't undo each other.
 * @param {{event:object, repo:string, token:string, api?:string, fetch?:typeof fetch, pause?:(ms:number)=>Promise<void>}} o
 * @returns {Promise<{changed:boolean, said:string}>}
 */
export async function act({ event, repo, token, api = 'https://api.github.com', fetch = globalThis.fetch, pause = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
  const want = wanted(event);
  if (!want) return { changed: false, said: 'Nothing to do.' };
  const ask = (path, more = {}) => fetch(`${api}/repos/${repo}/${path}`, { ...more, headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'x-github-api-version': '2022-11-28', ...(more.body ? { 'content-type': 'application/json' } : {}) } });
  const { number: n, body } = event.issue;
  let code = null;
  if (want === 'in') {
    // The label alone proves nothing: whoever put it there has to be allowed to change the game.
    const who = event.sender?.login, r = typeof who === 'string' && who ? await ask(`collaborators/${encodeURIComponent(who)}/permission`) : null;
    const may = r?.ok ? (await r.json()).permission : 'none';
    if (may !== 'admin' && may !== 'write') throw new No('Whoever added the label may not write to this repository.');
    code = findCode(body);
  }
  for (let round = 0; round < 6; round++) {
    if (round) await pause(500 * 2 ** round);
    const r = await ask(`contents/${FILE}?ref=main`);
    if (!r.ok) throw new Error(`reading the gallery: ${r.status}`);
    const file = await r.json(), was = Buffer.from(file.content, 'base64').toString('utf8'), list = readGallery(was);
    const next = want === 'in' ? await hang(list, n, code) : takeDown(list, n), text = writeGallery(next);
    if (text === writeGallery(list)) return { changed: false, said: want === 'in' ? 'It is in the gallery already.' : 'It was not in the gallery.' };
    const put = await ask(`contents/${FILE}`, { method: 'PUT', body: JSON.stringify({ message: want === 'in' ? `Gallery: a level from issue ${n}` : `Gallery: without the level from issue ${n}`, content: Buffer.from(text).toString('base64'), sha: file.sha, branch: 'main' }) });
    if (put.ok) return { changed: true, said: want === 'in' ? `The level from issue ${n} is in the gallery now: ${next.length} in all.` : `The level from issue ${n} is out of the gallery: ${next.length} left.` };
    // Somebody was quicker. Look again.
    if (put.status !== 409) throw new Error(`writing the gallery: ${put.status}`);
  }
  throw new Error('writing the gallery: somebody else was always quicker');
}

async function check() {
  const list = readGallery(readFileSync(new URL('../docs/gallery.json', import.meta.url), 'utf8'));
  let bad = 0;
  for (const { n, code } of list) await admit(code).catch(() => { bad++; console.log(`  the level from issue ${n} can no longer be finished`); });
  console.log(`${list.length} levels in the gallery, ${bad} of them broken`);
  return bad ? 1 : 0;
}

async function main() {
  const { GITHUB_EVENT_PATH, GITHUB_REPOSITORY, GITHUB_API_URL, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY, GH_TOKEN } = process.env;
  const tell = (said) => { console.log(said); if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${said}\n`); };
  try {
    const { changed, said } = await act({ event: JSON.parse(readFileSync(GITHUB_EVENT_PATH, 'utf8')), repo: GITHUB_REPOSITORY, token: GH_TOKEN, api: GITHUB_API_URL });
    if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `changed=${changed}\n`);
    tell(said);
    return 0;
  } catch (err) {
    // Only what we wrote ourselves: anything else might quote the issue.
    tell(err instanceof No ? `Not in the gallery. ${err.message}` : /^(reading|writing) the gallery: /.test(err.message) ? err.message : 'Something went wrong.');
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(await (process.argv.includes('--check') ? check() : main()));
