/**
 * Sound: a small synthesised band, and the noises Cubby makes.
 *
 * The music follows the simulation's clock rather than the other way round.
 * Each frame asks "what does the song play in the next 150 ms?", works out
 * when that is in audio time, and schedules it. So the beat you hear is the
 * beat the blocks swap on, slow motion slows the band down, and a stutter
 * can't pull them apart.
 *
 * No samples: everything here is oscillators and filtered noise.
 */
import { BANDS, BARS, ORDER, compose } from './songs.js';
import { T } from '../sim/level.js';

const AHEAD = 0.15;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export class Audio {
  constructor(settings = { music: 0.7, sfx: 0.8 }) {
    this.settings = settings;
    this.ctx = null;
    this.song_ = null;
    this.next = 0;
    this.anchor = null;
    this.rate = 1;
    this.on = new Set();
    this.chain = 0;             // consecutive jumps climb the chord
    this.tail = null;           // the last level's song, on its way out
    this.vol = 1;
  }

  // -------------------------------------------------------------- plumbing

  /** Browsers want a gesture before they allow sound. Safe to call often. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try { this.attach(new Ctx({ latencyHint: 'interactive' })); } catch { this.ctx = null; }
  }

  /** Everything that can be heard, as a track to record. Null until there is sound. */
  tap() {
    if (this.ctx?.state !== 'running' || !this.ctx.createMediaStreamDestination) return null;
    if (!this.tapped) { this.tapped = this.ctx.createMediaStreamDestination(); this.last.connect(this.tapped); }
    return this.tapped.stream.getAudioTracks()[0] || null;
  }

  /** Build the mixer on a context (a real one, or an offline one for tests). */
  attach(ctx) {
    this.ctx = ctx;
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.16;
    comp.connect(ctx.destination);
    this.last = comp;
    this.out = gain(0.9, comp);
    this.musicGain = gain(this.settings.music, this.out);
    this.sfxGain = gain(this.settings.sfx, this.out);
    this.tone = ctx.createBiquadFilter();      // the whole band, heard through a wall until it isn't
    this.tone.type = 'lowpass'; this.tone.frequency.value = 900; this.tone.Q.value = 0.4;
    this.tone.connect(this.musicGain);
    this.music = gain(1, this.tone);

    const len = Math.floor(ctx.sampleRate * 1.9), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        lp += ((Math.random() * 2 - 1) - lp) * (0.75 - t * 0.6);
        d[i] = lp * (1 - t) ** 3.2;
      }
    }
    const verb = ctx.createConvolver();
    verb.buffer = ir;
    const wet = gain(0.55, this.tone);
    verb.connect(wet);
    this.verb = gain(1, verb);
    const wetS = ctx.createConvolver(); wetS.buffer = ir; wetS.connect(gain(0.6, this.sfxGain));
    this.sfxVerb = gain(1, wetS);

    this.delay = ctx.createDelay(1.5);
    this.delay.delayTime.value = 0.35;
    const fb = gain(0.34, this.delay), damp = ctx.createBiquadFilter();
    damp.type = 'lowpass'; damp.frequency.value = 2600;
    this.delay.connect(damp); damp.connect(fb); damp.connect(gain(0.5, this.music));
    this.echo = gain(1, this.delay);

    const n = ctx.sampleRate, nb = ctx.createBuffer(1, n, n), nd = nb.getChannelData(0);
    for (let i = 0; i < n; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    if (this.meta) this._mix(0);
  }

  setLevels({ music, sfx }) {
    this.settings.music = music; this.settings.sfx = sfx;
    if (!this.ctx) return;
    this.musicGain.gain.setTargetAtTime(music, this.ctx.currentTime, 0.03);
    this.sfxGain.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.03);
  }

  // ----------------------------------------------------------------- song

  /** Start a level's song from its first beat. */
  song(meta, world, quiet = false) {
    this.tail = null;
    this.meta = meta;
    this.bpm = meta.bpm;
    this.song_ = compose(meta.world, (meta.seed ?? meta.index) + 1);
    this.line = null;
    this.next = 0;
    this.anchor = null;
    this.quiet = quiet;
    this.ticks = world.level.tiles.some((t) => t === T.BEAT_A || t === T.BEAT_B || t === T.PISTON) ? world.level.swap : 0;
    this.setProgress(world.notesTaken, world.notesTotal);
    if (this.ctx) this.delay.delayTime.setTargetAtTime((60 / meta.bpm) * 0.75, this.ctx.currentTime, 0.05);
  }

  /**
   * On to the next level without stopping. The finished song plays on while
   * Cubby walks, further away with every bar; the new one waits for the line.
   */
  walkOn(meta, world) {
    let tail = null;
    if (this.ctx && this.anchor != null) {
      const six = 60 / this.bpm / 4 / this.rate;
      tail = {
        song: this.song_, on: this.on, six, step: this.next, at: this.anchor + this.next * six,
        from: this.ctx.currentTime, long: 4.2,
      };
    }
    this.song(meta, world);
    this.tail = tail;
    if (this.ctx) this.tone.frequency.cancelScheduledValues(this.ctx.currentTime);
    if (this.ctx) this.tone.frequency.setTargetAtTime(750, this.ctx.currentTime + 0.6, 1.3);
  }

  _playTail(now) {
    const k = this.tail;
    if (k.at < now - 0.02) k.at = now;               // paused on the road
    while (k.at < now + AHEAD) {
      const left = 1 - (k.at - k.from) / k.long;
      if (left <= 0) { this.tail = null; return; }
      const mine = [this.song_, this.on, this.ticks];
      this.song_ = k.song; this.on = k.on; this.ticks = 0; this.vol = left ** 1.3;
      this.playStep(k.step, k.at + (k.step & 1 ? k.song.band.swing * k.six : 0), k.six);
      [this.song_, this.on, this.ticks] = mine;
      this.vol = 1;
      k.step++;
      k.at += k.six;
    }
  }

  setProgress(have, total) {
    const n = have >= total ? ORDER.length : Math.floor((have / total) * ORDER.length + 0.35);
    // A fight starts with the rhythm section already in.
    const fight = this.meta?.boss && !this.quiet;
    this.on = new Set([...(fight ? ['drums', 'bass'] : []), ...ORDER.slice(0, n)]);
    this.share = Math.max(fight ? 0.45 : 0, total ? have / total : 0);
    this._mix(0.5);
  }

  /** The band room: exactly these players, right up close. */
  players(on) { this.on = new Set(on); this.share = 1; this._mix(0.2); }

  _mix(time) {
    if (!this.ctx) return;
    const f = this.paused ? 380 : 750 * (17000 / 750) ** (this.share || 0);
    this.tone.frequency.setTargetAtTime(f, this.ctx.currentTime, Math.max(0.02, time * 0.4));
    this.music.gain.setTargetAtTime((this.quiet ? 0.55 : 1) * (this.paused ? 0.5 : 1), this.ctx.currentTime, 0.1);
  }

  hush(on) { this.paused = on; this._mix(0.2); }

  /** Called every frame with the running world and its current speed. */
  frame(world, speed) {
    if (!this.ctx || !this.song_ || speed <= 0 || this.ctx.state !== 'running') { this.anchor = null; return; }
    const now = this.ctx.currentTime;
    if (this.tail) this._playTail(now);
    if (!world.s.started) { this.anchor = null; this.next = 0; return; }
    const lag = Math.min(0.06, this.ctx.outputLatency || 0);
    const seen = now - lag - world.time / speed;
    // Follow the simulation gently, unless it has jumped.
    if (this.anchor == null || speed !== this.rate || Math.abs(seen - this.anchor) > 0.07) {
      this.anchor = seen;
      this.rate = speed;
      this.next = Math.max(this.next, Math.ceil(world.beat * 4 - 0.01));
      if (this.next > world.beat * 4 + 8) this.next = Math.ceil(world.beat * 4);
    } else this.anchor += (seen - this.anchor) * 0.05;

    const six = 60 / this.bpm / 4;
    for (let guard = 0; guard < 16; guard++) {
      const swing = this.next & 1 ? this.song_.band.swing * six : 0;
      const t = this.anchor + (this.next * six + swing) / speed;
      if (t > now + AHEAD) break;
      if (t > now - 0.02) this.playStep(this.next, Math.max(t, now), six / speed);
      this.next++;
    }
  }

  /** Everything the band plays on one 16th. */
  playStep(step, t, six) {
    const { band: b, lead } = this.song_;
    const s = step % 16, bar = Math.floor(step / 16) % BARS;
    const chord = b.chords[bar % b.chords.length], root = b.root;
    const on = this.on;
    const human = 1 + Math.sin(step * 12.9898) * 0.08;

    // Always there: a slow pulse and the bare root, so silence still has a floor.
    if (!on.has('drums') && (s === 0 || s === 8)) this._kick(t, 0.32);
    if (s === 0 && !on.has('comp')) this._pad(t, [root + chord[0] - 12, root + chord[0] - 5], six * 16, 0.07);
    if (this.ticks && step % 4 === 0) {
      const beat = step / 4, k = beat % this.ticks;
      const last = k === this.ticks - 1;
      this._wood(t, k === 0 ? 1450 : last ? 1150 : 860, k === 0 ? 0.13 : last ? 0.09 : 0.045);
    }

    if (on.has('drums')) {
      if (b.kick[s] === 'x') this._kick(t, 0.5 * human);
      if (b.snare[s] === 'x') this._snare(t, (s % 4 === 0 ? 0.4 : 0.18) * human);
      if (b.hat[s] === 'x') this._hat(t, (s % 4 === 2 ? 0.15 : 0.08) * human, s % 8 === 6 ? 0.09 : 0.035);
      if (bar % 4 === 3 && s >= 12) this._snare(t, 0.09 + (s - 12) * 0.05);
    }
    if (on.has('bass') && b.bass[s] === 'x') {
      const note = s >= 12 && bar % 2 ? chord[2] : s % 8 === 6 ? chord[0] + 12 : chord[0];
      this._bass(t, root - 24 + note, six * (b.bassVoice === 'round' ? 3 : 1.7), (b.bassVoice === 'pick' ? 0.13 : 0.17) * human, b.bassVoice);
    }
    if (on.has('comp') && b.comp[s] === 'x') this._keys(t, chord.map((c) => root + c), six * (b.keys === 'pad' || b.keys === 'strings' ? 15 : 1.8), 0.12 * human, b.keys);
    if (on.has('arp') && b.arp[s] === 'x') {
      const idx = b.arpNotes[Math.floor(step / (b.arp === 'xxxxxxxxxxxxxxxx' ? 1 : 2)) % b.arpNotes.length];
      this._pluck(t, root + 12 + chord[idx], 0.15 * human * (s % 4 === 0 ? 1.25 : 0.85), b.pluck);
    }
    if (on.has('lead')) {
      const n = lead.get(step % (BARS * 16));
      if (n) this._lead(t, n.midi, n.len * six * 0.94, 0.15, b.lead);
    }
  }

  // ----------------------------------------------------------- instruments

  _osc(type, f, t, end, to, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    o.connect(to); o.start(t); o.stop(end + 0.03);
    return o;
  }

  _env(t, a, peak, d, sus, len, r, to) {
    const g = this.ctx.createGain(), p = g.gain;
    p.setValueAtTime(0.0001, t);
    peak *= this.vol;
    p.linearRampToValueAtTime(peak, t + a);
    p.setTargetAtTime(peak * sus, t + a, d);
    p.setTargetAtTime(0.0001, t + Math.max(a, len), r);
    g.connect(to);
    return g;
  }

  _filter(type, f, q, to) {
    const n = this.ctx.createBiquadFilter();
    n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to);
    return n;
  }

  _noise(t, dur, to) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf; s.loop = true;
    s.connect(to); s.start(t, Math.random() * 0.8); s.stop(t + dur + 0.05);
    return s;
  }

  _kick(t, v, to = this.music) {
    const g = this._env(t, 0.002, v, 0.07, 0, 0.05, 0.06, to);
    const o = this._osc('sine', 150, t, t + 0.4, g);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
  }

  _snare(t, v, to = this.music) {
    const g = this._env(t, 0.001, v, 0.045, 0, 0.02, 0.05, to);
    this._noise(t, 0.25, this._filter('bandpass', 2100, 0.7, g));
    const b = this._env(t, 0.001, v * 0.6, 0.03, 0, 0.01, 0.03, to);
    this._osc('triangle', 210, t, t + 0.15, b).frequency.exponentialRampToValueAtTime(150, t + 0.06);
  }

  _hat(t, v, len) {
    const g = this._env(t, 0.001, v, len, 0, 0.005, len * 0.6, this.music);
    this._noise(t, len * 5, this._filter('highpass', 7800, 0.6, g));
  }

  _wood(t, f, v, to = this.musicGain) {
    const g = this._env(t, 0.001, v, 0.018, 0, 0.004, 0.02, to);
    this._osc('sine', f, t, t + 0.12, g);
    this._osc('triangle', f * 1.52, t, t + 0.1, g);
  }

  _bass(t, m, len, v, kind) {
    const f = hz(m);
    const g = this._env(t, 0.006, v, 0.16, 0.55, len, 0.05, this.music);
    if (kind === 'saw') {
      const lp = this._filter('lowpass', 900, 5, g);
      lp.frequency.setValueAtTime(1300, t); lp.frequency.exponentialRampToValueAtTime(240, t + 0.16);
      this._osc('sawtooth', f, t, t + len + 0.2, lp); this._osc('square', f / 2, t, t + len + 0.2, lp);
    } else {
      const lp = this._filter('lowpass', kind === 'pick' ? 950 : 520, 1.2, g);
      this._osc('triangle', f, t, t + len + 0.25, lp); this._osc('sine', f, t, t + len + 0.25, g);
      if (kind === 'pick') this._osc('square', f, t, t + 0.05, lp);
    }
  }

  _pad(t, notes, len, v) {
    const g = this._env(t, 0.35, v, 1, 0.9, len, 0.35, this.music);
    g.connect(this.verb);
    const lp = this._filter('lowpass', 1300, 0.6, g);
    for (const m of notes) for (const d of [-7, 6]) this._osc('sawtooth', hz(m), t, t + len + 1.4, lp, d);
  }

  _keys(t, notes, len, v, kind) {
    if (kind === 'pad' || kind === 'strings') { this._pad(t, notes, len, v * (kind === 'pad' ? 0.42 : 0.5)); return; }
    const poly = kind === 'poly', organ = kind === 'organ';
    const g = this._env(t, 0.006, v * (poly ? 0.8 : organ ? 0.46 : 0.62), poly ? 0.14 : 0.3, organ ? 0.8 : 0.25, len, 0.07, this.music);
    const send = this.ctx.createGain(); send.gain.value = 0.4; g.connect(send); send.connect(this.verb);
    const lp = this._filter('lowpass', poly ? 2600 : 2400, poly ? 2 : 0.5, g);
    if (poly) lp.frequency.exponentialRampToValueAtTime(700, t + 0.2);
    for (const m of notes) {
      const f = hz(m), end = t + len + 0.35;
      if (poly) { this._osc('sawtooth', f, t, end, lp, -8); this._osc('sawtooth', f, t, end, lp, 8); }
      else if (organ) { this._osc('sine', f, t, end, lp); this._osc('sine', f * 2, t, end, lp); this._osc('triangle', f * 3, t, t + 0.08, lp); }
      else { this._osc('sine', f, t, end, lp); this._osc('triangle', f, t, end, lp); }
    }
  }

  _pluck(t, m, v, kind, to = this.music) {
    const f = hz(m);
    const set = {
      musicbox: [['sine', 1, 0.5], ['sine', 4, 0.09], ['sine', 6.8, 0.03]],
      marimba: [['sine', 1, 0.2], ['sine', 3.9, 0.04], ['triangle', 1, 0.1]],
      guitar: [['triangle', 1, 0.28], ['sawtooth', 1, 0.05], ['sine', 2, 0.14]],
      synth: [['sawtooth', 1, 0.09], ['square', 0.5, 0.07]],
    }[kind] || [];
    for (const [type, mult, decay] of set) {
      const g = this._env(t, 0.002, v * (mult > 1 ? 0.35 : 1) * (type === 'sawtooth' ? 0.5 : 1), decay, 0, 0.01, decay, to);
      if (to === this.music) { const s = this.ctx.createGain(); s.gain.value = 0.35; g.connect(s); s.connect(this.echo); }
      this._osc(type, f * mult, t, t + decay * 7, kind === 'synth' ? this._filter('lowpass', 2400, 3, g) : g);
    }
  }

  _lead(t, m, len, v, kind) {
    const f = hz(m), end = t + len + 0.4;
    const g = this._env(t, kind === 'choir' ? 0.05 : 0.018, v, 0.2, 0.72, len, 0.07, this.music);
    for (const [bus, k] of [[this.verb, 0.4], [this.echo, 0.3]]) { const s = this.ctx.createGain(); s.gain.value = k; g.connect(s); s.connect(bus); }
    const vib = this.ctx.createOscillator(), depth = this.ctx.createGain();
    vib.frequency.value = 5.4; depth.gain.setValueAtTime(0, t); depth.gain.linearRampToValueAtTime(f * 0.007, t + Math.min(0.35, len));
    vib.connect(depth); vib.start(t); vib.stop(end);
    const add = (type, mult, to, det = 0) => { const o = this._osc(type, f * mult, t, end, to, det); depth.connect(o.frequency); };
    if (kind === 'flute' || kind === 'whistle') {
      add('sine', 1, g); add('triangle', 1, this._filter('lowpass', 2600, 0.5, g));
      const br = this._env(t, 0.01, v * 0.22, 0.05, 0.25, len, 0.05, this.music);
      this._noise(t, len, this._filter('bandpass', f * 2, 5, br));
    } else if (kind === 'brass') {
      const lp = this._filter('lowpass', 700, 1.4, g);
      lp.frequency.setValueAtTime(700, t); lp.frequency.linearRampToValueAtTime(3400, t + 0.06); lp.frequency.setTargetAtTime(1900, t + 0.08, 0.15);
      add('sawtooth', 1, lp, -6); add('sawtooth', 1, lp, 7); add('square', 0.5, lp);
    } else if (kind === 'reed' || kind === 'square') {
      const lp = this._filter('lowpass', kind === 'reed' ? 1900 : 3000, 1, g); lp.gain.value = 0;
      add('square', 1, lp, -4); add(kind === 'reed' ? 'triangle' : 'square', 1, lp, 5);
      g.gain.value *= 0.6;
    } else {
      const lp = this._filter('lowpass', 2500, 0.8, g);
      for (const d of [-14, -5, 6, 13]) add('sawtooth', 1, lp, d);
    }
  }

  // --------------------------------------------------------------- effects

  /** Chord tones under the current bar, so effects are always in key. */
  _chord(world) {
    const b = this.song_.band;
    const bar = Math.floor(world.beat / 4) % BARS;
    return b.chords[bar % b.chords.length].map((c) => b.root + c);
  }

  /** The nth step of the scale, up and down like a hand on a keyboard. */
  _step(n) {
    const b = this.song_.band, k = ((n % 14) + 14) % 14, up = k < 8 ? k : 14 - k, l = b.scale.length;
    return b.root + b.scale[up % l] + 12 * Math.floor(up / l);
  }

  _note(t, m, v, kind, wet = 0) {
    this._pluck(t, m, v, kind, this.sfxGain);
    if (wet) this._pluck(t, m, v * wet, kind, this.sfxVerb);
  }

  /** The crotchets carry the level's own melody, one note at a time. */
  _tune(t, i, world) {
    this.line ||= [...this.song_.lead.entries()].sort((a, b) => a[0] - b[0]).map(([, n]) => n.midi);
    const m = this.line[i % this.line.length], c = this._chord(world);
    // Bend it to the chord that happens to be sounding, so it is never wrong.
    const ok = [-12, 0, 12, 24].flatMap((o) => c.map((k) => k + o)).reduce((a, k) => (Math.abs(k - m) < Math.abs(a - m) ? k : a), c[0]);
    this._chime(t, ok, 0.13, 0.4); this._note(t, ok, 0.14, 'marimba');
  }

  /** The level is being rearranged: everything goes up, and comes down as something else. */
  rebuild(more) {
    if (!this.ctx || !this.song_) return;
    const t = this.ctx.currentTime + 0.01, b = this.song_.band, c = b.chords[0].map((k) => b.root + k);
    this._sweep(t, 1.5, 120, 5200, 0.28, 'bandpass', 1.4);
    this._kick(t, 1, this.sfxGain);
    for (let i = 0; i < 16; i++) { const k = more ? i : 15 - i; this._chime(t + 0.12 + i * 0.075, c[k % 4] + 12 * Math.floor(k / 4), 0.07 + i * 0.004, 0.6); }
    [0, 0.09, 0.19, 0.31, 0.46, 0.66].forEach((d, i) => this._wood(t + 0.35 + d, 420 + i * 130, 0.16, this.sfxGain));
    this._kick(t + 1.42, 1, this.sfxGain); this._snare(t + 1.42, 0.5, this.sfxGain);
    c.forEach((m, i) => { this._chime(t + 1.44 + i * 0.012, m + 24, 0.16, 1.4); this._lead(t + 1.44, m, 0.7, 0.07, 'brass'); });
  }

  /** Portals: 'open', 'through', 'join' or 'part'. In the key of whatever is playing. */
  portal(kind) {
    if (!this.ctx || !this.song_) return;
    const t = this.ctx.currentTime + 0.01, b = this.song_.band, c = b.chords[0].map((k) => b.root + k + 12);
    const run = { open: [0, 1, 2, 3], through: [3, 2, 1, 0, 1, 2, 3], join: [0, 2, 3], part: [3, 1, 0] }[kind];
    run.forEach((k, i) => this._chime(t + i * 0.075, c[k % c.length], 0.13, 0.7));
    if (kind !== 'join') this._sweep(t, 0.6, kind === 'part' ? 1800 : 260, kind === 'part' ? 200 : 2600, 0.1, 'bandpass', 2);
  }

  /** A few notes for a picture: which steps of the chord, how long after each other, how long they ring. */
  emote(what) {
    if (!this.ctx || !this.song_) return;
    const t = this.ctx.currentTime + 0.01, b = this.song_.band, c = b.chords[0].map((k) => b.root + k + 24);
    const [run, gap, ring] = { wave: [[1, 3, 1, 3], 0.1, 0.25], here: [[3, 1, 0], 0.09, 0.3], go: [[0, 1, 3], 0.07, 0.25], wait: [[2, 2], 0.24, 0.2], yes: [[1, 3], 0.09, 0.4], love: [[0, 2, 3, 2], 0.13, 0.6], laugh: [[3, 2, 3, 2, 3], 0.08, 0.12], cry: [[2, 1, 0], 0.22, 0.6],
      // Up is up and down is down, and far takes longer.
      upnear: [[0, 3], 0.11, 0.3], upfar: [[0, 3], 0.34, 0.4], near: [[1, 1], 0.11, 0.3], far: [[1, 1], 0.34, 0.4], downnear: [[3, 0], 0.11, 0.3], downfar: [[3, 0], 0.34, 0.4], halt: [[0, 0, 0], 0.09, 0.12] }[what];
    run.forEach((k, i) => this._chime(t + i * gap, c[k % c.length] - (what === 'cry' ? 12 : 0), 0.08, ring));
  }

  _blip(t, f0, f1, dur, v, type = 'triangle', wet = 0) {
    const g = this._env(t, 0.003, v, dur * 0.5, 0, dur * 0.3, dur * 0.3, this.sfxGain);
    if (wet) { const s = this.ctx.createGain(); s.gain.value = wet; g.connect(s); s.connect(this.sfxVerb); }
    this._osc(type, f0, t, t + dur * 2, g).frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  }

  _sweep(t, dur, f0, f1, v, type = 'bandpass', q = 1) {
    const g = this._env(t, dur * 0.12, v, dur * 0.4, 0, dur * 0.5, dur * 0.2, this.sfxGain);
    const f = this._filter(type, f0, q, g);
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    this._noise(t, dur * 1.6, f);
  }

  _chime(t, m, v, decay = 0.5) {
    for (const [mult, k] of [[1, 1], [2.76, 0.35], [5.4, 0.14]]) {
      const g = this._env(t, 0.002, v * k, decay / mult ** 0.5, 0, 0.01, decay / mult ** 0.5, this.sfxGain);
      const s = this.ctx.createGain(); s.gain.value = 0.5; g.connect(s); s.connect(this.sfxVerb);
      this._osc('sine', hz(m) * mult, t, t + decay * 6, g);
    }
  }

  events(events, world) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.song_) {
      for (const e of events) if (e.type === 'note' || e.type === 'spawn') this.setProgress(world.notesTaken, world.notesTotal);
      return;
    }
    const t = this.ctx.currentTime + 0.002, c = this._chord(world), big = world.s.big;
    const up = big ? 0 : 12;
    for (const e of events) {
      switch (e.type) {
        case 'jump': this._blip(t, hz(c[this.chain % 4] + up), hz(c[this.chain % 4] + up) * 1.35, 0.11, 0.17); this.chain++; break;
        case 'walljump': this._blip(t, hz(c[(this.chain + 1) % 4] + up), hz(c[(this.chain + 1) % 4] + up) * 1.35, 0.1, 0.17); this._sweep(t, 0.06, 900, 300, 0.12); this.chain++; break;
        case 'slamjump': this._blip(t, hz(c[0]), hz(c[0] + 19), 0.22, 0.24); this._blip(t + 0.02, hz(c[2]), hz(c[2] + 19), 0.22, 0.14); break;
        case 'land': this._sweep(t, 0.07, 420, 120, Math.min(0.3, e.speed * 0.016), 'lowpass'); this.chain = 0; break;
        case 'slam': this._sweep(t, 0.16, 2600, 300, 0.2); this._blip(t, 520, 130, 0.14, 0.14, 'square'); break;
        case 'slamland': this._kick(t, 0.95, this.sfxGain); this._sweep(t, 0.2, 900, 70, 0.4, 'lowpass'); this.chain = 0; break;
        case 'pop': this._sweep(t, 0.09, 500, 3200, 0.26); this._blip(t, 240, 980, 0.1, 0.3, 'sine'); this._pluck(t + 0.03, c[2] + 12, 0.2, 'marimba', this.sfxGain); break;
        case 'tuck': this._blip(t, 620, 1150, 0.06, 0.13, 'sine'); break;
        case 'grow': this._blip(t, 420, 210, 0.09, 0.2, 'sine'); break;
        case 'bonk': this._wood(t, 300, 0.4, this.sfxGain); break;
        case 'bump': this._wood(t, 420, 0.14, this.sfxGain); break;
        case 'taut': this._wood(t, 240, 0.2, this.sfxGain); this._blip(t, 150, 210, 0.12, 0.12, 'triangle'); break;
        case 'spring': this._blip(t, 170, e.hard ? 980 : 700, 0.2, 0.3, 'sine', 0.2); this._blip(t + 0.02, 340, e.hard ? 1900 : 1400, 0.16, 0.08, 'triangle'); break;
        case 'note':
          this.setProgress(e.count, e.total);
          [0, 1, 2, 3].forEach((k) => this._chime(t + k * 0.055, c[k] + 12, 0.15, 0.55));
          this._sweep(t, 0.7, 300, 7000, 0.1, 'bandpass', 0.7);
          break;
        case 'open': this._sweep(t, 0.7, 240, 60, 0.5, 'lowpass', 2); [0, 1, 2, 3, 4].forEach((k) => this._chime(t + 0.3 + k * 0.07, c[k % 4] + 12 + (k > 3 ? 12 : 0), 0.14, 0.9)); break;
        case 'grace': [0, 2, 1, 3, 2, 3].forEach((k, i) => this._chime(t + i * 0.05, c[k] + 24, 0.09, 0.35)); break;
        case 'break': for (let i = 0; i < 4; i++) this._sweep(t + i * 0.03, 0.12, 1500 - i * 240, 200, 0.26); this._kick(t, 0.5, this.sfxGain); break;
        case 'creak': this._sweep(t, 0.05, 3000, 2200, 0.08); break;
        case 'tear': this._sweep(t, 0.13, 2400, 6500, 0.16); break;
        case 'squash': this._sweep(t, 0.14, 1200, 90, 0.4, 'lowpass', 3); this._blip(t, 300, 620, 0.12, 0.2, 'square'); break;
        case 'shell': this._blip(t, hz(c[1] + 12), hz(c[1] + 24), 0.12, 0.17, 'sine', 0.4); this._chime(t + 0.04, c[3] + 12, 0.1, 0.3); break;
        case 'key': { const k = ((e.x % 8) + 8) % 8, up = k < 5 ? k : 8 - k; this._note(t, c[up % 4] + 12 + 12 * (up >> 2), 0.2, 'musicbox', 0.4); break; }
        case 'drum':
          this._kick(t, e.good ? 0.95 : 0.6, this.sfxGain); this._blip(t, e.good ? 240 : 170, 84, 0.16, 0.3, 'sine');
          if (e.good) [0, 2].forEach((k) => this._chime(t + k * 0.02, c[k] + 12, 0.1, 0.35));
          break;
        case 'inhale': this._sweep(t, 0.2, 1400, 240, 0.16); this._blip(t, 300, 120, 0.16, 0.14, 'sine'); break;
        case 'toot': [0, 1, 2, 3].forEach((k) => this._lead(t, c[k], 0.22, 0.12, 'brass')); this._kick(t, 0.6, this.sfxGain); break;
        case 'string': this._note(t, c[0], 0.16, 'guitar', 0.4); break;
        case 'pluck': this._note(t, this._step(e.of - e.n), 0.15, 'guitar', 0.5); break;
        case 'tune': this._tune(t, e.index, world); break;
        case 'leap': this._blip(t, 260, 1200, 0.13, 0.28, 'sine'); this._pluck(t + 0.03, c[1] + 24, 0.2, 'marimba', this.sfxGain); break;
        case 'hold': this._wood(t, e.on ? 1320 : 700, 0.16, this.sfxGain); if (e.on) this._chime(t, c[e.channel % 4] + 12, 0.1, 0.5); break;
        case 'solved': [0, 2, 3].forEach((k, i) => this._chime(t + i * 0.08, c[k] + 12, 0.15, 0.9)); break;
        case 'wear': [0, 1, 2, 3, 0, 1, 2, 3].forEach((k, i) => this._chime(t + i * 0.09, c[k] + 12 + (i > 3 ? 12 : 0), 0.1, 1.3)); this._sweep(t, 1.6, 300, 5200, 0.14, 'bandpass', 3); this._lead(t + 0.1, c[0] + 12, 1.3, 0.07, 'choir'); this._lead(t + 0.1, c[2] + 12, 1.3, 0.05, 'choir'); break;
        case 'unwear': [3, 1, 0].forEach((k, i) => this._chime(t + i * 0.07, c[k] + 12, 0.11, 0.5)); this._blip(t, 300, 900, 0.14, 0.16, 'sine'); break;
        case 'mist': this._sweep(t, 0.45, 1500, 160, 0.26, 'lowpass', 2); break;
        case 'back': this._blip(t + 0.05, 300, 640, 0.14, 0.13, 'sine', 0.3); break;
        case 'uncurse': {
          if (!e.near) break;
          // It cracks, everything holds its breath, and then the way comes up note by note.
          this._kick(t, 1, this.sfxGain); this._snare(t, 0.6, this.sfxGain); this._sweep(t, 0.5, 7000, 300, 0.4);
          [0, 0.05, 0.11].forEach((d, i) => this._wood(t + d, 900 - i * 210, 0.4, this.sfxGain));
          this._sweep(t + 0.15, 1.6, 160, 6500, 0.24, 'bandpass', 1.2);
          for (let i = 0; i < 16; i++) this._chime(t + 0.25 + i * 0.075, c[i % 4] + 12 * Math.floor(i / 4), 0.07 + i * 0.004, 0.7);
          this._kick(t + 1.5, 1, this.sfxGain);
          c.forEach((m, i) => { this._chime(t + 1.5 + i * 0.012, m + 24, 0.16, 1.5); this._lead(t + 1.5, m, 0.8, 0.07, 'brass'); });
          break;
        }
        case 'rescue': this._blip(t, 300, 640, 0.14, 0.14, 'sine', 0.3); break;
        case 'huff': this._blip(t, 180, 420, 0.16, 0.3, 'sine', 0.2); this._sweep(t, 0.14, 700, 200, 0.2); break;
        case 'spit': this._blip(t, 520, 190, 0.11, 0.16, 'square'); this._sweep(t, 0.08, 1800, 600, 0.12); break;
        case 'splat': this._sweep(t, 0.07, 900, 160, 0.1, 'lowpass', 3); break;
        case 'rain': this._sweep(t, 0.5, 3200, 500, 0.14); break;
        case 'roar': this._blip(t, 128, 52, 0.9, 0.42, 'sawtooth'); this._blip(t, 133, 57, 0.85, 0.3, 'square'); this._sweep(t, 0.9, 900, 140, 0.4, 'lowpass', 3); break;
        case 'bossjump': this._sweep(t, 0.25, 160, 700, 0.24, 'lowpass'); this._blip(t, 80, 190, 0.2, 0.25, 'triangle'); break;
        case 'bossland': this._kick(t, 1, this.sfxGain); this._sweep(t, 0.35, 700, 50, 0.5, 'lowpass'); break;
        case 'bossdash': this._sweep(t, 0.5, 260, 1300, 0.26); break;
        case 'bossbump': this._kick(t, 0.9, this.sfxGain); this._wood(t, 140, 0.5, this.sfxGain); this._sweep(t, 0.25, 1500, 90, 0.36, 'lowpass'); break;
        case 'bossstep': this._kick(t, 0.45, this.sfxGain); this._wood(t, 190, 0.2, this.sfxGain); break;
        case 'peck': this._wood(t, 620, 0.5, this.sfxGain); this._kick(t, 0.9, this.sfxGain); this._sweep(t, 0.2, 1900, 120, 0.3, 'lowpass'); break;
        case 'windup': this._wood(t, 260 + e.n * 90, 0.24, this.sfxGain); this._blip(t, 150 + e.n * 45, 230 + e.n * 70, 0.16, 0.14, 'triangle'); break;
        case 'topple': this._blip(t, 760, 90, 0.7, 0.2, 'triangle', 0.3); this._sweep(t, 0.7, 1800, 90, 0.26, 'lowpass'); break;
        case 'unstuck': this._blip(t, 210, 520, 0.09, 0.2, 'sine'); this._wood(t, 480, 0.25, this.sfxGain); break;
        case 'clank': this._chime(t, 93, 0.1, 0.12); this._wood(t, 520, 0.4, this.sfxGain); break;
        case 'bosshit':
          this._kick(t, 1, this.sfxGain); this._sweep(t, 0.4, 5200, 200, 0.42);
          [0, 1, 2, 3].forEach((k) => this._chime(t + 0.02 + k * 0.025, c[k] + 12, 0.16, 0.7));
          break;
        case 'freed': [0, 1, 2, 3, 0, 1, 2, 3].forEach((k, i) => this._chime(t + i * 0.07, c[k] + 12 + (i > 3 ? 12 : 0), 0.14, 0.9)); this._sweep(t, 1.1, 200, 8000, 0.16, 'bandpass', 0.6); break;
        case 'flip': this._blip(t, e.g < 0 ? 260 : 780, e.g < 0 ? 780 : 260, 0.26, 0.24, 'sine', 0.4); break;
        case 'plate': this._wood(t, 190, 0.5, this.sfxGain); this._kick(t, 0.4, this.sfxGain); [0, 2].forEach((k) => this._chime(t + 0.1 + k * 0.05, c[k] + 12, 0.1, 0.4)); break;
        case 'bell': [0, 0.42].forEach((d, i) => this._chime(t + d, c[0] + 24 - (i ? 5 : 0), 0.17, 1)); break;
        case 'chase': this._sweep(t, 1.4, 60, 420, 0.55, 'lowpass', 4); this._blip(t, 90, 36, 1.1, 0.5, 'sawtooth'); break;
        case 'die':
          this._blip(t, 520, 70, 0.32, 0.26, 'square'); this._sweep(t, 0.3, 2400, 120, 0.28);
          this.tone.frequency.cancelScheduledValues(t); this.tone.frequency.setTargetAtTime(320, t, 0.05);
          break;
        case 'spawn': this.setProgress(world.notesTaken, world.notesTotal); this._blip(t, 300, 640, 0.12, 0.13, 'sine'); break;
        case 'win': {
          // The blocks come up behind.
          for (let i = 0; i < 3; i++) { this._kick(t + 0.05 + i * 0.09, 0.5, this.sfxGain); this._sweep(t + 0.05 + i * 0.09, 0.12, 700, 90, 0.2, 'lowpass'); }
          const k = this.song_.band;
          [0, 1, 2, 3].forEach((i) => this._chime(t + i * 0.08, k.root + 12 + k.chords[0][i], 0.17, 1.1));
          this._chime(t + 0.36, k.root + 24 + k.chords[0][0], 0.2, 1.6);
          this._sweep(t, 0.8, 400, 9000, 0.12, 'bandpass', 0.6);
          break;
        }
        default: break;
      }
    }
  }

  /** Somebody talking: a handful of notes from the chord, in their own register. */
  chatter(voice, n) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.song_) return;
    const c = this.song_.band.chords[0], root = this.song_.band.root + voice;
    let t = this.ctx.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      const m = root + c[Math.floor(Math.random() * 4)] + (Math.random() < 0.3 ? 12 : 0);
      this._blip(t, hz(m), hz(m) * (0.92 + Math.random() * 0.22), 0.06, 0.11, 'triangle', 0.15);
      t += 0.075 + Math.random() * 0.04;
    }
  }

  /** Menu noises. */
  ui(kind) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.002;
    if (kind === 'move') this._wood(t, 980, 0.12, this.sfxGain);
    else if (kind === 'back') this._blip(t, 520, 300, 0.07, 0.14, 'sine');
    else { this._wood(t, 760, 0.2, this.sfxGain); this._blip(t + 0.02, 440, 880, 0.08, 0.14, 'sine'); }
  }
}

export { BANDS };
