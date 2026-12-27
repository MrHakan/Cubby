/** All GLSL. One material for the whole world; post does the rest. */

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

const SKY = `
uniform vec3 u_sky[3];       // top, middle, horizon
uniform vec3 u_primerSky;
uniform vec3 u_skyPaint;     // x, y, radius of the sky's paint
uniform vec4 u_skyBack;      // the last level's sky, still fading: x, y, radius, how much
uniform vec3 u_glowDir;      // where the sun or moon hangs
uniform vec3 u_glowCol;
vec3 skyAt(vec3 dir, float paint) {
  float h = dir.y * 2.6;
  vec3 c = h > 0.32 ? mix(u_sky[1], u_sky[0], smoothstep(0.32, 1.05, h)) : mix(u_sky[2], u_sky[1], smoothstep(-0.28, 0.32, h));
  float g = max(dot(normalize(dir), u_glowDir), 0.0);
  c += u_glowCol * (pow(g, 900.0) * 3.0 + pow(g, 60.0) * 0.35 + pow(g, 9.0) * 0.16);
  vec3 grey = u_primerSky * (0.86 + 0.22 * smoothstep(-0.5, 1.0, h));
  return mix(grey, c, paint);
}
`;

export const BLOCK_VS = HEAD + `
layout(location=0) in vec3 a_corner;
layout(location=1) in vec3 a_normal;
layout(location=2) in vec4 i_pos;
layout(location=3) in vec4 i_half;
layout(location=4) in vec4 i_col;
layout(location=5) in vec4 i_quat;
layout(location=6) in vec4 i_misc;
uniform mat4 u_vp;
uniform float u_time;
uniform float u_gust;
uniform vec2 u_off;          // where this level sits next to the current one
uniform vec4 u_morph;        // a change of layout: from where, how far it has got, and 1 for what arrives, -1 for what leaves (2 and -2 for calmer)
out vec3 v_pos;
out vec3 v_lp;               // position within its own level
out vec3 v_n;
out vec3 v_local;
flat out vec3 v_col;
flat out vec4 v_misc;
flat out vec2 v_ge;
flat out float v_flare;      // in the air, and in colour for as long as it lasts
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  float r = i_pos.w;
  vec3 p = a_corner * (i_half.xyz - r) + a_normal * r;
  vec3 n = r > 0.0 ? a_normal : normalize(a_normal / max(i_half.xyz, vec3(1e-3)));
  p = turn(i_quat, p);
  v_n = turn(i_quat, n);
  v_local = a_corner;
  float flare = 0.0;
  vec3 away = vec3(0.0);
  if (u_morph.w != 0.0) {
    // Every block has its moment, a little before or after its neighbours'.
    float own = fract(sin(dot(floor(i_pos.xyz * 4.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float t = clamp((u_morph.z - length(i_pos.xy - u_morph.xy) - own * 4.0) / 11.0, 0.0, 1.0);
    float lively = abs(u_morph.w) > 1.5 ? 0.0 : 1.0, side = own > 0.5 ? 1.0 : -1.0, s, a;
    if (u_morph.w > 0.0) {
      // In it comes, turning, a shade too big, and then just right.
      float k = clamp(t * 1.9 - 0.9, 0.0, 1.0), q = 1.0 - k;
      s = k <= 0.0 ? 0.0 : 1.0 + 2.70158 * q * q * -q + 1.70158 * q * q;
      a = q * q * 3.1416 * side * lively;
      away = vec3(side * q * q * 1.5, q * q * (5.0 + own * 6.0), q * q * 2.0) * lively;
    } else {
      // Out it goes: a hop, and away.
      float k = clamp(t * 1.9, 0.0, 1.0);
      s = 1.0 - k * k * k;
      a = k * k * 2.6 * -side * lively;
      away = vec3(-side * k * k, sin(k * 2.4) * 1.6 - k * k * k * 3.0, k * 1.5) * lively;
    }
    flare = smoothstep(0.0, 0.45, t) * (1.0 - smoothstep(0.55, 1.0, t));
    float c = cos(a), z = sin(a);
    p = vec3(c * p.x - z * p.y, z * p.x + c * p.y, p.z) * max(s, 0.0);
    v_n = vec3(c * v_n.x - z * v_n.y, z * v_n.x + c * v_n.y, v_n.z);
  }
  vec3 w = p + i_pos.xyz + away;
  if (i_misc.z > 0.0) {
    float s = sin(u_time * 1.7 + i_pos.x * 0.6 + i_pos.z) * 0.6 + sin(u_time * 3.1 + i_pos.x * 1.7) * 0.4;
    w.x += (s * 0.08 + u_gust) * i_misc.z * (0.5 + 0.5 * a_corner.y);
  }
  v_lp = w;
  w.xy += u_off;
  v_pos = w;
  v_col = i_col.rgb;
  v_ge = vec2(i_col.a, i_half.w + flare * 0.22);
  v_flare = flare;
  v_misc = i_misc;
  gl_Position = u_vp * vec4(w, 1.0);
}`;

export const SHADOW_FS = HEAD + `void main() {}`;

export const BLOCK_FS = HEAD + SKY + `
precision highp sampler2DShadow;
in vec3 v_pos;
in vec3 v_lp;
in vec3 v_n;
in vec3 v_local;
flat in vec3 v_col;
flat in vec4 v_misc;
flat in vec2 v_ge;
flat in float v_flare;
uniform vec3 u_eye;
uniform vec3 u_sunDir;
uniform vec3 u_sunCol;
uniform vec3 u_ambUp;
uniform vec3 u_ambDown;
uniform vec3 u_primer;
uniform vec3 u_paint[4];     // per group: x, y, radius
uniform vec3 u_edgeCol;
uniform mat4 u_shadowVP;
uniform sampler2DShadow u_shadow;
uniform sampler2D u_occ;
uniform vec4 u_occRect;      // 1/w, 1/h, on/off
uniform vec2 u_fog;          // start, density
uniform vec4 u_pit;          // mist in the depths: top, bottom, then how far down it sits along the road in, and the road's length
uniform vec3 u_carry;        // paint that follows Cubby in: fades from x to y, by z
uniform vec2 u_focus;        // where blur starts, how fast it grows
uniform int u_lightN;
uniform vec4 u_light[10];    // xyz, radius
uniform vec3 u_lightCol[10];
uniform vec4 u_hush;         // x of the front, on, time
uniform float u_shadowTexel;
out vec4 o;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float shadowAt(vec3 p, float ndl) {
  vec4 q = u_shadowVP * vec4(p + v_n * 0.05, 1.0);
  vec3 s = q.xyz * 0.5 + 0.5;
  if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
  s.z -= 0.0012 + 0.0025 * (1.0 - ndl);
  float t = u_shadowTexel, a = 0.0;
  a += texture(u_shadow, vec3(s.xy + vec2(-0.9, -0.4) * t, s.z));
  a += texture(u_shadow, vec3(s.xy + vec2( 0.4, -0.9) * t, s.z));
  a += texture(u_shadow, vec3(s.xy + vec2( 0.9,  0.4) * t, s.z));
  a += texture(u_shadow, vec3(s.xy + vec2(-0.4,  0.9) * t, s.z));
  a += texture(u_shadow, s);
  return a * 0.2;
}

void main() {
  vec3 n = normalize(v_n);
  vec3 toEye = u_eye - v_pos;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  int group = int(v_ge.x + 0.5);

  // --- paint. Each group has a wave that started at the note that freed it.
  float paint = 1.0, edge = 0.0;
  if (group > 0) {
    vec3 w = u_paint[group - 1];
    // The front of the wave is ragged, and only there does it take working out. Well behind it all is painted.
    float near = length(v_lp.xy - w.xy) + v_misc.w;
    if (near + 3.7 > w.z - 2.6) {
      float wob = noise(v_lp.xy * 0.55 + v_lp.z * 0.3) * 3.0 + noise(v_lp.xy * 2.3) * 0.7;
      float d = near + wob;
      paint = smoothstep(w.z, w.z - 0.7, d);
      edge = smoothstep(w.z + 0.25, w.z - 0.3, d) * smoothstep(w.z - 2.6, w.z - 0.5, d);
      float carried = u_carry.z * (1.0 - smoothstep(u_carry.x, u_carry.y, v_lp.x + wob * 1.6 + v_misc.w * 0.8));
      edge *= 1.0 - carried;
      paint = max(max(paint, carried), v_flare);
    }
  }
  vec3 base = v_col;
  float lum = dot(v_col, vec3(0.3, 0.59, 0.11));
  // Unpainted plastic still shows its grain: a trace of light and dark.
  base = mix(u_primer * (0.7 + 0.62 * sqrt(lum)), base, paint);

  // --- light
  float ndl = max(dot(n, u_sunDir), 0.0);
  float sh = ndl > 0.0 ? shadowAt(v_pos, ndl) : 0.0;
  float ao = 1.0;
  if (u_occRect.z > 0.5 && v_pos.z < 1.2 && v_pos.z > -4.0) {
    vec2 at = v_lp.xy + n.xy * 0.62;
    float o1 = texture(u_occ, at * u_occRect.xy).r;
    float inside = clamp(1.0 - max(n.z, 0.0), 0.0, 1.0);
    ao = 1.0 - o1 * mix(0.12, 0.62, inside);
    if (v_pos.z < -1.0) ao *= 1.0 - 0.45 * texture(u_occ, v_lp.xy * u_occRect.xy).r;
  }
  // Blocks darken a little toward their underside; it grounds them.
  ao *= 0.9 + 0.1 * smoothstep(-1.0, 0.6, v_local.y);

  float ink = v_misc.y;
  vec3 amb = mix(u_ambDown, u_ambUp, n.y * 0.5 + 0.5) * ao;
  vec3 lit = u_sunCol * ndl * sh + amb;
  for (int i = 0; i < u_lightN; i++) {
    vec3 d = u_light[i].xyz - v_pos;
    float r2 = dot(d, d), R = u_light[i].w;
    if (r2 >= R * R) continue;
    float f = 1.0 - r2 / (R * R);
    lit += u_lightCol[i] * f * f * (0.35 + 0.65 * max(dot(n, d) / sqrt(r2 + 0.01), 0.0));
  }
  vec3 col = base * lit;

  // --- sheen
  vec3 hv = normalize(u_sunDir + v);
  float gl = v_misc.x;
  float spec = pow(max(dot(n, hv), 0.0), mix(18.0, 90.0, gl)) * mix(0.05, 0.75, gl) * sh;
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += u_sunCol * spec + (u_ambUp * 0.5) * fres * mix(0.18, 0.8, gl) * ao;
  // The Hush is black, so its edges carry their own cold light.
  col = mix(col, vec3(0.010, 0.007, 0.018) + vec3(0.42, 0.18, 0.95) * (pow(1.0 - max(dot(n, v), 0.0), 1.7) * 0.7 + 0.04 * max(n.y, 0.0)), ink);

  col += base * v_ge.y * mix(0.15, 1.0, paint);
  if (edge > 0.0) col += u_edgeCol * edge * (0.55 + 0.7 * noise(v_lp.xy * 5.0));

  // --- the front of the Hush eats colour before it arrives
  if (u_hush.y > 0.5) {
    float d = v_pos.x - u_hush.x + noise(v_pos.xy * 0.8 + u_hush.z) * 2.0;
    float g = 1.0 - smoothstep(0.0, 9.0, d);
    float l = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(col, vec3(l) * vec3(0.55, 0.5, 0.75), g * 0.9 * (1.0 - ink));
    col *= mix(1.0, 0.12, (1.0 - smoothstep(-0.5, 2.2, d)) * (1.0 - ink));
    // The nearest blocks of it are lit from inside, like embers going the wrong way.
    col += vec3(0.30, 0.10, 0.75) * ink * smoothstep(-5.0, 0.5, d) * pow(1.0 - abs(v_n.z), 1.5) * 0.7;
  }

  // --- air
  float f = 1.0 - exp(-max(dist - u_fog.x, 0.0) * u_fog.y);
  float deep = v_lp.y + (u_pit.w > 0.0 ? u_pit.z * (1.0 - smoothstep(0.0, u_pit.w, v_lp.x)) : 0.0);
  float pit = smoothstep(u_pit.x, u_pit.y, deep) * step(-20.0, v_pos.z), thick = clamp(max(f, pit * 0.92), 0.0, 1.0);
  // Up close there is none, and no need to know what colour it would have been.
  if (thick > 0.0) {
  vec3 dir = -v;
  float skyP = max(u_skyBack.w * smoothstep(u_skyBack.z, u_skyBack.z - 6.0, length(v_pos.xy - u_skyBack.xy)),
    smoothstep(u_skyPaint.z, u_skyPaint.z - 6.0, length(v_pos.xy - u_skyPaint.xy)));
  vec3 haze = skyAt(vec3(dir.x, max(dir.y, -0.02) * 0.35, dir.z), skyP);
  col = mix(col, haze, thick);
  }

  o = vec4(col, clamp((dist - u_focus.x) * u_focus.y, 0.0, 1.0));
}`;

export const FULL_VS = HEAD + `
out vec2 v_uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.9999, 1.0);
}`;

export const SKY_FS = HEAD + SKY + `
in vec2 v_uv;
uniform vec3 u_right, u_up, u_fwd;
uniform vec3 u_eye;
uniform float u_stars, u_time;
uniform vec2 u_origin;       // how far Cubby has come, so the stars stay put
out vec4 o;
float h21(vec2 p) { p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
void main() {
  vec2 q = v_uv * 2.0 - 1.0;
  vec3 dir = normalize(u_fwd + u_right * q.x + u_up * q.y);
  // The sky takes its paint as a wipe spreading from the note.
  vec2 at = u_eye.xy + dir.xy / max(-dir.z, 0.05) * 40.0;
  float p = smoothstep(u_skyPaint.z * 2.2, u_skyPaint.z * 2.2 - 12.0, length(at - u_skyPaint.xy));
  p = max(p, u_skyBack.w * smoothstep(u_skyBack.z * 2.2, u_skyBack.z * 2.2 - 12.0, length(at - u_skyBack.xy)));
  vec3 c = skyAt(dir, p);
  if (u_stars > 0.0) {
    vec2 g = dir.xy * 95.0 + (u_eye.xy + u_origin) * 0.02;
    vec2 id = floor(g);
    float r = h21(id);
    vec2 c0 = fract(g) - 0.5 - (vec2(h21(id + 7.1), h21(id + 3.7)) - 0.5) * 0.7;
    float tw = 0.6 + 0.4 * sin(u_time * (1.0 + r * 2.0) + r * 40.0);
    // Square stars. Of course they are.
    float s = smoothstep(0.09, 0.05, max(abs(c0.x), abs(c0.y)) / (0.4 + r));
    c += vec3(0.9, 0.93, 1.0) * s * step(0.82, r) * tw * u_stars * p * smoothstep(-0.05, 0.2, dir.y);
  }
  o = vec4(c, 1.0);
}`;

/** Background only, premultiplied by its blur, so nothing sharp bleeds in. */
export const DOF_FS = HEAD + `
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_texel;
out vec4 o;
void main() {
  vec4 s = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 c = texture(u_tex, v_uv + u_texel * (vec2(i & 1, i >> 1) * 2.0 - 1.0));
    s += vec4(min(c.rgb, 8.0) * c.a, c.a);
  }
  o = s * 0.25;
}`;

export const BLUR_FS = HEAD + `
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_step;
out vec4 o;
void main() {
  vec4 s = texture(u_tex, v_uv) * 0.227;
  s += (texture(u_tex, v_uv + u_step * 1.385) + texture(u_tex, v_uv - u_step * 1.385)) * 0.3162;
  s += (texture(u_tex, v_uv + u_step * 3.231) + texture(u_tex, v_uv - u_step * 3.231)) * 0.0702;
  o = s;
}`;

export const DOWN_FS = HEAD + `
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_texel;
uniform float u_first;
out vec4 o;
vec3 tap(vec2 d) {
  vec3 c = texture(u_tex, v_uv + d * u_texel).rgb;
  if (u_first > 0.5) { float b = max(c.r, max(c.g, c.b)); c = min(c, 12.0) * smoothstep(0.85, 1.7, b); }
  return c;
}
void main() {
  vec3 s = tap(vec2(0)) * 0.25;
  s += (tap(vec2(-1, -1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1, 1))) * 0.1875;
  o = vec4(s, 1.0);
}`;

export const UP_FS = HEAD + `
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_texel;
out vec4 o;
void main() {
  vec3 s = texture(u_tex, v_uv).rgb * 4.0;
  s += (texture(u_tex, v_uv + u_texel * vec2(-1, 0)).rgb + texture(u_tex, v_uv + u_texel * vec2(1, 0)).rgb
      + texture(u_tex, v_uv + u_texel * vec2(0, -1)).rgb + texture(u_tex, v_uv + u_texel * vec2(0, 1)).rgb) * 2.0;
  s += texture(u_tex, v_uv + u_texel * vec2(-1, -1)).rgb + texture(u_tex, v_uv + u_texel * vec2(1, -1)).rgb
     + texture(u_tex, v_uv + u_texel * vec2(-1, 1)).rgb + texture(u_tex, v_uv + u_texel * vec2(1, 1)).rgb;
  o = vec4(s / 16.0, 1.0);
}`;

export const FINAL_FS = HEAD + `
in vec2 v_uv;
uniform sampler2D u_scene;
uniform sampler2D u_soft;
uniform sampler2D u_bloom;
uniform vec4 u_grade;      // bloom, vignette, saturation, exposure
uniform vec4 u_ripple;     // x, y (uv), radius, strength
uniform float u_aspect;
uniform float u_time;
uniform float u_dim;
out vec4 o;
void main() {
  vec2 uv = v_uv;
  // A paint wave bends the light a little as it passes.
  if (u_ripple.w > 0.0) {
    vec2 d = (uv - u_ripple.xy) * vec2(u_aspect, 1.0);
    float r = length(d);
    float k = exp(-pow((r - u_ripple.z) * 9.0, 2.0)) * u_ripple.w;
    uv -= normalize(d + 1e-5) / vec2(u_aspect, 1.0) * k * 0.018;
  }
  vec4 s = texture(u_scene, uv);
  vec4 b = texture(u_soft, uv);
  vec3 col = s.rgb;
  if (b.a > 0.004) col = mix(col, b.rgb / b.a, smoothstep(0.0, 0.55, s.a));
  col += texture(u_bloom, uv).rgb * u_grade.x;
  col *= u_grade.w;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(mix(vec3(l), col, u_grade.z), 0.0);
  // Straight up to 0.7, then a soft shoulder: toy paint should stay toy paint.
  vec3 over = max(col - 0.7, 0.0);
  col = min(col, 0.7) + 0.3 * (1.0 - exp(-over / 0.3));
  vec2 q = v_uv - 0.5;
  col *= 1.0 - u_grade.y * smoothstep(0.25, 0.95, dot(q, q) * 2.2);
  col *= u_dim;
  col = mix(12.92 * col, 1.055 * pow(max(col, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
  float g = fract(sin(dot(gl_FragCoord.xy + fract(u_time) * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
  o = vec4(col + (g - 0.5) / 160.0, 1.0);
}`;
