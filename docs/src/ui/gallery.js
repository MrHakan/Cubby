/** The gallery's screens: levels people made, and the way in for one of your own. */
import { t } from '../core/i18n.js';
import { clock } from '../core/save.js';
import { WORLDS } from '../levels/index.js';
import { HIGH, build, forTwo, pack, posted } from '../levels/workshop.js';
import { HEAVIEST, LONGEST_CODE, SITE, admit, look, readGallery, tidy } from '../levels/gallery.js';
import { HOUSE, LONGEST } from './report.js';
import { $, copy, el, guest } from './dom.js';
import { drawLevel } from './draw.js';
import { glyph } from './icons.js';

// A copy of the game somewhere else would only have the gallery of the day it was made.
const FILE = guest ? `${SITE}gallery.json` : 'gallery.json';
// A drawer of its own. The offline copy of the game is thrown away with every new version, and this is no part of it.
const KEPT = 'cubby.gallery';
const WIDE = 480, TALL = 240;

const paint = (pic, draft) => { pic.width = WIDE; pic.height = TALL; drawLevel(pic.getContext('2d'), draft, { from: 0, s: TALL / HIGH, width: WIDE, height: TALL }); };

/** What is in the gallery now, or was the last time. @returns {Promise<{list:object[], old:boolean}>} */
export async function fetchGallery() {
  const kept = async () => { try { return await caches.open(KEPT); } catch { return null; } };
  try {
    const r = await fetch(FILE, { cache: 'no-cache', signal: AbortSignal.timeout?.(12000) });
    if (!r.ok) throw new Error(`${r.status}`);
    if (Number(r.headers.get('content-length')) > HEAVIEST * 1.1) throw new Error('too big');
    const text = await r.text(), list = readGallery(text);
    kept().then((c) => c?.put(FILE, new Response(text, { headers: { 'content-type': 'application/json' } }))).catch(() => {});
    return { list, old: false };
  } catch (err) {
    const was = await (await kept())?.match(FILE).catch(() => null);
    if (!was) throw err;
    return { list: readGallery(await was.text()), old: true };
  }
}

/** The form for one level, filled in as far as an address goes. */
export function formAddress(title, link) {
  const q = (more) => `${HOUSE}/issues/new?${new URLSearchParams({ template: 'gallery.yml', title: `Level: ${tidy(title, 40) || 'Untitled'}`, ...more })}`;
  const url = q({ level: link }), fits = url.length <= LONGEST;
  return { url: fits ? url : q({}), fits };
}

export class Gallery {
  /** @param {{save, toast:(text:string, ms?:number)=>void, ui:(kind:string)=>void, open:(level:object, friend:boolean)=>void, draft:()=>object}} deps */
  constructor(deps) {
    Object.assign(this, deps);
    this.visit = 0;
    this.drafts = new WeakMap();
    // A picture is only there while it can be seen: two hundred of them are more than a phone likes to hold.
    this.eye = new IntersectionObserver((all) => { for (const { target, isIntersecting } of all) if (isIntersecting) paint(target, this.drafts.get(target)); else target.width = target.height = 0; }, { root: $('#s-gallery'), rootMargin: '300px' });
  }

  async enter() {
    const visit = ++this.visit, host = $('#hung');
    host.replaceChildren();
    host.setAttribute('aria-busy', 'true');
    this.say('');
    let got = null;
    try { got = await fetchGallery(); } catch (err) { console.warn('No gallery:', err.message); }
    // Read one after the other, and hung all at once.
    const cards = [];
    for (const { code } of got?.list || []) {
      if (visit !== this.visit) return;
      const draft = await look(code).catch(() => null);
      if (draft) cards.push(this.card(draft, code));
    }
    if (visit !== this.visit) return;
    host.removeAttribute('aria-busy');
    if (cards.length) { if (got.old) this.say(t('No connection. This is how it was last time.')); host.replaceChildren(...cards); return; }
    host.replaceChildren(got ? this.bare(t('Nothing hangs here yet. Yours could be the first!'), 'workshop', t('Workshop')) : this.bare(t('The gallery is out of reach. Try again when you are online.'), 'gallery', t('Try again'), 'again'));
  }

  leave() { this.visit++; this.eye.disconnect(); $('#hung').replaceChildren(); }

  say(text) { const p = $('#hung-say'); p.textContent = text; p.hidden = !text; }

  /** Empty walls, and what can be done about it. */
  bare(text, act, name, icon = act) {
    const go = el('button', { className: 'key go', innerHTML: glyph(icon) });
    go.dataset.do = act;
    go.setAttribute('aria-label', name); go.title = name;
    return el('div', { className: 'bare' }, el('div', { className: 'frames', innerHTML: `<i></i><i>${glyph(icon === 'again' ? 'wait' : 'gallery')}</i><i></i>` }), el('p', { textContent: text }), go);
  }

  card(draft, code) {
    const pic = el('canvas', { width: 0, height: 0 }), name = draft.title || t('Untitled'), best = this.save.post(build(draft)[1].place);
    const sign = (icon, said, text = '') => { const s = el('span', { innerHTML: glyph(icon), title: said }, text); s.setAttribute('role', 'img'); s.setAttribute('aria-label', said); return s; };
    const about = el('small', {}, el('span', { textContent: t(WORLDS[draft.world].name) }));
    if (draft.rope) about.append(sign('rope', t('With a friend you are on a rope')));
    if (forTwo(draft)) about.append(sign('cub', t('It takes two'), '2'));
    if (best !== null) about.append(sign('flag', t('Your best {time}', { time: clock(best) }), clock(best)));
    const open = el('button', { className: 'card' }, pic, el('b', { textContent: name }), about), call = el('button', { className: 'key small', innerHTML: glyph('invite') });
    call.setAttribute('aria-label', `${t('Play it with a friend')}: ${name}`); call.title = t('Play it with a friend');
    open.onclick = () => this.play(code, false);
    call.onclick = () => this.play(code, true);
    this.drafts.set(pic, draft);
    this.eye.observe(pic);
    return el('div', { className: 'hung' }, open, call);
  }

  /** Into one of them. It is read and played through here first, as a link is. */
  async play(code, friend) {
    if (this.opening) return;
    this.opening = true;
    this.ui('go');
    try {
      const got = await admit(code), level = posted(got, got.code);
      level.meta.title ||= t('Untitled');
      level.meta.hung = true;
      this.open(level, friend);
    } catch (err) {
      console.warn('This level does not open:', err.message);
      this.toast(t('This level doesn’t work any more'));
    } finally { this.opening = false; }
  }

  /** A level from somebody else is done. One that takes two is timed for whoever was there, any other for one alone. */
  finished(r, level) { if (r.kind === 'post' && !r.assisted) this.save.recordPost(level.place, r.time); }
  together(r, level) { if (r.id === 'post' && level.data.company) this.save.recordPost(level.place, r.time); }

  // ---------------------------------------------------------- one of yours

  /** What sending it means, before anybody leaves the game. The link is made ready meanwhile: copying has to follow a press at once. */
  async offer() {
    const d = this.draft(), go = $('#submit-go'), note = $('#submit-note');
    this.mine = null;
    go.disabled = $('#submit-copy').disabled = true;
    note.hidden = true;
    if (!d?.proof) return;
    paint($('#submit-picture'), d);
    const code = await pack(d);
    if (d !== this.draft()) return;
    const link = `${SITE}#level=${code}`, fine = code.length <= LONGEST_CODE;
    this.mine = { link, ...formAddress(d.title, link) };
    go.disabled = !fine; $('#submit-copy').disabled = false;
    note.hidden = fine && this.mine.fits;
    note.textContent = fine ? t('This one is too long for the form to fill itself in. The link is copied when you go: paste it there.') : t('It is too big for the gallery. Make it shorter, or finish it in fewer moves.');
  }

  async submit() {
    const { mine } = this;
    if (!mine) return;
    if (!mine.fits) {
      const how = await Promise.race([copy(mine.link), new Promise((ok) => setTimeout(ok, 700, 'no'))]), got = how === 'copied';
      this.toast(t(got ? 'Link copied. Paste it into the form' : 'Copy the link and paste it into the form'), 6000);
    }
    el('a', { href: mine.url, target: '_blank', rel: 'noopener' }).click();
  }

  async copyLink() {
    if (!this.mine) return;
    const got = await copy(this.mine.link) === 'copied';
    this.toast(t(got ? 'Link copied' : 'This browser won’t let me copy it.'));
  }
}
