/**
 * The last few seconds, kept in case somebody wants them.
 *
 * A small copy of the picture, with the sound, goes to a recorder all the while.
 * A recording can only be cut at its end, so a second one is begun before the first
 * is dropped: what you get is never shorter than `short` seconds nor longer than
 * `long`. Nothing leaves the device until you send it.
 *
 * Recording is work, and on a phone it is heat. There the picture is smaller, there
 * are fewer of them, and for most of the time only one recording is under way.
 */
const PHONE = { short: 4, long: 12, rate: 24, side: 768, bits: 2.2e6 }, DESK = { short: 8, long: 16, rate: 30, side: 1280, bits: 3.6e6 };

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
    this.how = matchMedia('(pointer: coarse)').matches ? PHONE : DESK;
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
      this.due = Math.max(-1 / this.how.rate, this.due + 1 / this.how.rate);
      const { ctx } = this;
      ctx.drawImage(this.canvas, 0, 0, this.copy.width, this.copy.height);
      this.stamp(ctx, this.copy.width, this.copy.height);
    }
    const { short, long } = this.how;
    if (this.tapes[1]?.age >= short) this._drop(this.tapes.shift());
    if (!this.tapes.length || (this.tapes.length === 1 && this.tapes[0].age >= long - short)) this._tape();
  }

  _begin(w, h, track) {
    this.stop();
    const k = Math.min(1, this.how.side / Math.max(w, h)), even = (v) => Math.max(2, Math.round((v * k) / 2) * 2);
    this.copy = Object.assign(document.createElement('canvas'), { width: even(w), height: even(h) });
    this.ctx = this.copy.getContext('2d', { alpha: false });
    this.stream = this.copy.captureStream(this.how.rate);
    if (track) this.stream.addTrack(track);
  }

  _tape() {
    try {
      const rec = new MediaRecorder(this.stream, { mimeType: this.kind, videoBitsPerSecond: this.how.bits, audioBitsPerSecond: 128e3 }), t = { rec, parts: [], age: 0 };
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
