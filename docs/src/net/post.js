/**
 * The post office: short messages to whoever is listening for the same word.
 *
 * There is no server of ours. Messages go through a handful of public Nostr
 * relays, as signed "ephemeral" events, which a relay passes on and forgets.
 * Every message goes to all of them and is read once. The key it is signed with
 * is made up when the game starts and thrown away when it closes.
 *
 * Players never connect to each other. That would be a little faster, and it
 * would show a stranger your address.
 */
import { fromHex, newKey, publicKey, sha256, sign, toHex, verify } from './schnorr.js';

/** One of these is always down or in a mood, so there are four. */
export const RELAYS = ['wss://relay.primal.net', 'wss://relay.snort.social', 'wss://relay.sigit.io', 'wss://relay.angor.io'];

const KIND = 21998;                 // 20000 to 29999 is passed on, not kept
const SKEW = 120;                   // seconds a stranger's clock may be out by
const LONGEST = 1500;               // characters in a message
const PEACE = 60000;                // how long a relay that says "slow down" is left alone
const PER_KEY = 12;                 // messages a second from one key, at most
const CHECKS = 40;                  // signatures checked a second, at most
const HEX64 = /^[0-9a-f]{64}$/, HEX128 = /^[0-9a-f]{128}$/;

const idOf = (pub, at, tags, content) => sha256(new TextEncoder().encode(JSON.stringify([0, pub, at, KIND, tags, content])));

/** Spends up to `rate` a second. */
function bucket(rate) {
  let left = rate, at = Date.now();
  return () => {
    const now = Date.now();
    left = Math.min(rate, left + ((now - at) / 1000) * rate);
    at = now;
    return left >= 1 ? (left--, true) : false;
  };
}

export class Post {
  /** @param {{relays?:string[], onMessage:(word:string, from:string, what:object)=>void, onUp:(up:boolean)=>void}} o */
  constructor({ relays = RELAYS, onMessage, onUp, now = () => performance.now() }) {
    this.now = now;
    this.onMessage = onMessage;
    this.onUp = onUp;
    this.sk = newKey();
    this.me = toHex(publicKey(this.sk));
    this.words = [];
    this.links = relays.map((url) => ({ url, ws: null, quiet: 0, tries: 0, since: 0, timer: 0, out: null, ms: null }));
    this.closed = false;
    this.isUp = false;
    this.seen = new Set(); this.seenBefore = new Set();
    this.checks = bucket(CHECKS);
    this.keys = new Map();
    this.queue = Promise.resolve();
    for (const l of this.links) this._connect(l);
  }

  /** What to listen for. Replaces whatever it was before. */
  listen(words) {
    this.words = [...words];
    for (const l of this.links) this._subscribe(l);
  }

  /** Say something under a word. Messages leave in the order they were given. */
  say(word, what) {
    this.queue = this.queue.then(async () => {
      const at = Math.floor(Date.now() / 1000), tags = [['d', word]], content = JSON.stringify(what);
      const id = await idOf(this.me, at, tags, content), sig = await sign(id, this.sk);
      const text = JSON.stringify(['EVENT', { id: toHex(id), pubkey: this.me, created_at: at, kind: KIND, tags, content, sig: toHex(sig) }]);
      const now = Date.now();
      for (const l of this.links) if (l.ws?.readyState === 1 && l.quiet <= now) {
        l.ws.send(text);
        // Every so often, see how long it takes them to say they have it.
        if (!l.out || this.now() - l.out.at > 4000) {
          if (l.out && l.ms !== null) l.ms = Math.max(l.ms, 4000);          // it used to answer
          l.out = { id: toHex(id), at: this.now() };
        }
      }
    }).catch(() => {});
    return this.queue;
  }

  /** How our own line is doing: there and back in ms by the quickest relay, or null, and how many of them we have. */
  get line() {
    const open = this.links.filter((l) => l.ws?.readyState === 1), ms = open.map((l) => l.ms).filter((k) => k !== null);
    return { ms: ms.length ? Math.round(Math.min(...ms)) : null, n: open.length, of: this.links.length };
  }

  close() {
    this.closed = true;
    for (const l of this.links) { clearTimeout(l.timer); l.ws?.close(); }
  }

  _connect(l) {
    if (this.closed) return;
    try { l.ws = new WebSocket(l.url); } catch { return; }          // not allowed here at all
    l.ws.onopen = () => { l.since = Date.now(); this._subscribe(l); this._count(); };
    l.ws.onmessage = (e) => this._hear(l, e.data);
    l.ws.onerror = () => {};
    l.ws.onclose = () => {
      l.out = l.ms = null;
      this._count();
      if (this.closed) return;
      // One that stayed for a while is worth hurrying back to.
      l.tries = l.since && Date.now() - l.since > 30000 ? 0 : Math.min(l.tries + 1, 6);
      l.since = 0;
      l.timer = setTimeout(() => this._connect(l), 1000 * 2 ** l.tries);
    };
  }

  _count() {
    const up = this.links.some((l) => l.ws?.readyState === 1);
    if (up !== this.isUp) { this.isUp = up; this.onUp?.(up); }
  }

  _subscribe(l) {
    if (l.ws?.readyState !== 1) return;
    const since = Math.floor(Date.now() / 1000) - SKEW;
    l.ws.send(JSON.stringify(this.words.length ? ['REQ', 'p', { kinds: [KIND], '#d': this.words, since }] : ['CLOSE', 'p']));
  }

  _hear(l, data) {
    if (typeof data !== 'string' || data.length > LONGEST * 2 + 800) return;
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!Array.isArray(m)) return;
    if (m[0] === 'OK' && l.out && m[1] === l.out.id) { const ms = this.now() - l.out.at; l.ms = l.ms === null ? ms : l.ms * 0.6 + ms * 0.4; l.out = null; }
    if (m[0] === 'OK' && m[2] === false) {
      const why = String(m[3] || '');
      // Carrying on after a no is what gets an address banned.
      if (!/^duplicate/i.test(why)) l.quiet = /rate.?limit|slow down/i.test(why) ? Date.now() + PEACE : Infinity;
    } else if (m[0] === 'EVENT') this._read(m[2]);
  }

  async _read(ev) {
    if (!ev || ev.kind !== KIND || !HEX64.test(ev.id) || !HEX64.test(ev.pubkey) || !HEX128.test(ev.sig) || ev.pubkey === this.me) return;
    if (!Number.isInteger(ev.created_at) || Math.abs(Date.now() / 1000 - ev.created_at) > SKEW) return;
    if (typeof ev.content !== 'string' || ev.content.length > LONGEST || !Array.isArray(ev.tags) || ev.tags.length > 4) return;
    const word = ev.tags.find((t) => Array.isArray(t) && t[0] === 'd')?.[1];
    if (!this.words.includes(word)) return;
    // The signature is part of the name: a forged copy must not hide the real one.
    const name = ev.id + ev.sig;
    if (this.seen.has(name) || this.seenBefore.has(name)) return;
    this.seen.add(name);
    if (this.seen.size > 800) { this.seenBefore = this.seen; this.seen = new Set(); }
    let mine = this.keys.get(ev.pubkey);
    if (!mine) {
      if (this.keys.size > 200) this.keys.delete(this.keys.keys().next().value);
      this.keys.set(ev.pubkey, mine = bucket(PER_KEY));
    }
    if (!mine() || !this.checks()) return;
    // A relay is a stranger too, so its word is not enough.
    const id = await idOf(ev.pubkey, ev.created_at, ev.tags, ev.content);
    if (toHex(id) !== ev.id || !await verify(id, fromHex(ev.pubkey), fromHex(ev.sig))) return;
    let what;
    try { what = JSON.parse(ev.content); } catch { return; }
    if (!this.closed && what && typeof what === 'object' && !Array.isArray(what) && what.v === 1) this.onMessage(word, ev.pubkey, what);
  }
}
