/**
 * The last few seconds, kept in case somebody wants them.
 *
 * A small copy of the picture, with the sound, goes to a recorder all the while.
 * A recording can only be cut at its end, so there are always two under way, one
 * begun after the other: the older one is never shorter than SHORT seconds nor
 * longer than twice that, and it is the one you get. Nothing leaves the device
 * until you send it.
 */
const SHORT = 8;                        // seconds
const RATE = 30;                        // pictures a second
const LONG_SIDE = [960, 1280];          // on a phone, and on anything else

/** What can be made here, the most widely understood first. Messengers want the first kind. */
const KINDS = [
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01F,opus', 'video/mp4;codecs=avc1.42E01E,opus', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm',
];
export const kindOfClip = () => (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream ? null : KINDS.find((k) => MediaRecorder.isTypeSupported(k)) || null);

export class Clips {
  /**
   * @param {object} o
   * @param {HTMLCanvasElement} o.canvas the game's
   * @param {() => MediaStreamTrack|null} o.sound
   * @param {(ctx: CanvasRenderingContext2D, w: number, h: number) => void} o.stamp whatever should stand in the corner
   */
  constructor({ canvas, sound, stamp }) {
    Object.assign(this, { canvas, sound, stamp });
    this.kind = kindOfClip();
    this.tapes = [];                    // { rec, parts, age }, the oldest first
    this.copy = null;
    this.due = 0;
    this.on = true;                     // the setting
    this.tired = false;                 // this device has enough to do
    this.busy = false;
  }

  get can() { return !!this.kind && this.on && !this.tired; }
  /** Seconds that could be had right now. */
  get length() { return this.tapes[0]?.age ?? 0; }

  /** Right after a picture has been drawn, while it is still there. @param {boolean} live whether anything is happening in it */
  frame(dt, live) {
    if (!this.can) { this.stop(); return; }
    if (!live) { for (const t of this.tapes) if (t.rec.state === 'recording') t.rec.pause(); return; }
    const { width, height } = this.canvas, c = this.copy, track = this.sound();
    // Turned round, or the sound has come on: from the beginning.
    if (!c || Math.abs(c.width / c.height - width / height) > 0.02 || (track && !this.stream?.getAudioTracks().length)) this._begin(width, height, track);
    for (const t of this.tapes) { if (t.rec.state === 'paused') t.rec.resume(); t.age += dt; }
    this.due -= dt;
    if (this.due <= 0) {
      this.due = Math.max(-1 / RATE, this.due + 1 / RATE);
      const { ctx } = this;
      ctx.drawImage(this.canvas, 0, 0, this.copy.width, this.copy.height);
      this.stamp(ctx, this.copy.width, this.copy.height);
    }
    if (this.tapes[1]?.age >= SHORT) this._drop(this.tapes.shift());
    if (!this.tapes.length || (this.tapes.length === 1 && this.tapes[0].age >= SHORT)) this._tape();
  }

  _begin(w, h, track) {
    this.stop();
    const long = LONG_SIDE[matchMedia('(pointer: coarse)').matches ? 0 : 1], k = Math.min(1, long / Math.max(w, h)), even = (v) => Math.max(2, Math.round((v * k) / 2) * 2);
    this.copy = Object.assign(document.createElement('canvas'), { width: even(w), height: even(h) });
    this.ctx = this.copy.getContext('2d', { alpha: false });
    this.stream = this.copy.captureStream(RATE);
    if (track) this.stream.addTrack(track);
  }

  _tape() {
    try {
      const rec = new MediaRecorder(this.stream, { mimeType: this.kind, videoBitsPerSecond: 3.6e6, audioBitsPerSecond: 128e3 }), t = { rec, parts: [], age: 0 };
      rec.ondataavailable = (e) => { if (e.data.size) t.parts.push(e.data); };
      rec.onerror = () => { this.tired = true; };
      rec.start();
      this.tapes.push(t);
    } catch { this.tired = true; }
  }

  _drop(t) { t.rec.ondataavailable = null; if (t.rec.state !== 'inactive') t.rec.stop(); }

  /** The last seconds as a file, or null if there are none yet. @returns {Promise<{file: File, seconds: number}|null>} */
  async take(name) {
    const t = this.tapes[0];
    if (!t || t.age < 1.5 || this.busy) return null;
    this.busy = true;
    this.tapes.shift();
    await new Promise((ok) => { t.rec.onstop = ok; if (t.rec.state === 'inactive') ok(); else t.rec.stop(); });
    this.busy = false;
    if (!t.parts.length) return null;
    const type = this.kind.split(';')[0];
    return { file: new File(t.parts, `${name}.${type === 'video/mp4' ? 'mp4' : 'webm'}`, { type }), seconds: t.age };
  }

  stop() { for (const t of this.tapes.splice(0)) this._drop(t); }
}

/** Hand a file to whatever this device shares with, or else save it. @returns {Promise<'shared'|'saved'|'no'>} */
export async function handFile(file, { text = '', save = false } = {}) {
  if (!save && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share(navigator.canShare({ files: [file], text }) ? { files: [file], text } : { files: [file] }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'no'; }
  }
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url; a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
  return 'saved';
}
