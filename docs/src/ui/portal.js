/**
 * Portals, which stand wherever they were opened, and the small sign at the top of the screen
 * that says what can be done about it.
 */
import { t } from '../core/i18n.js';
import { $, el } from './dom.js';
import { Office } from '../net/office.js';
import { Portals } from '../net/portals.js';
import { COATS } from '../render/cubby.js';
import { LEVELS, getLevel } from '../levels/index.js';
import { dayOf, getDaily } from '../levels/daily.js';
import { locate, partyOf } from '../levels/party.js';

const LINGER = 40000;                    // how long the post office stays open with nobody in a level

export class PortalDesk {
  /** @param {(open: () => void) => boolean} o.enter cover the screen, do this, and uncover it. False if it is busy */
  constructor({ game, save, stage, audio, toast, enter, relays }) {
    Object.assign(this, { game, save, stage, audio, toast, enter, relays });
    this.spots = new Map();               // where in our layout each portal stands, and how much room it has
    this.ways = new Map();                // levels a friend has gone to, and how we get there
    this.home = null;                     // where we were when we last went after somebody
    this.away = 0;
    this.said = '';
    game.doors = () => this.doors();
  }

  get net() { return this.game.net; }
  get wanted() { return this.save.settings.portals; }
  get up() { return !!this.office?.up; }

  /** Called when a level starts, and when the setting changes. */
  wake() {
    if (!this.wanted) { this.close(); return; }
    if (this.office || this.game.mode !== 'play' || this.game.kind === 'made') return;
    const office = this.office = new Office({
      relays: this.relays,
      onUp: (up) => { if (up && this.office === office) this.net?.hello(); this.sign(); },
      onMessage: (word, from, what) => this.net?.hear(word, from, what),
    });
    const net = this.game.net = new Portals({ office, coats: COATS.length });
    net.on = {
      // The sign at the top already says so; a sound makes you look.
      appear: () => this.audio.portal('open'),
      join: () => this.audio.portal('join'),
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
    if (!this.net) return;
    this.net.coat = Math.max(0, COATS.findIndex((c) => c.id === this.save.coat));
    this.away = this.net.place ? 0 : this.away + dt * 1000;
    if (this.away > LINGER) { this.away = 0; this.close(); return; }
    if (this.net.going && this.net.place === this.net.going.place) this._back();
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
  _door({ room, coat, x, y, party }) {
    const w = this.game.world, key = [w.level.place, w.level.party, party, x, y].join();
    let at = this.spots.get(room);
    if (at?.key !== key) {
      at = { key, ...locate(partyOf(w.level, party), w.level, x, y) };
      at.size = [1, 0.8, 0.6, 0.45].find((k) => w.free(at.x, at.y + 1.45 * k, 0.6 * k, 1.35 * k)) ?? 0.32;
      if (this.spots.size > 40) this.spots.clear();
      this.spots.set(room, at);
    }
    // Where it was opened is what the others need to hear; where it stands is ours.
    return { room, coat: COATS[coat], x: at.x, y: at.y, size: at.size, spot: { room, x, y, party } };
  }

  /** The nearest portal we could go through. */
  nearest() {
    const { x, y } = this.game.world.s, far = (d) => Math.abs(d.x - x) + Math.abs(d.y - y);
    return this.doors().filter((d) => d.room !== this.net.room).sort((a, b) => far(a) - far(b))[0];
  }

  /** How to get to the level a friend is in. Null if it is none of ours. */
  _way({ where: i, place }) {
    const day = i - 1000;
    if (i < 0) return null;
    if (!this.ways.has(i)) {
      let way = null;
      if (i < LEVELS.length) way = { place: getLevel(i).place, go: () => this.game.load(i) };
      else if (day >= 1 && Math.abs(day - dayOf()) <= 1) { const [meta, level] = getDaily(day); way = { place: level.place, go: () => this.game.open(meta, level, 'daily') }; }
      if (!way) return null;
      this.ways.set(i, way);
    }
    const way = this.ways.get(i);
    return way.place === place ? way : null;            // theirs may be from another version of the game
  }

  /** A friend who has gone on to another level. */
  get gone() { return this.net.elsewhere().find((f) => this._way(f)); }

  /** After them, to wherever in it they are standing. */
  follow() {
    const { game } = this, f = this.gone, way = f && this._way(f);
    if (!way) return;
    const home = { where: game.where, place: this.net.place, world: game.world };
    const off = this.enter(() => {
      // They set off for us at the same moment, and it is for them to come.
      if (this.net?.crossing) { this.net.going = null; return; }
      game.run = null;
      way.go();
      // They may have gone on in the meantime.
      if (this.net?.friends.get(f.id) === f && f.place === this.net.place) game.land(f.footings(), f);
    });
    if (!off) return;
    this.home = home;
    this.net.go(f.place);
  }

  /** We heard too late that they were coming to us: go back, to where we left off. */
  _back() {
    const { game, home } = this, way = this.net.crossing && this._way(home);
    if (!way || game.mode !== 'play') return;
    const off = this.enter(() => {
      way.go();
      game.again(home.world);
    });
    if (off) this.net.going = null;
  }

  /** What pressing the button would do. */
  get offer() {
    const { net, game } = this;
    if (!net || !this.up || game.mode !== 'play' || game.kind === 'made') return null;
    if (net.friends.size) return this.gone ? 'follow' : net.coming().length ? 'coming' : game.holding || 'together';
    if (!net.portal && net.portals.length && !game.world.s.won) return 'through';
    if (net.portal) return 'waiting';
    return game.canOpen ? 'open' : null;
  }

  press() {
    const { net, game } = this, what = this.offer;
    $('#portal').blur();                  // or the next jump would press it again
    if (what === 'open') { net.open(game.spot); this.audio.portal('open'); }
    else if (what === 'waiting') { net.shut(); this.audio.portal('part'); }
    else if (what === 'through') { game.through(this.nearest().spot); this.audio.portal('through'); }
    else if (what === 'follow') { this.follow(); this.audio.portal('through'); }
    this.sign();
  }

  /** Go our own way, from the pause menu. */
  part() { this.net?.leave(); this.audio.portal('part'); this.sign(); }

  sign() {
    const b = $('#portal'), what = this.offer;
    b.hidden = !what;
    if (!what) { this.said = ''; return; }
    const friends = [...this.net.friends.values()], idle = ['together', 'here', 'there', 'coming'].includes(what);
    const now = [what, document.documentElement.lang, ...friends.map((f) => `${f.id}${f.coat}${f.place === this.net.place}`)].join();
    if (now === this.said) return;
    // Something new to do makes a sound, so you look up.
    if (what === 'follow' && !this.said.startsWith('follow')) this.audio.portal('open');
    this.said = now;
    b.className = what;
    b.disabled = idle;
    $('#portal-who').replaceChildren(...friends.map((f) => {
      const c = el('i', { className: f.place === this.net.place ? '' : 'far' });
      c.style.setProperty('--c', this.stage.coatOf(f).body);
      return c;
    }));
    const line = {
      open: () => t('Open a portal'),
      waiting: () => t('Portal open. Anybody in this level can see it'),
      through: () => t('Go through the portal'),
      follow: () => t('Go to your friend, in another level'),
      here: () => t(friends.length === 1 ? 'Waiting for your friend' : 'Waiting for the others'),
      coming: () => t(friends.length === 1 ? 'Your friend is on the way to you' : 'Somebody is on the way to you'),
      there: () => t('They are waiting for you at the end'),
      together: () => t(friends.length === 1 ? 'You are not alone' : 'There are {n} of you', { n: friends.length + 1 }),
    }[what]();
    $('#portal-text').textContent = line;
    $('#portal-key').hidden = idle;
  }
}
