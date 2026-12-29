/** Small helpers shared by every screen. */
import { SITE } from '../core/site.js';

export const $ = (q) => document.querySelector(q);
export const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

export const ICON = {
  note: '<svg viewBox="0 0 16 16"><path d="M6 2l7-1v3L8.5 4.7V12a2.8 2.3 0 1 1-2.5-2.3z"/></svg>',
  grace: '<svg viewBox="0 0 16 16"><path d="M8 0l2.2 5.8L16 8l-5.8 2.2L8 16l-2.2-5.8L0 8l5.8-2.2z"/></svg>',
  clock: '<svg viewBox="0 0 16 16"><path fill-rule="evenodd" d="M3 1h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2zm4 2.5v5.3l3.8 2.2.9-1.5L9 7.9V3.5z"/></svg>',
  clean: '<svg viewBox="0 0 16 16"><path d="M8 14.5L1.8 8.3a3.9 3.9 0 0 1 5.5-5.5l.7.7.7-.7a3.9 3.9 0 0 1 5.5 5.5z"/></svg>',
  friend: '<svg viewBox="0 0 16 16"><path d="M2 2h4v2h4V2h4v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zm3 5v3h2V7zm4 0v3h2V7z" fill-rule="evenodd"/></svg>',
};

/** Hand some text to whatever this device shares with. @returns {Promise<'shared'|'copied'|'no'>} */
export async function hand(text, url) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ text, ...(url ? { url } : {}) }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'no'; }
  }
  const all = url ? (text ? `${text}\n${url}` : url) : text;
  return copy(all);
}

/** Onto the clipboard. @returns {Promise<'copied'|'no'>} */
export async function copy(all) {
  try { await navigator.clipboard.writeText(all); return 'copied'; } catch { /* not allowed here */ }
  const box = el('textarea', { value: all });
  box.style.cssText = 'position:fixed;opacity:0';
  document.body.append(box);
  box.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* nor this */ }
  box.remove();
  return ok ? 'copied' : 'no';
}

/** Inside somebody else's page, or on a games site that hands out copies: nobody could follow an address from in there. */
export const guest = (() => { try { return window.top !== window.self || /(^|\.)(itch\.(zone|io)|hwcdn\.net)$/.test(location.hostname); } catch { return true; } })();
/** The address of this very page, without whatever follows the #. */
export const here = () => location.href.split(/[?#]/)[0];
/** What links are made of: where the game can be found from anywhere. */
export const home = () => (guest ? SITE : here());
