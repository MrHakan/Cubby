/**
 * Instance buffers. One instance is one block:
 *
 *   x y z bevel | hx hy hz emissive | r g b group | quaternion | gloss ink sway bias
 *
 * `group` says which note paints it: 0 is always in colour (Cubby, notes,
 * anything you can use), 1 ground, 2 plants and props, 3 the distance.
 */
export const STRIDE = 20;

export class Batch {
  constructor(capacity = 256) {
    this.data = new Float32Array(capacity * STRIDE);
    this.n = 0;
  }

  clear() { this.n = 0; }

  _grow() {
    const next = new Float32Array(this.data.length * 2);
    next.set(this.data);
    this.data = next;
  }

  /** Upright block. Returns the offset, for callers that want to tweak it. */
  box(x, y, z, hx, hy, hz, col, opt = NONE) {
    if ((this.n + 1) * STRIDE > this.data.length) this._grow();
    const d = this.data, o = this.n++ * STRIDE;
    d[o] = x; d[o + 1] = y; d[o + 2] = z;
    d[o + 3] = opt.bevel ?? Math.min(0.07, hx * 0.5, hy * 0.5, hz * 0.5);
    d[o + 4] = hx; d[o + 5] = hy; d[o + 6] = hz; d[o + 7] = opt.glow || 0;
    d[o + 8] = col[0]; d[o + 9] = col[1]; d[o + 10] = col[2]; d[o + 11] = opt.group || 0;
    if (opt.quat) {
      d[o + 12] = opt.quat[0]; d[o + 13] = opt.quat[1]; d[o + 14] = opt.quat[2]; d[o + 15] = opt.quat[3];
      d[o + 16] = opt.gloss || 0; d[o + 17] = opt.ink || 0; d[o + 18] = 0; d[o + 19] = 0;
      return o;
    }
    const a = opt.rot || 0, b = opt.yaw || 0, c = opt.pitch || 0;
    if (a === 0 && b === 0 && c === 0) { d[o + 12] = 0; d[o + 13] = 0; d[o + 14] = 0; d[o + 15] = 1; }
    else {
      // roll about z, then yaw about y, then pitch about x
      const sz = Math.sin(a / 2), cz = Math.cos(a / 2), sy = Math.sin(b / 2), cy = Math.cos(b / 2);
      const sx = Math.sin(c / 2), cx = Math.cos(c / 2);
      // q = yaw * pitch * roll
      const px = cy * sx, py = sy * cx, pz = -sy * sx, pw = cy * cx;
      d[o + 12] = px * cz + py * sz;
      d[o + 13] = py * cz - px * sz;
      d[o + 14] = pz * cz + pw * sz;
      d[o + 15] = pw * cz - pz * sz;
    }
    d[o + 16] = opt.gloss || 0; d[o + 17] = opt.ink || 0; d[o + 18] = opt.sway || 0; d[o + 19] = opt.bias || 0;
    return o;
  }

  /** Sort by x so the renderer can draw just the slice on screen. */
  sortByX() {
    const order = Array.from({ length: this.n }, (_, i) => i).sort((a, b) => this.data[a * STRIDE] - this.data[b * STRIDE]);
    const next = new Float32Array(this.n * STRIDE);
    order.forEach((i, k) => next.set(this.data.subarray(i * STRIDE, (i + 1) * STRIDE), k * STRIDE));
    this.data = next;
    return this;
  }
}
const NONE = {};
