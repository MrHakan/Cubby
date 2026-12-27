/** Doors on the page: what is behind one stays out of sight until it opens, and then makes a small entrance. */
import { t } from '../core/i18n.js';
import { $ } from './dom.js';
import { glyph } from './icons.js';

const STAYS = 6500;                       // ms that news of a door hangs over the road
const GAP = 170;                          // between two cubes that land on the title screen

export class Doorway {
  /** @param {(id: string) => void} o.go what pressing the news of a door does */
  constructor({ doors, audio, go }) {
    Object.assign(this, { doors, audio });
    this.told = null;
    $('#door').onclick = () => { const { told } = this; this.hush(); if (told) go(told); };
  }

  /** Show what is open, and nothing else. */
  fit() {
    for (const n of document.querySelectorAll('[data-door]')) n.classList.toggle('unmet', !this.doors.open(n.dataset.door));
    const nav = $('#s-title .cubes'), seen = (q) => [...nav.querySelectorAll(q)].filter((n) => !n.hidden && !n.classList.contains('unmet')).length;
    // However many there are, they fill the space they are given: see "The title, as it fills up".
    nav.dataset.small = seen('.key:not(.go, .wide, .long)');
    nav.classList.toggle('some', seen('.wide') > 0);
    nav.classList.toggle('lone', seen('.key') < 3);
  }

  /** The title is up. Whatever has not been on it before drops into its place. @returns {Element|null} the last of them */
  welcome() {
    this.fit();
    const keys = new Map([...document.querySelectorAll('#s-title .cubes [data-door]')].map((n) => [n.dataset.door, n]));
    for (const n of keys.values()) n.classList.remove('lands');
    const now = this.doors.arrive([...keys.keys()]);
    now.forEach((id, i) => {
      const n = keys.get(id);
      n.style.setProperty('--wait', `${300 + i * GAP}ms`);
      n.classList.add('lands');
      setTimeout(() => this.audio.ui('move'), 560 + i * GAP);
    });
    return keys.get(now.at(-1)) || null;
  }

  /** On the road out of a level: has a door opened? One at a time, and once each. @returns {boolean} whether there was one */
  tell() {
    const d = this.doors.tell();
    if (!d) return false;
    this.fit();
    this.told = d.id;
    const b = $('#door');
    b.querySelector('.key').innerHTML = glyph(d.icon);
    b.querySelector('b').textContent = t(d.name);
    b.setAttribute('aria-label', t(d.name));
    b.hidden = false;
    this.audio.portal('join');
    clearTimeout(this.going);
    this.going = setTimeout(() => this.hush(), STAYS);
    return true;
  }

  /** Whoever opens a menu meets it there. */
  hush() { clearTimeout(this.going); this.told = null; $('#door').hidden = true; }
}
