/**
 * The WebGL2 renderer.
 *
 * Everything in the game is a block, so there is one mesh (a bevelled cube
 * whose corners stay the same size at any scale), one spike for thorns, and
 * one material. The rest of the look is light: a sun with soft shadows,
 * occlusion read straight out of the level grid, coloured point lights on the
 * notes, haze, a miniature-photograph blur on the distance, and bloom.
 */
import { perspective, ortho, lookAt, mul } from './math.js';
import { STRIDE } from './batch.js';
import * as SH from './shaders.js';

const SHADOW = 2048;

/** Bevelled cube. `k` is how many segments round each edge gets. */
function blockMesh(k) {
  const verts = [], idx = [];
  const side = 2 * (k + 1);
  const arc = (i) => {
    const left = i <= k;
    const t = left ? (k - i) / k : (i - k - 1) / k;
    return [left ? -1 : 1, (left ? -1 : 1) * Math.tan((Math.PI / 4) * t)];
  };
  for (let axis = 0; axis < 3; axis++) {
    for (const sgn of [1, -1]) {
      const start = verts.length / 6;
      const u = (axis + 1) % 3, v = (axis + 2) % 3;
      for (let j = 0; j < side; j++) {
        for (let i = 0; i < side; i++) {
          const [cu, nu] = arc(i), [cv, nv] = arc(j);
          const c = [0, 0, 0], n = [0, 0, 0];
          c[axis] = sgn; c[u] = cu; c[v] = cv;
          n[axis] = sgn; n[u] = nu; n[v] = nv;
          const l = Math.hypot(...n);
          verts.push(...c, n[0] / l, n[1] / l, n[2] / l);
        }
      }
      for (let j = 0; j < side - 1; j++) {
        for (let i = 0; i < side - 1; i++) {
          const a = start + j * side + i, b = a + 1, c = a + side, d = c + 1;
          if (sgn > 0) idx.push(a, b, d, a, d, c);
          else idx.push(a, d, b, a, c, d);
        }
      }
    }
  }
  return { verts: new Float32Array(verts), idx: new Uint16Array(idx) };
}

function spikeMesh() {
  const verts = [], idx = [];
  const tip = [0, 1, 0];
  const base = [[-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1]];
  const out = [[0, 0.45, 0.9], [0.9, 0.45, 0], [0, 0.45, -0.9], [-0.9, 0.45, 0]];
  for (let i = 0; i < 4; i++) {
    const s = verts.length / 6;
    verts.push(...base[i], ...out[i], ...base[(i + 1) % 4], ...out[i], ...tip, ...out[i]);
    idx.push(s, s + 1, s + 2);
  }
  return { verts: new Float32Array(verts), idx: new Uint16Array(idx) };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('webgl2-unavailable');
    this.gl = gl;
    // Phones reclaim graphics memory from background tabs. Progress is saved, so start over.
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    this.float = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');

    this.programs = {};
    this.quality = 1;             // 0 low, 1 high
    this.scale = 1;               // dynamic resolution
    this.w = 0; this.h = 0;
    // How big it is on the page. Asked once a frame: every question makes the browser lay the page out again.
    this.cw = canvas.clientWidth || 1; this.ch = canvas.clientHeight || 1;
    this.vp = new Float32Array(16);
    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.shadowVP = new Float32Array(16);
    this._a = new Float32Array(16);
    this._b = new Float32Array(16);

    this._program('block', SH.BLOCK_VS, SH.BLOCK_FS);
    this._program('depth', SH.BLOCK_VS, SH.SHADOW_FS);
    this._program('sky', SH.FULL_VS, SH.SKY_FS);
    this._program('dof', SH.FULL_VS, SH.DOF_FS);
    this._program('blur', SH.FULL_VS, SH.BLUR_FS);
    this._program('down', SH.FULL_VS, SH.DOWN_FS);
    this._program('up', SH.FULL_VS, SH.UP_FS);
    this._program('final', SH.FULL_VS, SH.FINAL_FS);

    this.meshes = { block: this._mesh(blockMesh(1)), fine: this._mesh(blockMesh(3)), spike: this._mesh(spikeMesh()) };
    this.empty = gl.createVertexArray();
    /** One group per level on show, each at its own offset with its own paint. */
    this.groups = [];
    this._shadowTarget();
    this.noOcc = this._texture(1, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]), gl.LINEAR);
    this.lights = new Float32Array(40);
    this.lightCols = new Float32Array(30);
  }

  // ------------------------------------------------------------- set-up

  _program(name, vs, fs) {
    const gl = this.gl;
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const p = gl.createProgram();
    const a = make(gl.VERTEX_SHADER, vs), b = make(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, a); gl.attachShader(p, b);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`${name}: ${gl.getShaderInfoLog(a) || ''}${gl.getShaderInfoLog(b) || ''}${gl.getProgramInfoLog(p) || ''}`);
    }
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name.replace('[0]', '')] = gl.getUniformLocation(p, info.name);
    }
    this.programs[name] = { p, u };
  }

  _mesh({ verts, idx }) {
    const gl = this.gl;
    const vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    return { vb, ib, count: idx.length };
  }

  _texture(w, h, internal, format, type, data, filter) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  _shadowTarget() {
    const gl = this.gl;
    this.shadowTex = this._texture(SHADOW, SHADOW, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadowFB = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  }

  _target(w, h) {
    const gl = this.gl;
    const tex = this.float
      ? this._texture(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR)
      : this._texture(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.LINEAR);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }

  resize() {
    const gl = this.gl;
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality ? 2 : 1.5);
    this.cw = this.canvas.clientWidth || 1; this.ch = this.canvas.clientHeight || 1;
    const w = Math.max(2, Math.round(this.cw * dpr));
    const h = Math.max(2, Math.round(this.ch * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    // Past about 2.4 megapixels the extra detail is invisible under the blur.
    const cap = Math.min(1, Math.sqrt(2.4e6 / (w * h)));
    const rw = Math.max(2, Math.round(w * this.scale * cap)), rh = Math.max(2, Math.round(h * this.scale * cap));
    if (rw === this.w && rh === this.h && this.samplesFor === this.quality) return;
    this.w = rw; this.h = rh; this.samplesFor = this.quality;

    for (const t of this.targets || []) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    if (this.msaa) { gl.deleteRenderbuffer(this.msaa.color); gl.deleteRenderbuffer(this.msaa.depth); gl.deleteFramebuffer(this.msaa.fb); }

    // At the very least there are no soft edges. The picture is so small then that they would be softened anyway.
    const samples = Math.min(this.quality ? 4 : this.scale > 0.5 ? 2 : 0, gl.getParameter(gl.MAX_SAMPLES));
    const color = gl.createRenderbuffer(), depth = gl.createRenderbuffer(), fb = gl.createFramebuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, color);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, this.float ? gl.RGBA16F : gl.RGBA8, rw, rh);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, rw, rh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    this.msaa = { fb, color, depth };

    const q = (d) => [Math.max(2, Math.ceil(rw / d)), Math.max(2, Math.ceil(rh / d))];
    this.scene = this._target(rw, rh);
    this.softA = this._target(...q(4));
    this.softB = this._target(...q(4));
    this.bloom = [2, 4, 8, 16, 32].map((d) => this._target(...q(d)));
    this.targets = [this.scene, this.softA, this.softB, ...this.bloom];
  }

  get aspect() { return this.cw / this.ch; }

  // ------------------------------------------------------------- layers

  group() {
    const g = {
      layers: {}, x: 0, y: 0,
      paint: new Float32Array(12), carry: [0, 1, 0], pit: [0.6, -5, 0, 0], morph: [0, 0, 0, 0],
      occ: this.noOcc, occRect: [1, 1, 0, 0],
    };
    this.groups.push(g);
    return g;
  }

  /** Give everything a group holds back to the graphics card. */
  release(g) {
    const gl = this.gl;
    this.groups = this.groups.filter((k) => k !== g);
    for (const L of Object.values(g.layers)) { gl.deleteVertexArray(L.vao); gl.deleteBuffer(L.buf); }
    if (g.occ !== this.noOcc) gl.deleteTexture(g.occ);
    g.layers = {};
  }

  /** Upload instances under a name. `mesh` is block, fine or spike. */
  layer(g, name, mesh, batch, { cast = true, dynamic = false, sliced = false, wide = false } = {}) {
    const gl = this.gl;
    let L = g.layers[name];
    if (!L) {
      L = g.layers[name] = { vao: gl.createVertexArray(), buf: gl.createBuffer(), size: 0 };
      const m = this.meshes[mesh];
      gl.bindVertexArray(L.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vb);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      gl.bindBuffer(gl.ARRAY_BUFFER, L.buf);
      for (let i = 0; i < 5; i++) {
        gl.enableVertexAttribArray(2 + i);
        gl.vertexAttribDivisor(2 + i, 1);
        gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      }
      L.count = m.count;
      L.offset = 0;
    }
    L.cast = cast; L.sliced = sliced; L.wide = wide;
    L.n = batch.n;
    if (sliced) {
      L.xs = new Float32Array(batch.n);
      L.reach = 0;
      for (let i = 0; i < batch.n; i++) { L.xs[i] = batch.data[i * STRIDE]; L.reach = Math.max(L.reach, batch.data[i * STRIDE + 4]); }
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, L.buf);
    const bytes = batch.n * STRIDE;
    if (bytes > L.size || !dynamic) {
      gl.bufferData(gl.ARRAY_BUFFER, dynamic ? batch.data : batch.data.subarray(0, bytes), dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
      L.size = dynamic ? batch.data.length : bytes;
    } else if (bytes) gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data.subarray(0, bytes));
  }

  _drawLayer(L, x0, x1) {
    if (!L.n) return;
    const gl = this.gl;
    let from = 0, to = L.n;
    if (L.sliced) {
      from = bound(L.xs, x0 - L.reach);
      to = bound(L.xs, x1 + L.reach);
      if (to <= from) return;
    }
    gl.bindVertexArray(L.vao);
    if (from !== L.offset) {
      gl.bindBuffer(gl.ARRAY_BUFFER, L.buf);
      for (let i = 0; i < 5; i++) gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, STRIDE * 4, from * STRIDE * 4 + i * 16);
      L.offset = from;
    }
    gl.drawElementsInstanced(gl.TRIANGLES, L.count, gl.UNSIGNED_SHORT, 0, to - from);
  }

  /** The level grid, softened, for ambient occlusion. */
  setOcclusion(g, grid, w, h) {
    const gl = this.gl;
    if (g.occ !== this.noOcc) gl.deleteTexture(g.occ);
    g.occ = this._texture(w, h, gl.R8, gl.RED, gl.UNSIGNED_BYTE, grid, gl.LINEAR);
    g.occRect = [1 / w, 1 / h, 1, 0];
  }

  // -------------------------------------------------------------- frame

  /**
   * @param {object} v everything about this frame: camera, theme, paint, lights
   */
  render(v) {
    const gl = this.gl;
    this.resize();
    const { eye, at, fov, theme } = v;
    const aspect = this.w / this.h;
    perspective(this.proj, fov, aspect, 4, 220);
    lookAt(this.view, eye[0], eye[1], eye[2], at[0], at[1], at[2], v.roll || 0, 1, 0);
    mul(this.vp, this.proj, this.view);

    const halfH = v.viewH / 2, halfW = halfH * aspect;
    const x0 = at[0] - halfW - 4, x1 = at[0] + halfW + 4;

    // --- shadows
    const sd = theme.sunDir;
    // Work in light space and snap to texels, or the edges crawl as you run.
    const ext = Math.max(halfW, halfH) + 5;
    const texel = (ext * 2) / SHADOW;
    lookAt(this._a, sd[0] * 50, sd[1] * 50, sd[2] * 50, 0, 0, 0);
    const cx = this._a[0] * at[0] + this._a[4] * at[1];
    const cy = this._a[1] * at[0] + this._a[5] * at[1];
    const sx = Math.round(cx / texel) * texel, sy = Math.round(cy / texel) * texel;
    const cz = this._a[2] * at[0] + this._a[6] * at[1] + this._a[14];
    ortho(this._b, sx - ext, sx + ext, sy - ext, sy + ext, -cz - 45, -cz + 45);
    mul(this.shadowVP, this._b, this._a);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    let P = this.programs.depth;
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(P.u.u_vp, false, this.shadowVP);
    gl.uniform1f(P.u.u_time, v.time);
    gl.uniform1f(P.u.u_gust, v.gust || 0);
    for (const g of this.groups) {
      gl.uniform2f(P.u.u_off, g.x, g.y);
      gl.uniform4fv(P.u.u_morph, g.morph);
      for (const k in g.layers) { const L = g.layers[k]; if (L.cast) this._drawLayer(L, x0 - 8 - g.x, x1 + 8 - g.x); }
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // --- scene
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaa.fb);
    gl.viewport(0, 0, this.w, this.h);
    // The colours too, though all of them are painted over: or a phone fetches the last picture from memory first.
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);

    P = this.programs.block;
    gl.useProgram(P.p);
    const u = P.u;
    gl.uniformMatrix4fv(u.u_vp, false, this.vp);
    gl.uniformMatrix4fv(u.u_shadowVP, false, this.shadowVP);
    gl.uniform1f(u.u_shadowTexel, 1.35 / SHADOW);
    gl.uniform1f(u.u_time, v.time);
    gl.uniform1f(u.u_gust, v.gust || 0);
    gl.uniform3fv(u.u_eye, eye);
    gl.uniform3fv(u.u_sunDir, sd);
    gl.uniform3fv(u.u_sunCol, theme.sunCol);
    gl.uniform3fv(u.u_ambUp, theme.ambUp);
    gl.uniform3fv(u.u_ambDown, theme.ambDown);
    gl.uniform3fv(u.u_primer, theme.primer);
    gl.uniform3fv(u.u_edgeCol, theme.edge);
    gl.uniform2fv(u.u_fog, [v.dist + theme.fog[0], theme.fog[1]]);
    gl.uniform2fv(u.u_focus, [v.dist + 4.5, 0.034]);
    gl.uniform4fv(u.u_hush, v.hush || [0, 0, 0, 0]);
    gl.uniform1i(u.u_lightN, v.lightN);
    gl.uniform4fv(u.u_light, this.lights);
    gl.uniform3fv(u.u_lightCol, this.lightCols);
    this._sky(u, v);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.uniform1i(u.u_shadow, 0);
    gl.activeTexture(gl.TEXTURE1); gl.uniform1i(u.u_occ, 1);
    // What is far away fills more of the frame than its width suggests. It goes last: most of it is behind
    // something, and what is known to be hidden need not be painted.
    const far = halfW * 2.4 + 12;
    for (const wide of [false, true]) for (const g of this.groups) {
      if (wide && !Object.values(g.layers).some((L) => L.wide)) continue;
      gl.uniform2f(u.u_off, g.x, g.y);
      gl.uniform4fv(u.u_morph, g.morph);
      gl.uniform3fv(u.u_paint, g.paint);
      gl.uniform3fv(u.u_carry, g.carry);
      gl.uniform4fv(u.u_pit, g.pit);
      gl.uniform4fv(u.u_occRect, g.occRect);
      gl.bindTexture(gl.TEXTURE_2D, g.occ);
      for (const k in g.layers) {
        const L = g.layers[k], more = L.wide ? far : 6;
        if (L.wide === wide) this._drawLayer(L, x0 - more - g.x, x1 + more - g.x);
      }
    }

    // Sky last, behind everything.
    P = this.programs.sky;
    gl.useProgram(P.p);
    const t = Math.tan(fov / 2);
    const m = this.view;
    gl.uniform3f(P.u.u_right, m[0] * t * aspect, m[4] * t * aspect, m[8] * t * aspect);
    gl.uniform3f(P.u.u_up, m[1] * t, m[5] * t, m[9] * t);
    gl.uniform3f(P.u.u_fwd, -m[2], -m[6], -m[10]);
    gl.uniform3fv(P.u.u_eye, eye);
    gl.uniform1f(P.u.u_stars, theme.stars || 0);
    gl.uniform1f(P.u.u_time, v.time);
    gl.uniform2fv(P.u.u_origin, v.origin);
    this._sky(P.u, v);
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);
    this._full();

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaa.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.fb);
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    // And nobody needs these any more, so it need not write them back either.
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);

    // --- post
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    this._pass('dof', this.scene, this.softA, (q) => gl.uniform2f(q.u_texel, 1 / this.w, 1 / this.h));
    const rounds = this.quality ? 2 : 1;
    for (let i = 0; i < rounds; i++) {
      const k = 1 + i * 0.7;
      this._pass('blur', this.softA, this.softB, (q) => gl.uniform2f(q.u_step, k / this.softA.w, 0));
      this._pass('blur', this.softB, this.softA, (q) => gl.uniform2f(q.u_step, 0, k / this.softA.h));
    }
    let src = this.scene;
    this.bloom.forEach((b, i) => {
      this._pass('down', src, b, (q) => { gl.uniform2f(q.u_texel, 1 / src.w, 1 / src.h); gl.uniform1f(q.u_first, i === 0 ? 1 : 0); });
      src = b;
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.bloom.length - 1; i > 0; i--) {
      const a = this.bloom[i], b = this.bloom[i - 1];
      this._pass('up', a, b, (q) => gl.uniform2f(q.u_texel, 1 / a.w, 1 / a.h), true);
    }
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    P = this.programs.final;
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.scene.tex); gl.uniform1i(P.u.u_scene, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.softA.tex); gl.uniform1i(P.u.u_soft, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.bloom[0].tex); gl.uniform1i(P.u.u_bloom, 2);
    gl.uniform4fv(P.u.u_grade, [theme.bloom, theme.vignette, v.saturation ?? 1.06, theme.exposure]);
    gl.uniform4fv(P.u.u_ripple, v.ripple || [0, 0, 0, 0]);
    gl.uniform1f(P.u.u_aspect, aspect);
    gl.uniform1f(P.u.u_time, v.time);
    gl.uniform1f(P.u.u_dim, v.dim ?? 1);
    this._full();
  }

  _sky(u, v) {
    const gl = this.gl, t = v.theme;
    gl.uniform3fv(u.u_sky, t.sky);
    gl.uniform3fv(u.u_primerSky, t.primerSky);
    gl.uniform3fv(u.u_skyPaint, v.skyPaint);
    gl.uniform4fv(u.u_skyBack, v.skyBack);
    gl.uniform3fv(u.u_glowDir, t.glowDir);
    gl.uniform3fv(u.u_glowCol, t.glowCol);
  }

  _pass(name, src, dst, set, adds = false) {
    const gl = this.gl, P = this.programs[name];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    if (!adds) gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(P.u.u_tex, 0);
    set(P.u);
    this._full();
  }

  _full() {
    this.gl.bindVertexArray(this.empty);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  /** World position to CSS pixels, for the labels that live in the DOM. */
  project(x, y, z = 0.5) {
    const m = this.vp;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [
      ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.cw,
      (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * this.ch,
    ];
  }
}

/** First index whose value is not below x. */
function bound(xs, x) {
  let lo = 0, hi = xs.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x) lo = m + 1; else hi = m; }
  return lo;
}
