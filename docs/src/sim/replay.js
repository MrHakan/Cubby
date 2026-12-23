/** Input recordings: runs of identical masks, as "mask count" in base 32/36. */

export function encodeInputs(masks) {
  let out = '';
  for (let i = 0; i < masks.length;) {
    let n = 1;
    while (i + n < masks.length && masks[i + n] === masks[i]) n++;
    out += masks[i].toString(32) + n.toString(36) + '.';
    i += n;
  }
  return out;
}

export function decodeInputs(text) {
  const out = [];
  for (const part of text.split('.')) {
    if (!part) continue;
    const mask = parseInt(part[0], 32);
    const n = parseInt(part.slice(1), 36);
    for (let i = 0; i < n; i++) out.push(mask);
  }
  return out;
}

/** Records as the run happens, already run-length encoded. */
export class Recorder {
  constructor() { this.parts = []; this.mask = -1; this.n = 0; }
  push(mask) {
    if (mask === this.mask) { this.n++; return; }
    if (this.n) this.parts.push(this.mask.toString(32) + this.n.toString(36));
    this.mask = mask; this.n = 1;
  }
  toString() {
    const tail = this.n ? this.mask.toString(32) + this.n.toString(36) : '';
    return [...this.parts, tail].join('.');
  }
}
