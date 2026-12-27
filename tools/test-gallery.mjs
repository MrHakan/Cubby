/**
 * The gallery: what gets in, what doesn't, and who may say so. GitHub is a
 * few lines in here; the events are made up. Nothing leaves this machine.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { solve } from './solver.mjs';
import { LABEL, act, findCode, hang } from './gallery.mjs';
import { LONGEST_CODE, MOST, SITE, admit, look, readGallery, tidy, writeGallery } from '../docs/src/levels/gallery.js';
import { build, folded, fresh, pack, seal, unpack, unseal } from '../docs/src/levels/workshop.js';
import { CARRIED, World } from '../docs/src/sim/world.js';
import { Recorder } from '../docs/src/sim/replay.js';
import { read as readSave, bundle, merge } from '../docs/src/core/carry.js';

let failed = 0, checks = 0;
const check = (name, ok, detail = '') => { checks++; if (!ok) { failed++; console.log(`  FAIL ${name} ${detail}`); } };
const root = fileURLToPath(new URL('../', import.meta.url)), at = (p) => readFileSync(join(root, p), 'utf8');

/** A level, finished by the solver. `gap` makes each another one. */
function made(title, { gap = 10, ...more } = {}) {
  const d = { ...fresh(gap % 6), title, ...more };
  d.rows = d.rows.map((r, y) => (y === 5 ? `${' '.repeat(gap)}*${' '.repeat(47 - gap)}` : y === 3 ? ' '.repeat(48) : r));
  const level = build(d)[1], r = solve(level, { budget: 60000 }), rec = new Recorder(), w = new World(level);
  if (!r.ok) throw new Error('the solver could not finish it');
  for (const m of r.inputs) rec.push(m);
  // The solver stops at the line. Whoever plays walks on for a moment.
  for (let i = 0; i < 240; i++) rec.push(2);
  d.proof = { from: Object.fromEntries([...CARRIED, 'x', 'y', 'g'].map((k) => [k, w.s[k]])), keys: rec.toString() };
  return d;
}
const link = (code) => `${SITE}#level=${code}`;
const form = (code) => `### Bölümün bağlantısı / Link to the level\r\n\r\n${link(code)}\r\n`;
const event = (n, body, more = {}) => ({ action: 'labeled', label: { name: LABEL }, issue: { number: n, state: 'open', body, title: 'x', labels: [{ name: LABEL }] }, sender: { login: 'owner', type: 'User' }, ...more });
/** As much of GitHub as is needed. */
function hub(list = [], { rights = { owner: 'admin', helper: 'write', passer: 'read' }, rush = 0 } = {}) {
  const h = { text: writeGallery(list), rev: 1, puts: 0, asked: [], messages: [] };
  const reply = (status, what) => ({ ok: status < 300, status, json: async () => what });
  h.fetch = async (url, o = {}) => {
    const path = new URL(url).pathname.replace('/repos/o/r/', '');
    h.asked.push(`${o.method || 'GET'} ${path}`);
    const who = /^collaborators\/([^/]+)\/permission$/.exec(path);
    if (who) return rights[decodeURIComponent(who[1])] ? reply(200, { permission: rights[decodeURIComponent(who[1])] }) : reply(404, {});
    if (path !== 'docs/gallery.json' && path !== 'contents/docs/gallery.json') return reply(404, {});
    if (o.method !== 'PUT') return reply(200, { sha: `s${h.rev}`, content: Buffer.from(h.text).toString('base64').replace(/(.{60})/g, '$1\n') });
    // Somebody else got in between.
    if (rush-- > 0) { h.rev++; h.text = writeGallery([{ n: 9000 + rush, code: spare }, ...readGallery(h.text)]); }
    const b = JSON.parse(o.body);
    if (b.sha !== `s${h.rev}`) return reply(409, {});
    if (b.branch !== 'main') return reply(422, {});
    h.rev++; h.puts++; h.text = Buffer.from(b.content, 'base64').toString(); h.messages.push(b.message);
    return reply(200, {});
  };
  h.act = (e) => act({ event: e, repo: 'o/r', token: 't', api: 'https://api.test', fetch: h.fetch, pause: async () => {} }).then((r) => ({ ...r, ok: true }), (err) => ({ ok: false, changed: false, said: err.message }));
  Object.defineProperty(h, 'list', { get: () => readGallery(h.text) });
  return h;
}

const good = made('Köprü'), other = made('Öteki', { gap: 14 }), code = await pack(good), second = await pack(other), spare = await pack(made('Araya giren', { gap: 18 }));

// --- in, and out again
{
  const h = hub();
  let r = await h.act(event(7, form(code)));
  check('a good level gets in', r.changed && h.list.length === 1 && h.list[0].n === 7, r.said);
  const got = await unpack(h.list[0].code);
  check('and it is the level that was sent', got.draft.rows.join() === good.rows.join() && got.draft.title === 'Köprü' && got.time > 0);
  check('nothing about the sender is kept', Object.keys(JSON.parse(h.text).levels[0]).join() === 'n,code' && !h.messages.join().includes('owner'));
  r = await h.act(event(7, form(code))); check('twice is once', r.ok && !r.changed && h.puts === 1, r.said);
  r = await h.act(event(8, form(second), { sender: { login: 'helper' } })); check('the newest hangs first', r.changed && h.list.map((k) => k.n).join() === '8,7', r.said);
  r = await h.act(event(9, form(code))); check('the same level from another issue does not', !r.ok && h.list.length === 2 && /already/.test(r.said), r.said);
  r = await h.act(event(9, form(await pack({ ...good, title: 'Another name' })))); check('nor under another name', !r.ok && h.list.length === 2, r.said);
  r = await h.act(event(7, form(spare))); check('the label put on again takes the level as it is now', r.changed && h.list.map((k) => k.n).join() === '8,7' && (await look(h.list[1].code)).title === 'Araya giren', r.said);
  r = await h.act(event(7, '', { action: 'unlabeled' })); check('without the label it is out', r.changed && h.list.map((k) => k.n).join() === '8', r.said);
  r = await h.act(event(7, '', { action: 'unlabeled' })); check('and not twice', r.ok && !r.changed);
  for (const action of ['closed', 'deleted', 'transferred']) { const g = hub([{ n: 7, code }]), q = await g.act(event(7, form(code), { action, label: undefined })); check(`${action}: out`, q.changed && !g.list.length, q.said); }
  for (const action of ['edited', 'reopened', 'opened', 'assigned']) { const g = hub(), q = await g.act(event(7, form(code), { action, label: undefined })); check(`${action}: nothing`, q.ok && !q.changed && !g.asked.length); }
  for (const name of ['made level', 'bug', 'in the gallery ', undefined]) { const g = hub(), q = await g.act(event(7, form(code), { label: { name } })); check(`the label "${name}" is not the one`, !q.changed && !g.asked.length); }
  const g = hub([{ n: 7, code }]); await g.act(event(7, '', { action: 'unlabeled', label: { name: 'bug' } })); check('another label coming off changes nothing', g.list.length === 1);
  check('a closed issue does not get in', !(await hub().act({ ...event(7, form(code)), issue: { ...event(7, form(code)).issue, state: 'closed' } })).changed);
}

// --- who may say so
for (const login of ['passer', 'nobody', '', undefined, '../../x', 'owner/permission?']) {
  const h = hub(), r = await h.act(event(7, form(code), { sender: { login } }));
  check(`"${login}" may not`, !r.ok && !h.puts && !h.list.length, r.said);
}
check('and without a sender nobody may', !(await hub().act(event(7, form(code), { sender: undefined }))).ok);
check('a label from no form', readdirSync(join(root, '.github/ISSUE_TEMPLATE')).every((f) => !at(`.github/ISSUE_TEMPLATE/${f}`).toLowerCase().includes(LABEL)));

// --- two at once
{
  const h = hub([], { rush: 2 }), r = await h.act(event(7, form(code)));
  check('somebody quicker is not overwritten', r.changed || /already|gallery/.test(r.said), r.said);
  check('all of them are there', h.list.some((k) => k.n === 7) && h.list.some((k) => k.n >= 9000), h.list.map((k) => k.n).join());
  const never = hub([], { rush: 99 }); check('it gives up in the end', !(await never.act(event(7, form(code)))).ok && !never.puts);
}

// --- what is not a level
const seals = async (change) => { const d = folded(good); change(d); return seal(d); };
const BAD = {
  'nothing': '', 'words': 'please add my level', 'no body at all': null, 'half a code': form(code.slice(0, code.length / 2)), 'one letter wrong': form(`${code.slice(0, 60)}${code[60] === 'A' ? 'B' : 'A'}${code.slice(61)}`),
  'not base64': form('1<script>'), 'another site': form(code).replace('mrhakan.github.io', 'example.com'), 'a link in disguise': `[${link(second)}](${link(code)})`, 'two levels': `${form(code)}\n${form(second)}`,
  'one behind a comment': `${form(code)}<!-- hello -->`, 'words behind the link': `${link(code)} and more`, 'a level inside a comment': `<!--\n${link(code)}\n-->`,
  'never finished': form(await pack({ ...good, proof: null })), 'a run that stops halfway': form(await pack({ ...good, proof: { ...good.proof, keys: good.proof.keys.split('.').slice(0, 2).join('.') } })),
  'a run from beside the way out': form(await pack({ ...good, proof: { ...good.proof, from: { ...good.proof.from, x: 80 } } })), 'someone else’s run': form(await pack({ ...good, rows: good.rows.map((r, y) => (y > 2 && y < 16 ? `${r.slice(0, 30)}#${r.slice(31)}` : r)) })),
  'no note': form(await seals((d) => { d.r = d.r.map((r) => r.replace('*', '')); })), 'unknown pieces': form(await seals((d) => { d.r[4] = '<b>'; })), 'a wide one': form(await seals((d) => { d.n = 5000; })), 'a tall one': form(await seals((d) => { d.r.push('#'); })),
  'a title that is no text': form(await seals((d) => { d.t = { toString: 'x' }; })), 'a world there is not': form(await seals((d) => { d.w = '__proto__'; })), 'a list': form(await seal([1, 2])), 'a number': form(`0${Buffer.from('12345678901234567890').toString('base64url')}`),
  'a run as long as a day': form(await seals((d) => { d.k = '2zzzz.'.repeat(500); })), 'a bomb': form(await seal({ ...folded(good), x: 'a'.repeat(199000) }).then(async () => `1${Buffer.from(await new Response(new Blob([new Uint8Array(5e6)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()).toString('base64url')}`)),
  'a huge one': form(`1${'A'.repeat(LONGEST_CODE)}`),
};
for (const [what, body] of Object.entries(BAD)) {
  const h = hub(), t0 = Date.now(), r = await h.act(event(7, body));
  check(`refused: ${what}`, !r.ok && !h.puts, r.said); check(`quickly: ${what}`, Date.now() - t0 < 5000);
  check(`and said in our own words: ${what}`, /^[A-Z][A-Za-z ,.:’0-9]+$/.test(r.said), r.said);
}
{
  // As heavy as it may be: every column full, twenty minutes of buttons.
  const d = { ...good, rows: good.rows.map((r, y) => (y < 3 ? '#'.repeat(200) : (y === 5 ? '*' : ' ').padEnd(200, y % 2 ? '1' : '_'))), proof: { ...good.proof, keys: '2zzzz'.replace('zzzz', (143999).toString(36)) } };
  const t0 = Date.now(); await admit(await pack(d)).catch(() => {}); check('twenty minutes are played through in a few seconds', Date.now() - t0 < 60000, `${Date.now() - t0} ms`);
}

// --- what else comes along
{
  const more = await seals((d) => { d.evil = 'x'.repeat(500); d.name = 'somebody'; d.f.extra = 'y'; }), r = await admit(more), inside = await unseal(r.code);
  check('nothing travels with it', !('evil' in inside) && !('name' in inside) && !('extra' in inside.f) && r.code === (await admit(code)).code);
  for (const [title, want] of [['<img src=x onerror=alert(1)>', '<img src=x onerror=alert(1)>'], ['a\u202Eb\u200Bc\u0000d', 'a b c d'], ['  \n\t ', ''], ['$(rm -rf /) `id` ${{ secrets.X }}', '$(rm -rf /) `id` ${{ secrets.X }}'], ['x'.repeat(5000), 'x'.repeat(40)], [`Z${'\u0301\u0302\u0303\u0304'.repeat(9)}`, null], ['Çığ üşümüş İğne', 'Çığ üşümüş İğne'], ['\u3164\u3164', ''], ['::set-output name=changed::true', '::set-output name=changed::true']]) {
    const h = hub(), q = await h.act(event(7, form(await seals((d) => { d.t = title; })))), got = q.changed ? (await look(h.list[0].code)).title : null;
    check(`a title: ${JSON.stringify(title).slice(0, 40)}`, q.changed && (want === null ? [...got].length <= 4 : got === want), `${q.said} ${JSON.stringify(got)}`);
    check('and nobody repeats it', !title.trim() || (!q.said.includes(title) && !h.messages.join().includes(title)));
  }
  check('emoji are not cut in half', tidy('😀'.repeat(50), 40) === '😀'.repeat(40) && !/\p{Cs}/u.test(tidy(`${'x'.repeat(39)}😀`.slice(0, 40), 40)));
  const signs = await look(await seals((d) => { d.s = ['a\u202Eb', '<b>x</b>', 'y'.repeat(500)]; })); check('signs are tidied too', signs.signs[0] === 'a b' && signs.signs[2].length === 90);
}

// --- full
{
  const list = Array.from({ length: MOST }, (_, i) => ({ n: 100 + i, code: spare })), says = await hang(list, 7, code).then(() => '', (e) => e.message);
  check('there is an end to the walls', /full/.test(says), says);
  const heavy = Array.from({ length: 80 }, (_, i) => ({ n: 100 + i, code: `1${'A'.repeat(LONGEST_CODE - 1)}` })); check('and to the file', /full/.test(await hang(heavy, 7, code).then(() => '', (e) => e.message)));
}

// --- the file, as the game reads it: not trusted either
{
  const list = [{ n: 2, code }, { n: 1, code: second }], file = writeGallery(list);
  check('written and read', JSON.stringify(readGallery(file)) === JSON.stringify(list));
  const odd = readGallery(JSON.stringify({ v: 1, levels: [null, 5, {}, { n: 1 }, { n: '1', code }, { n: -1, code }, { n: 1.5, code }, { n: 3, code: '<b>' }, { n: 3, code: 7 }, { n: 4, code, by: 'x' }, { n: 4, code: second }, { n: 5, code: `1${'A'.repeat(LONGEST_CODE)}` }] }));
  check('what makes no sense is left out', JSON.stringify(odd) === JSON.stringify([{ n: 4, code }]), JSON.stringify(odd).slice(0, 200));
  check('no more than fit', readGallery(JSON.stringify({ v: 1, levels: Array.from({ length: 5000 }, (_, i) => ({ n: i + 1, code: '1'.repeat(30) })) })).length === MOST);
  for (const text of ['', '[]', 'null', '{"v":2,"levels":[]}', '{"v":1}', '<html>', `{"v":1,"levels":[]${' '.repeat(2e6)}}`]) { let ok = false; try { readGallery(text); } catch { ok = true; } check(`no gallery: ${text.slice(0, 20)}`, ok); }
  const now = readGallery(at('docs/gallery.json')); check('the one we have is in order', at('docs/gallery.json') === writeGallery(now));
  let broken = 0; for (const k of now) await admit(k.code).catch(() => { broken++; console.log(`  note: the level from issue ${k.n} can no longer be finished. The game says so if somebody opens it`); });
  check('it is not in the offline copy', !at('docs/sw.js').includes('gallery.json'));
}

// --- the script as the workflow runs it, with a file for an event
{
  const dir = mkdtempSync(join(tmpdir(), 'cubby-')), run = (e) => {
    const p = (f) => join(dir, f); for (const f of ['out', 'sum']) writeFileSync(p(f), ''); writeFileSync(p('event.json'), typeof e === 'string' ? e : JSON.stringify(e));
    const r = spawnSync(process.execPath, [join(root, 'tools/gallery.mjs')], { encoding: 'utf8', env: { PATH: process.env.PATH, GITHUB_EVENT_PATH: p('event.json'), GITHUB_REPOSITORY: 'o/r', GITHUB_API_URL: 'http://127.0.0.1:9', GITHUB_OUTPUT: p('out'), GITHUB_STEP_SUMMARY: p('sum'), GH_TOKEN: 'secret-token' } });
    return { ...r, wrote: readFileSync(p('out'), 'utf8'), all: r.stdout + r.stderr + readFileSync(p('sum'), 'utf8') };
  };
  let r = run(event(7, 'x', { action: 'edited' })); check('nothing to do is fine', r.status === 0 && r.wrote === 'changed=false\n', r.all);
  r = run(event(7, '::error::boo')); check('no line to GitHub: it fails, and says little', r.status === 1 && !r.wrote && !r.all.includes('boo') && !r.all.includes('secret-token'), r.all);
  r = run('{"action": "::error::boo'); check('nor does it repeat a broken event', r.status === 1 && !r.all.includes('boo'), r.all);
  rmSync(dir, { recursive: true });
}

// --- the workflow itself
{
  const y = at('.github/workflows/gallery.yml'), lines = y.split('\n').filter((l) => !/^\s*#/.test(l)), uses = lines.filter((l) => l.includes('uses:'));
  check('everything it uses is pinned', uses.length > 0 && uses.every((l) => /@[0-9a-f]{40} # v/.test(l)));
  check('only our own things in ${{ }}', [...lines.join('\n').matchAll(/\$\{\{([^}]*)\}\}/g)].every((m) => ['github.event.issue.number', 'github.token', 'steps.act.outputs.changed'].includes(m[1].trim())));
  check('nothing from outside in a command', lines.filter((l) => l.includes('run:')).every((l) => !l.includes('${{')));
  check('it runs for issues only', /\non:\n  issues:\n    types:/.test(y) && !/pull_request|issue_comment|workflow_run/.test(lines.join('\n')));
  check('no permission it does not need', /\npermissions: \{\}\n/.test(y) && [...y.matchAll(/^\s+([a-z-]+): write$/gm)].map((m) => m[1]).join() === 'contents,actions');
  check('from main', /ref: main\n\s+persist-credentials: false/.test(y) && y.includes("'in the gallery'") && LABEL === 'in the gallery');
  const pages = at('.github/workflows/pages.yml'); check('the site is still checked before it goes out, however it is asked to', pages.includes('workflow_dispatch:') && pages.includes('tools/test-gallery.mjs') && pages.includes('needs: build'));
}

// --- your own times in them go along to another device
{
  const p = 'ab'.repeat(8), blank = { levels: {}, ropes: {}, teams: {}, runs: {}, stickers: {}, tally: {}, daily: { log: {}, run: null }, settings: {}, made: [], posts: {} }, there = readSave(JSON.parse(JSON.stringify(bundle({ ...blank, posts: { [p]: 12.5 } }))));
  check('times go along', there.posts[p] === 12.5 && merge({ ...blank, posts: { [p]: 13 } }, there).data.posts[p] === 12.5 && merge({ ...blank, posts: { [p]: 9 } }, there).data.posts[p] === 9 && merge({ ...blank, posts: undefined }, there).data.posts[p] === 12.5);
  check('and only times', !Object.keys(readSave({ cubby: 1, p: { x: 5, [p]: -1, __proto__: 7 } }).posts).length);
}
check('a link is read alike everywhere', findCode(form(code)) === code);

console.log(failed ? `${failed} failures of ${checks}` : `all good: ${checks} checks on the gallery`);
process.exit(failed ? 1 : 0);
