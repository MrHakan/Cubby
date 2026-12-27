/**
 * Keyboard, touch and gamepad, folded into the simulation's four input bits.
 *
 * Taps are latched: a press shorter than a frame still reaches the next step.
 */
import { IN } from '../sim/world.js';

const KEYS = {
  ArrowLeft: IN.LEFT, KeyA: IN.LEFT, ArrowRight: IN.RIGHT, KeyD: IN.RIGHT,
  Space: IN.JUMP, ArrowUp: IN.JUMP, KeyW: IN.JUMP, KeyZ: IN.JUMP, KeyC: IN.JUMP,
  KeyX: IN.SHIFT, KeyJ: IN.SHIFT, KeyK: IN.SHIFT, KeyE: IN.SHIFT, ShiftLeft: IN.SHIFT, ShiftRight: IN.SHIFT,
  ArrowDown: IN.SHIFT, KeyS: IN.SHIFT,
};
const SWALLOW = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']);

const NAMES = {
  arrows: { move: '← →', jump: 'Space', shift: 'X', portal: 'T' },
  wasd: { move: 'A D', jump: 'Space', shift: 'J', portal: 'T' },
  touch: { move: '◀ ▶', jump: 'jump', shift: 'size', portal: '', pads: true },
  pad: { move: 'stick', jump: 'A', shift: 'X', portal: 'LB' },
};

export class Input {
  constructor() {
    this.down = new Map();          // code -> bit
    this.touchBits = 0;
    this.padBits = 0;
    this.latch = 0;
    this.enabled = true;
    this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'arrows';
    this.onDevice = null;
    this.onAny = null;
    this.onPad = null;              // menu navigation from a gamepad
    this.onStick = null;            // the right stick, flicked one of eight ways
    this._padWas = 0;
    this._stick = false;

    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      this.onAny?.();
      const bit = KEYS[e.code];
      if (!bit) return;
      if (this.enabled && SWALLOW.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.set(e.code, bit);
      this.latch |= bit;
      if (e.code === 'KeyA' || e.code === 'KeyD') this._use('wasd');
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') this._use('arrows');
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.release());
  }

  get names() { return NAMES[this.device]; }

  _use(device) {
    if (this.device === device) return;
    this.device = device;
    this.onDevice?.(device);
  }

  attachTouch(root) {
    const held = new Map();           // pointer id -> bit
    const refresh = () => {
      let bits = 0;
      for (const b of held.values()) bits |= b;
      this.latch |= bits & ~this.touchBits;
      this.touchBits = bits;
      for (const el of root.querySelectorAll('[data-bit]')) el.classList.toggle('held', !!(bits & IN[el.dataset.bit]));
    };
    const at = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-bit]');
      return el && root.contains(el) ? IN[el.dataset.bit] : 0;
    };
    root.addEventListener('pointerdown', (e) => {
      const bit = at(e);
      if (!bit) return;
      e.preventDefault();
      this._use('touch');
      this.onAny?.();
      held.set(e.pointerId, bit);
      refresh();
    });
    // Sliding from left to right without lifting has to work, or running does not.
    addEventListener('pointermove', (e) => {
      if (!held.has(e.pointerId)) return;
      const bit = at(e), was = held.get(e.pointerId);
      const steer = IN.LEFT | IN.RIGHT;
      if ((was & steer || was === 0) && (bit & steer || bit === 0) && bit !== was) { held.set(e.pointerId, bit || was); refresh(); }
    });
    const up = (e) => { if (held.delete(e.pointerId)) refresh(); };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    this._clearTouch = () => { held.clear(); refresh(); };
  }

  /** Once per frame. */
  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let bits = 0, menu = 0, far = 0, way = 0;
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const b = (i) => p.buttons[i]?.pressed;
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      const f = Math.hypot(p.axes[2] || 0, p.axes[3] || 0);
      if (f > far) { far = f; way = Math.atan2(p.axes[2] || 0, -(p.axes[3] || 0)); }
      if (ax < -0.35 || b(14)) bits |= IN.LEFT;
      if (ax > 0.35 || b(15)) bits |= IN.RIGHT;
      if (b(0) || b(1)) bits |= IN.JUMP;
      if (b(2) || b(3) || b(5) || b(7)) bits |= IN.SHIFT;
      if (b(0)) menu |= 1;
      if (b(1)) menu |= 2;
      if (b(9) || b(8)) menu |= 4;
      if (b(4)) menu |= 128;
      if (b(11) || b(10)) menu |= 256;
      if (ay < -0.5 || b(12)) menu |= 8;
      if (ay > 0.5 || b(13)) menu |= 16;
      if (bits & IN.LEFT) menu |= 32;
      if (bits & IN.RIGHT) menu |= 64;
    }
    // Once a flick. Back to the middle before the next.
    if (far > 0.75 && !this._stick) { this._stick = true; this._use('pad'); this.onStick?.((Math.round(way / (Math.PI / 4)) + 8) % 8); }
    else if (far < 0.35) this._stick = false;
    if (bits || menu) { this._use('pad'); if (menu & ~this._padWas) this.onAny?.(); }
    this.latch |= bits & ~this.padBits;
    this.padBits = bits;
    const fresh = menu & ~this._padWas;
    this._padWas = menu;
    if (fresh) this.onPad?.(fresh);
  }

  /** The bits for one simulation step. */
  take() {
    if (!this.enabled) { this.latch = 0; return 0; }
    let m = this.touchBits | this.padBits | this.latch;
    for (const b of this.down.values()) m |= b;
    this.latch = 0;
    return m;
  }

  /** Shake whatever is in your hands. @param {number} k 0 to 1 */
  rumble(k, ms) {
    if (!this.rumbles) return;
    try {
      if (this.device === 'touch') navigator.vibrate?.(Math.round(ms * k));
      else if (this.device === 'pad') for (const p of navigator.getGamepads()) p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: k, weakMagnitude: Math.min(1, k * 1.4) })?.catch?.(() => {});
    } catch { /* not every pad can */ }
  }

  release() {
    this.down.clear();
    this.latch = 0;
    this._clearTouch?.();
  }
}
