/**
 * The portal by the start line, and the small sign at the top of the screen
 * that says what can be done about it.
 */
import { t } from '../core/i18n.js';
import { $, el } from './dom.js';
import { Office } from '../net/office.js';
import { Portals } from '../net/portals.js';
import { COATS } from '../render/cubby.js';

const LINGER = 40000;                    // how long the post office stays open with nobody in a level

export class PortalDesk {
  constructor({ game, save, stage, audio, toast, relays }) {
    Object.assign(this, { game, save, stage, audio, toast, relays });
    this.slots = [];                      // which portal stands where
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
    this.slots = [];
    this.sign();
  }

  /** Every frame. */
  frame(dt) {
    if (!this.net) return;
    this.net.coat = Math.max(0, COATS.findIndex((c) => c.id === this.save.coat));
    this.away = this.net.place ? 0 : this.away + dt * 1000;
    if (this.away > LINGER) { this.away = 0; this.close(); return; }
    this.sign();
  }

  /** Portals to draw, each keeping its place for as long as it stands. */
  doors() {
    const { net } = this;
    if (!net) return [];
    const all = [...net.found.values()];
    if (net.portal) all.push({ room: net.room, coat: net.coat });
    this.slots = this.slots.map((r) => (all.some((p) => p.room === r) ? r : null));
    for (const p of all) {
      if (this.slots.includes(p.room)) continue;
      const free = this.slots.indexOf(null);
      if (free >= 0) this.slots[free] = p.room; else if (this.slots.length < 3) this.slots.push(p.room);
    }
    return all.filter((p) => this.slots.includes(p.room)).map((p) => ({ room: p.room, coat: COATS[p.coat], x: this.game.doorX(this.slots.indexOf(p.room)) }));
  }

  /** The nearest portal we could go through. */
  nearest() {
    const x = this.game.world.s.x;
    return this.doors().filter((d) => d.room !== this.net.room).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  }

  /** What pressing the button would do. */
  get offer() {
    const { net, game } = this;
    if (!net || !this.up || game.mode !== 'play' || game.kind === 'made') return null;
    if (net.friends.size) return 'together';
    if (!net.portal && net.portals.length && this.nearest()) return 'through';
    if (net.portal) return 'waiting';
    return game.atStart ? 'open' : null;
  }

  press() {
    const { net, game } = this, what = this.offer;
    $('#portal').blur();                  // or the next jump would press it again
    if (what === 'open') { net.open(); this.audio.portal('open'); }
    else if (what === 'waiting') { net.shut(); this.audio.portal('part'); }
    else if (what === 'through') { const d = this.nearest(); game.through(d.room, d.x); this.audio.portal('through'); }
    this.sign();
  }

  /** Go our own way, from the pause menu. */
  part() { this.net?.leave(); this.audio.portal('part'); this.sign(); }

  sign() {
    const b = $('#portal'), what = this.offer;
    b.hidden = !what;
    if (!what) { this.said = ''; return; }
    const friends = [...this.net.friends.values()], started = this.game.world.s.started;
    const now = [what, started, document.documentElement.lang, ...friends.map((f) => `${f.id}${f.coat}${f.place === this.net.place}`)].join();
    if (now === this.said) return;
    this.said = now;
    b.className = what;
    b.disabled = what === 'together';
    $('#portal-who').replaceChildren(...friends.map((f) => {
      const c = el('i', { className: f.place === this.net.place ? '' : 'far' });
      c.style.setProperty('--c', this.stage.coatOf(f).body);
      return c;
    }));
    const line = {
      open: () => t('Open a portal'),
      waiting: () => t('Portal open. Anybody in this level can see it'),
      through: () => t(started ? 'Go through the portal, back to the start' : 'Go through the portal'),
      together: () => t(friends.length === 1 ? 'You are not alone' : 'There are {n} of you', { n: friends.length + 1 }),
    }[what]();
    $('#portal-text').textContent = line;
    $('#portal-key').hidden = what === 'together';
  }
}
