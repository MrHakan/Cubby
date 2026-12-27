/** The workshop's screens: the shelf of levels you have made, and the board. */
import { t } from '../core/i18n.js';
import { glyph } from './icons.js';
import { $, el, hand, home } from './dom.js';
import { Editor } from './editor.js';
import { drawLevel } from './draw.js';
import { HIGH, build, forTwo, fresh, pack, posted, problem, proven } from '../levels/workshop.js';
import { WORLDS } from '../levels/index.js';
import { clock } from '../core/save.js';
import { SHELF } from '../core/carry.js';

export class Workshop {
  /** @param {{save, show:(name:string)=>void, play:(data:object, level:object)=>void, ui:(kind:string)=>void}} deps */
  constructor(deps) {
    Object.assign(this, deps);
    this.draft = null;
    this.board = new Editor({ canvas: $('#grid'), tools: $('#ed-tools'), say: (s) => this.say(s), change: () => this.changed() });
    this.board.onSign = (n) => this.sign(n);
    $('#ed-title').addEventListener('input', (e) => { this.draft.title = e.target.value; this.keep(); });
    $('#ed-world').addEventListener('input', (e) => { this.draft.world = Number(e.target.value); this.changed(); this.board.toolbox(); this.board.draw(); });
    $('#ed-sign input').addEventListener('input', (e) => { this.draft.signs[this.signing] = e.target.value; this.changed(false); });
    $('#ed-sign input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { $('#ed-sign').hidden = true; $('#grid').focus(); } });
    $('#grid').addEventListener('contextmenu', (e) => e.preventDefault());
  }

  get made() { return this.save.data.made; }
  name(d) { return d.title || t('Untitled'); }

  // ---------------------------------------------------------------- shelf

  shelf() {
    this.draft = null;
    const add = el('button', { className: 'card new', disabled: this.made.length >= SHELF }, el('span', { textContent: '+' }), el('b', { textContent: t('New level') }));
    add.onclick = () => { this.ui('go'); this.start(fresh(this.made.length % WORLDS.length)); };
    $('#made').replaceChildren(add, ...this.made.map((d) => {
      const pic = el('canvas', { width: 480, height: 240 }), s = 240 / HIGH;
      drawLevel(pic.getContext('2d'), d, { from: 0, s, width: 480, height: 240 });
      const open = el('button', { className: 'card' }, pic, el('b', { textContent: this.name(d) }),
        el('small', { textContent: d.proof ? t('Finished in {time}', { time: clock(d.time) }) : t('Not finished yet') }));
      open.onclick = () => { this.ui('go'); this.edit(d); };
      const bin = el('button', { className: 'bin', innerHTML: glyph('bin') });
      bin.setAttribute('aria-label', t('Throw away'));
      bin.onclick = () => {
        // Two presses, close together. There is no getting it back.
        if (bin.dataset.sure) { this.made.splice(this.made.indexOf(d), 1); this.save.flush(); this.shelf(); $('#made button')?.focus(); return; }
        bin.dataset.sure = '1';
        // This one is worth a few words.
        bin.append(t('Press again to throw it away'));
        setTimeout(() => { delete bin.dataset.sure; bin.innerHTML = glyph('bin'); }, 4000);
      };
      return el('div', { className: 'made' }, open, bin);
    }));
  }

  start(draft) {
    this.made.unshift(draft);
    this.save.flush();
    this.edit(draft);
  }

  /** Put somebody else's level on your own shelf. @returns {boolean} */
  adopt(draft) {
    if (this.made.length >= SHELF) return false;
    this.start({ ...structuredClone(draft), id: Math.random().toString(36).slice(2, 10), proof: null });
    return true;
  }

  // ---------------------------------------------------------------- board

  edit(draft = this.draft) {
    this.draft = draft;
    this.show('editor');
    $('#ed-title').value = draft.title;
    $('#ed-title').placeholder = t('Name your level');
    $('#ed-world').replaceChildren(...WORLDS.map((w, i) => el('option', { value: i, textContent: t(w.name) })));
    $('#ed-world').value = draft.world;
    $('#ed-sign').hidden = true;
    if (this.board.draft !== draft) this.board.open(draft); else { this.board.toolbox(); this.board.fit(); }
    this.status();
  }

  say(text) { $('#ed-say').textContent = text; }

  status() {
    const p = problem(this.draft);
    $('#ed-send').disabled = $('#ed-hang').disabled = $('#ed-together').disabled = !this.draft.proof;
    $('#ed-rope').setAttribute('aria-pressed', String(!!this.draft.rope));
    $('[data-do="tryout"]').disabled = !!p;
    const two = forTwo(this.draft);
    this.say(p ? t(p) : this.draft.proof ? t('Finished and ready to share.') : t(two ? 'It takes two. Finish it as both of them, by turns, and you can share it.' : 'Finish it yourself and you can share it.'));
  }

  sign(n) {
    this.signing = n;
    const box = $('#ed-sign'), input = box.querySelector('input');
    box.hidden = false;
    input.value = this.draft.signs[n];
    input.focus();
  }

  keep() { this.save.flush(); }

  /** Any change means it has to be finished again. */
  changed(tell = true) {
    this.draft.proof = null;
    this.keep();
    if (tell) this.status(); else $('#ed-send').disabled = $('#ed-hang').disabled = $('#ed-together').disabled = true;
  }

  /** Whether whoever plays it together is tied together. */
  rope() {
    const d = this.draft;
    d.rope = !d.rope;
    // On a rope a fall ends elsewhere. If the run gets there all the same, it still counts.
    if (d.proof && proven(build(d)[1], d.proof) === null) d.proof = null;
    this.keep();
    this.status();
    this.say(t(d.rope ? 'Together you are on a rope here. Alone there is none.' : 'No rope. Everybody walks for themselves.'));
  }

  /** It, as somebody would get it who was sent the link: to play it with them. */
  async out() {
    const d = this.draft;
    if (!d?.proof) return null;
    const [data, level] = build(d), k = posted({ draft: d, data, level, time: d.time }, await pack(d), true);
    k.meta.title = this.name(d);
    return k;
  }

  tryout() {
    if (problem(this.draft)) return;
    const [data, level] = build(this.draft);
    this.play({ ...data, title: this.name(this.draft) }, level);
  }

  /** You did it: that is what makes it shareable. */
  finished(r) {
    const d = this.draft;
    if (!d || r.helped || !r.run?.keys) return;
    // It has to hold up on its own: that is all anybody else will have.
    if (proven(build(d)[1], r.run) === null) { console.warn('This run does not play back'); return; }
    if (!d.proof || r.time < d.time) { d.proof = r.run; d.time = Math.round(r.time * 1000) / 1000; this.keep(); }
  }

  async send() {
    const d = this.draft;
    if (!d?.proof) return null;
    const url = `${home()}#level=${await pack(d)}`;
    return hand(t('I made a level in Cubby: {name}. I finished it in {time}. Can you?', { name: this.name(d), time: clock(d.time) }), url);
  }
}

