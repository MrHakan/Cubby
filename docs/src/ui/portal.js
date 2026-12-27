/**
 * Portals, which stand wherever they were opened, and the small sign at the top of the screen
 * that says what can be done about it.
 */
import { t } from '../core/i18n.js';
import { $, el, hand, home } from './dom.js';
import { EMOTES, PICTURES, SIGHTS, icon } from '../render/emotes.js';
import { bars, glyph } from './icons.js';
import { Office } from '../net/office.js';
import { Portals } from '../net/portals.js';
import { COATS } from '../render/cubby.js';
import { LEVELS, getLevel } from '../levels/index.js';
import { dayOf, getDaily } from '../levels/daily.js';
import { locate, partyOf } from '../levels/party.js';
import { ROPES, ROPE_AT, getRope } from '../levels/ropes.js';
import { KNOT_AT, getKnot } from '../levels/knot.js';
import { MADE_AT } from '../levels/workshop.js';

const STALE = 30;                        // minutes after which our own address no longer leads back to a room
const LEARNT = 3;                        // how often a sign says in words what its picture means
/** What each state of things looks like. Those that ask something of you keep their words. */
const DOTS = '<span class="dots"><i></i><i></i><i></i></span>';
const PICTURE = { swap: 'swap', open: 'portal', untied: 'rope', apart: 'invite', waiting: 'portal', through: 'portal', calling: 'link', together: null, here: 'wait', there: 'flag', coming: 'go', follow: 'go', anew: 'again', before: 'back', leave: 'door', lost: 'link' };
const ASKS = new Set(['anew', 'before', 'leave', 'untied', 'apart']);
const LINGER = 40000;                    // how long the post office stays open with nobody in a level

export class PortalDesk {
  /**
   * @param {(open: () => void) => boolean} o.enter cover the screen, do this, and uncover it. False if it is busy
   * @param {() => boolean} [o.known] whether to mention that a portal could be opened. The key opens one all the same
   */
  constructor({ game, save, stage, audio, toast, enter, relays, known = () => true }) {
    Object.assign(this, { game, save, stage, audio, toast, enter, relays, known });
    this.spots = new Map();               // where in our layout each portal stands, and how much room it has
    this.ways = new Map();                // levels a friend has gone to, and how we get there
    this.posts = new Map();               // the same for levels people have made, by what each is called
    this.home = null;                     // where we were when we last went after somebody
    this.called = null;                   // the room we were asked into, until we have found somebody there
    this.rang = null;                     // the room we have sent somebody a link to, until they come
    this.kept = '';                       // what our address says
    this.wasUp = false;                   // before that, nothing has been lost
    this.away = 0;
    this.mute = false;                    // a talisman is on us
    this.said = '';
    game.doors = () => this.doors();
  }

  get net() { return this.game.net; }
  get wanted() { return this.save.settings.portals; }
  get up() { return !!this.office?.up; }

  /** Called when a level starts, and when the setting changes. */
  wake() {
    const { game } = this;
    if (!this.wanted) { this.close(); return; }
    if (this.office || this.game.mode !== 'play' || this.game.kind === 'made') return;
    const office = this.office = new Office({
      relays: this.relays,
      onUp: (up) => { if (up && this.office === office) this.net?.hello(); this.sign(); },
      onMessage: (word, from, what) => this.net?.hear(word, from, what),
      // Alt-tab is no goodbye. A phone stops everything all the same.
      onBeat: () => { if (document.hidden && this.office === office) game.behindYou(); },
    });
    const net = this.game.net = new Portals({ office, coats: COATS.length });
    net.on = {
      // The sign at the top already says so; a sound makes you look.
      appear: () => this.audio.portal('open'),
      join: () => { this.rang = null; this.audio.portal('join'); },
      full: () => { this.called = null; this.audio.portal('part'); this.toast(t('It is full in there. Four is the most')); },
      emote: (f, k) => { const what = PICTURES[k]; if (what && this.net.beside(f)) { this.stage.emote(f.id, what, f.wear?.eye); this.audio.emote(what); } },
      part: () => { this.audio.portal('part'); this.toast(t('They went their own way')); },
      change: () => this.sign(),
    };
    this.game._where();
  }

  close() {
    this.net?.leave();
    const { office } = this;
    // The goodbye is still being signed.
    if (office) setTimeout(() => office.close(), 400);
    this.office = this.game.net = null;
    this.spots.clear();
    this.sign();
  }

  /** Every frame. */
  frame(dt) {
    if (this.game.pair || !this.net) { if (this.game.pair || this.shown === 'swap') this.sign(); return; }
    this.net.coat = Math.max(0, COATS.findIndex((c) => c.id === this.save.coat));
    this.away = this.net.place ? 0 : this.away + dt * 1000;
    if (this.away > LINGER) { this.away = 0; this.close(); return; }
    if (this.net.going && this.net.place === this.net.going.place) this._back();
    // Whoever can only watch has nothing but pictures, so they stay out.
    const mute = this.game.world?.wear >= 0;
    if (mute !== this.mute) { this.mute = mute; document.body.classList.toggle('staring', mute); this.tray(mute); }
    this._answer();
    this._address();
    this.sign();
  }

  /** Portals to draw: the first few in this level, and ours. */
  doors() {
    const { net } = this;
    if (!net?.place) return [];
    const all = net.portals.map((p) => this._door(p));
    if (net.portal) all.push(this._door({ ...net.portal, room: net.room, coat: net.coat }));
    return all;
  }

  /** A portal, moved to where that place is in our layout, and no bigger than there is room for. */
  _door({ room, coat, x, y, party, round = 0 }) {
    const w = this.game.world, key = [w.level.place, w.level.party, party, x, y].join();
    let at = this.spots.get(room);
    if (at?.key !== key) {
      at = { key, ...locate(partyOf(w.level, party), w.level, x, y) };
      at.size = [1, 0.8, 0.6, 0.45].find((k) => w.free(at.x, at.y + 1.45 * k, 0.6 * k, 1.35 * k)) ?? 0.32;
      if (this.spots.size > 40) this.spots.clear();
      this.spots.set(room, at);
    }
    // Where it was opened is what the others need to hear; where it stands is ours.
    return { room, coat: COATS[coat], x: at.x, y: at.y, size: at.size, spot: { room, x, y, party, round } };
  }

  /** The nearest portal we could go through. */
  nearest() {
    const { x, y } = this.game.world.s, far = (d) => Math.abs(d.x - x) + Math.abs(d.y - y);
    return this.doors().filter((d) => d.room !== this.net.room).sort((a, b) => far(a) - far(b))[0];
  }

  /** How to get to the level a friend is in. Null if it is none of ours. */
  _way({ where: i, place }) { const way = i === MADE_AT ? this.posts.get(place) : this._to(i); return way?.place === place ? way : null; }          // theirs may be from another version of the game
  /** A level somebody has made, once we have it. */
  know({ meta, level }) { const way = { place: level.place, go: (round) => this.game.open(meta, level, 'post', round) }; this.posts.set(level.place, way); return way; }
  _to(i) {
    const day = i - (i >= KNOT_AT ? KNOT_AT : 1000);
    if (i < 0) return null;
    if (!this.ways.has(i)) {
      let way = null;
      if (i < LEVELS.length) way = { place: getLevel(i).place, go: (round) => this.game.load(i, 'play', round) };
      else if (i >= KNOT_AT) { if (i < MADE_AT && day >= 1 && Math.abs(day - dayOf()) <= 1) way = { place: getKnot(day)[1].place, go: (round) => this.game.loadKnot(day, round) }; }
      else if (i >= ROPE_AT) { if (i - ROPE_AT < ROPES.length) way = { place: getRope(i - ROPE_AT).place, go: (round) => this.game.loadRope(i - ROPE_AT, round) }; }
      else if (day >= 1 && Math.abs(day - dayOf()) <= 1) { const [meta, level] = getDaily(day); way = { place: level.place, go: (round) => this.game.open(meta, level, 'daily', round) }; }
      if (!way) return null;
      this.ways.set(i, way);
    }
    return this.ways.get(i);
  }

  /** A friend who has gone on to another level. */
  get gone() { return this.net?.elsewhere().find((f) => this._way(f)); }

  /** After them, to wherever in it they are standing. */
  follow(f = this.gone) {
    const { game } = this, way = f && this._way(f);
    if (!way) return false;
    const home = { where: game.where, place: this.net.place, round: game.round, world: game.world };
    const off = this.enter(() => {
      // They set off for us at the same moment, and it is for them to come.
      if (this.net?.crossing) { this.net.going = null; return; }
      game.run = null;
      way.go(f.round);
      // They may have gone on in the meantime.
      if (this.net?.friends.get(f.id) === f && this.net.beside(f)) game.land(f.footings(), f);
    });
    if (!off) return false;
    this.home = home;
    this.net.go(f.place);
    return true;
  }

  /** We heard too late that they were coming to us: go back, to where we left off. */
  _back() {
    const { game, home } = this, way = this.net.crossing && this._way(home);
    if (!way || game.mode !== 'play') return;
    const off = this.enter(() => {
      way.go(home.round);
      game.again(home.world);
    });
    if (off) this.net.going = null;
  }

  /** What pressing the button would do. */
  get offer() {
    const { net, game } = this;
    if (game.pair) return game.mode === 'play' ? 'swap' : null;
    if (!net || game.mode !== 'play' || game.kind === 'made') return null;
    if (!this.up) return net.room && this.wasUp ? 'lost' : null;
    this.wasUp = true;
    if (net.friends.size) {
      const f = this.gone;
      if (game.impatient) return 'leave';
      if (f) return f.place !== net.place ? 'follow' : f.round > net.round ? 'anew' : 'before';
      return net.coming().length ? 'coming' : game.holding || 'together';
    }
    if (!net.portal && net.portals.length && !game.world.s.won) return 'through';
    if (net.portal) return 'waiting';
    if (net.room && (this.called || this.rang === net.room)) return 'calling';
    return !game.canOpen ? null : game.tied ? 'untied' : game.world.level.data.company ? 'apart' : 'open';
  }

  press() {
    const { net, game } = this, what = this.offer;
    $('#portal').blur();                  // or the next jump would press it again
    if (what === 'swap') { game.swap(); return; }
    if (['open', 'untied', 'apart'].includes(what)) { net.open(game.spot); this.audio.portal('open'); }
    else if (what === 'waiting') { net.shut(); this.audio.portal('part'); }
    else if (what === 'through') { game.through(this.nearest().spot); this.audio.portal('through'); }
    else if (what === 'follow' || what === 'anew' || what === 'before') { this.follow(); this.audio.portal('through'); }
    else if (what === 'leave') game.goAhead();
    this.sign();
  }

  /** Everybody with how their line is, and how long it takes there and back. Ours first, to see whose it is. */
  lines() {
    const { net } = this, me = COATS.find((c) => c.id === this.save.coat)?.body;
    return [{ colour: me, q: net.mine, ms: net.office.line?.ms ?? null }, ...[...net.friends.values()].map((f) => ({ colour: this.stage.coatOf(f).body, q: net.theirs(f), ms: f.line }))];
  }

  /** Whether there is anybody to part from, or anybody we have asked. */
  get tied() { return !!this.net?.room && !!(this.net.friends.size || this.called || this.rang === this.net.room); }

  /** Whether this is a level somebody could be asked into. */
  get canInvite() { return this.game.where >= 0 && (this.game.mode === 'play' || this.game.mode === 'paused'); }

  /**
   * A link to where we are. Whoever opens it comes out beside us. The room is
   * named after the #, which is never sent to anybody who only fetches the page.
   */
  async invite(lang) {
    if (!this.canInvite) return;
    if (!this.wanted) { this.save.set('portals', true); }
    this.wake();
    this.net.host();
    if (!this.net.friends.size) this.rang = this.net.room;
    const url = `${home()}${lang === 'tr' ? 'gel' : 'join'}/${location.search}#${this.net.room}.${this.game.where}${this._along}`;
    this.sign();
    const how = await hand(t('Come and play Cubby with me'), url);
    if (how === 'copied') this.toast(t('Link copied. Send it to a friend'));
    else if (how === 'no') this.toast(t('This browser won’t let me copy it.'));
  }

  /** A level that somebody made is in no other game yet, so an address takes it along. */
  get _along() { return this.game.where === MADE_AT ? `.${this.game.meta.code}` : ''; }

  /** What an address says about a room, with the level if it is one that somebody made. Null if it says nothing we can use. */
  read(hash) {
    const made = /^#(join|back)=([0-9a-f]{16})\.58000(?:\.([0-9a-z]{1,8}))?\.([\w-]{20,})$/.exec(hash);
    if (made) return made[1] === 'back' && !(Math.abs(Date.now() / 6e4 - parseInt(made[3] || '0', 36)) < STALE) ? null : { again: made[1] === 'back', room: made[2], where: MADE_AT, way: null, code: made[4] };
    const m = /^#(join|back)=([0-9a-f]{16})\.(\d{1,5})(?:\.([0-9a-z]{1,8}))?$/.exec(hash), way = m && this._to(Number(m[3]));
    if (!m || (m[1] === 'back' && !(Math.abs(Date.now() / 6e4 - parseInt(m[4] || '0', 36)) < STALE))) return null;
    return { again: m[1] === 'back', room: m[2], where: Number(m[3]), way };
  }

  /** Go where a link says. Whoever sent it may be looking at their messages just now, so there is no hurry. */
  accept({ room, way }) {
    this.enter(() => {
      this.game.run = null;
      if (!this.wanted) this.save.set('portals', true);
      way.go(0);
      this.wake();
      this.net.join(room);
      this.called = { room, at: this.net.now() };
      this.sign();
    });
  }

  /** The first sign of life from the room we were asked into: go and stand beside them. */
  _answer() {
    const c = this.called, { net, game } = this;
    if (!c || game.mode !== 'play') return;
    if (net.room !== c.room) { this.called = null; return; }
    const f = net.friends.values().next().value;
    if (!f) return;
    if (!net.beside(f)) { if (!this._way(f) || this.follow(f)) this.called = null; return; }
    const spots = f.footings(), { s } = game.world;
    if (!spots.length && net.now() - f.since < 1500) return;
    this.called = null;
    // Not if we have long been playing, or are next to them already.
    if (spots.length && net.now() - c.at < 45000 && Math.abs(game.fit({ party: spots[0].party, x: spots[0].x }, game.world.level) - s.x) > 10) { game.land(spots, f); this.audio.portal('through'); }
  }

  /** Phones throw pages away while you look at something else. Ours leads back to the room. */
  _address() {
    const { net, game } = this, on = net.room && net.place && game.where >= 0;
    const now = on ? `#back=${net.room}.${game.where}.${Math.floor(Date.now() / 6e4).toString(36)}${this._along}` : '';
    if (now === this.kept) return;
    this.kept = now;
    try { history.replaceState(null, '', now || location.pathname + location.search); } catch { /* some frames won't allow it */ }
  }

  /** Show the others a picture. */
  emote(k) {
    const { net, game } = this, code = this.mute ? EMOTES.length + k : k, what = PICTURES[code];
    if (!what || !net?.here().length || game.mode !== 'play' || game.world.s.dead > 0) return;
    if (!this.mute) this.tray(false);
    if (net.now() - (this.said_ || -Infinity) < 400) return;
    this.said_ = net.now();
    net.emote(code);
    this.stage.emote(null, what, Math.max(0, game.world.wear));
    this.audio.emote(what);
  }

  /** The pictures to choose from. Whoever wears a talisman has others, for what only they can see. */
  tray(open = $('#emotes-all').hidden) {
    const all = $('#emotes-all');
    if (all.dataset.of !== String(this.mute)) {
      all.dataset.of = String(this.mute);
      all.replaceChildren(...(this.mute ? SIGHTS : EMOTES).map((id, k) => { const b = el('button', { innerHTML: `${icon(id)}<kbd translate="no">${k + 1}</kbd>` }); b.dataset.emote = k; b.setAttribute('aria-label', String(k + 1)); return b; }));
    }
    all.hidden = !open;
    clearTimeout(this.shutting);
    if (open && !this.mute) this.shutting = setTimeout(() => this.tray(false), 6000);
  }

  /** Go our own way, from the pause menu. */
  part() { this.called = this.rang = null; this.net?.leave(); this.audio.portal('part'); this.sign(); }

  sign() {
    const b = $('#portal'), what = this.offer, talk = !!this.net?.here().length && this.game.mode === 'play';
    const quiet = !what || (what === 'open' && !this.known());
    b.hidden = quiet;
    $('#invite').hidden = quiet || !['open', 'untied', 'apart', 'waiting', 'calling'].includes(what);
    if ($('#emotes').hidden === talk) { $('#emotes').hidden = !talk; this.tray(false); if (!$('#emotes-open').childElementCount) $('#emotes-open').innerHTML = icon('laugh'); }
    if (quiet) { this.said = this.shown = ''; return; }
    const friends = this.net && what !== 'swap' ? [...this.net.friends.values()] : [], idle = ['together', 'here', 'there', 'coming', 'calling', 'lost'].includes(what), lines = what === 'lost' ? [] : friends.map((f) => this.net.theirs(f)), mine = this.net?.mine ?? 3;
    const now = [what, document.documentElement.lang, ...friends.map((f) => `${f.id}${f.coat}${this.net.beside(f)}`), ...lines, mine].join();
    if (now === this.said) return;
    // Something new to do makes a sound, so you look up.
    if (['follow', 'anew', 'leave'].includes(what) && !this.said.startsWith(what)) this.audio.portal('open');
    this.said = now;
    b.classList.remove(...Object.keys(PICTURE)); b.classList.add(what);
    b.disabled = idle;
    $('#portal-who').replaceChildren(...friends.flatMap((f, i) => {
      const c = el('i', { className: this.net.beside(f) ? '' : 'far' });
      c.style.setProperty('--c', this.stage.coatOf(f).body);
      return what === 'lost' ? [c] : [c, el('span', { innerHTML: bars(lines[i]) }).firstChild];
    }));
    // If it is ours, nobody else is to blame.
    if (mine < 3 && friends.length && what !== 'lost') {
      const c = el('i');
      c.style.setProperty('--c', COATS.find((k) => k.id === this.save.coat)?.body);
      $('#portal-who').prepend(c, el('span', { innerHTML: bars(mine) }).firstChild);
    }
    const line = {
      open: () => t('Open a portal'),
      untied: () => t('Nobody is on the other end of your rope. Open a portal, or invite somebody'),
      swap: () => t('Be the other one'),
      apart: () => t('This one takes two. Open a portal, or invite somebody'),
      waiting: () => t('Portal open. Anybody in this level can see it'),
      through: () => t('Go through the portal'),
      follow: () => t('Go to your friend, in another level'),
      anew: () => t('Your friend has started over. Join in'),
      before: () => t('Waiting for them to start over too. Or go back to them'),
      leave: () => t('Shall we go on without waiting?'),
      lost: () => t('Connection lost. Trying again'),
      calling: () => t('Waiting for your friend to turn up'),
      here: () => t(friends.length === 1 ? 'Waiting for your friend' : 'Waiting for the others'),
      coming: () => t(friends.length === 1 ? 'Your friend is on the way to you' : 'Somebody is on the way to you'),
      there: () => t('They are waiting for you at the end'),
      together: () => t(friends.length === 1 ? 'You are not alone' : 'There are {n} of you', { n: friends.length + 1 }),
    }[what]();
    $('#portal-text').textContent = line;
    b.setAttribute('aria-label', line);
    const f = what === 'follow' && this.gone, pic = PICTURE[what];
    // Which level they are in says more than any arrow.
    $('#portal-icon').innerHTML = `${pic ? glyph(pic) : ''}${f ? (f.where < LEVELS.length ? `<b>${LEVELS[f.where].id}</b>` : f.where >= ROPE_AT ? f.where === MADE_AT ? glyph('workshop') : f.where >= KNOT_AT ? glyph('rope') + glyph('today') : `${glyph('rope')}<b>${f.where - ROPE_AT + 1}</b>` : glyph('today')) : ''}${what === 'waiting' || what === 'calling' || what === 'lost' ? DOTS : ''}`;
    // In words the first few times, and only for as long as it takes to read them.
    if (what !== this.shown) clearTimeout(this.folding);
    if (ASKS.has(what)) b.classList.remove('fold');
    else if (what !== this.shown) {
      const known = what === 'together' || (this.save.data?.tally[`sign-${what}`] || 0) >= LEARNT;
      b.classList.toggle('fold', known);
      if (!known) { this.save.tally(`sign-${what}`); this.folding = setTimeout(() => b.classList.add('fold'), 5000); }
    }
    this.shown = what;
    $('#portal-key').hidden = idle;
  }
}
