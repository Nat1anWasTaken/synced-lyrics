import { LAYER_COUNT as LAYERS } from './math.js';

/**
 * GLSL for the flowing background. Three passes, all full-screen triangles:
 *
 *   scene    (small, ~64 px on the long side)  rotating copies of the artwork
 *   blur     (same size, two passes)           separable Gaussian
 *   present  (canvas size)                     bicubic upscale, colour grade, dither
 *
 * Only the present pass runs per canvas pixel, and it costs four bilinear
 * taps, so the frame time barely depends on the canvas size.
 */

export const VERTEX = /* glsl */ `#version 300 es
// One triangle that covers the viewport; no vertex buffer needed.
out vec2 v_uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;


export const SCENE = /* glsl */ `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;

// Up to three artworks while crossfading. Colours stay sRGB-encoded throughout:
// blending them perceptually keeps the artwork's dark areas as deep as on the
// phone, where blurring in linear light lets bright areas swallow them.
uniform sampler2D u_art0;
uniform sampler2D u_art1;
uniform sampler2D u_art2;
uniform vec3 u_weight;      // weight of each artwork's stack; they sum to at most 1
uniform vec2 u_extent;      // scene size in long-side units (view plus blur margin)
uniform float u_warp;       // domain-warp strength
uniform float u_time;       // animation time, seconds
// Per layer: xy = centre, z = rotation (radians), w = 1 / size.
uniform vec4 u_layer[${LAYERS}];

vec2 rot(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
}

// Premultiplied colour of the stack of copies at p, for one artwork.
vec4 stack(sampler2D art, vec2 p, vec2 dpdx, vec2 dpdy) {
  vec4 acc = vec4(0.0);
  for (int i = 0; i < ${LAYERS}; i++) {
    vec4 L = u_layer[i];
    vec2 q = rot(p - L.xy, L.z) * L.w;
    vec2 uv = q + 0.5;
    // Gradients of the layer's uv, for mip selection inside the loop.
    vec2 gx = rot(dpdx, L.z) * L.w;
    vec2 gy = rot(dpdy, L.z) * L.w;
    vec4 c = textureGrad(art, uv, gx, gy);
    // The bottom copy is large enough to cover the view at any angle; the rest
    // are soft-edged discs so no corner of a square ever shows.
    float m = i == 0 ? 1.0 : 1.0 - smoothstep(0.3, 0.5, length(q));
    acc = acc * (1.0 - c.a * m) + c * m;
  }
  return acc;
}

void main() {
  vec2 p = (v_uv - 0.5) * u_extent;
  // Slow, low-frequency warp so the copies flow instead of turning rigidly.
  float t = u_time;
  vec2 w = vec2(
    sin(2.1 * p.y + 0.19 * t) + 0.5 * sin(3.7 * p.x - 0.14 * t),
    sin(1.9 * p.x - 0.16 * t) + 0.5 * sin(3.3 * p.y + 0.18 * t)
  );
  p += u_warp * w;
  vec2 dpdx = dFdx(p), dpdy = dFdy(p);
  // Uniform branches: an unused slot costs nothing.
  vec4 c = vec4(0.0);
  if (u_weight.x > 0.0) c += u_weight.x * stack(u_art0, p, dpdx, dpdy);
  if (u_weight.y > 0.0) c += u_weight.y * stack(u_art1, p, dpdx, dpdy);
  if (u_weight.z > 0.0) c += u_weight.z * stack(u_art2, p, dpdx, dpdy);
  o = c;
}`;

/**
 * Separable Gaussian. Pairs of taps are merged into one bilinear fetch at the
 * weighted position between them, so a kernel of radius r costs about r/2 + 1 fetches.
 */
export const BLUR = /* glsl */ `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D u_src;
uniform vec2 u_dir;          // one texel along the blur axis
uniform int u_taps;          // number of merged tap pairs
uniform vec2 u_kernel[32];   // x: offset in texels, y: weight (pair-merged)
uniform float u_w0;          // centre weight
void main() {
  vec4 c = texture(u_src, v_uv) * u_w0;
  for (int i = 0; i < 32; i++) {
    if (i >= u_taps) break;
    vec2 d = u_dir * u_kernel[i].x;
    c += (texture(u_src, v_uv + d) + texture(u_src, v_uv - d)) * u_kernel[i].y;
  }
  o = c;
}`;

export const PRESENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 o;
uniform sampler2D u_src;
uniform vec2 u_srcSize;      // texels
uniform vec4 u_window;       // xy: offset, zw: scale, mapping the view into the scene texture
uniform float u_brightness;  // multiplies the (sRGB-encoded) colour
uniform float u_saturation;

// Cubic B-spline from four bilinear fetches (Sigg & Hadwiger, GPU Gems 2 ch. 20).
// C2-continuous, so a 64 px scene stretched over a 4K canvas shows no grid or diamonds.
vec4 bicubic(vec2 uv) {
  vec2 st = uv * u_srcSize - 0.5;
  vec2 i = floor(st);
  vec2 f = st - i;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 h0 = (i - 0.5 + w1 / g0) / u_srcSize;
  vec2 h1 = (i + 1.5 + w3 / g1) / u_srcSize;
  return g0.y * (g0.x * texture(u_src, vec2(h0.x, h0.y)) + g1.x * texture(u_src, vec2(h1.x, h0.y)))
       + g1.y * (g0.x * texture(u_src, vec2(h0.x, h1.y)) + g1.x * texture(u_src, vec2(h1.x, h1.y)));
}

// Triangular-PDF noise in [-1, 1]: one 8-bit step of dither hides banding in dark gradients.
float tpdf(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  vec2 r = fract((q.xx + q.yz) * q.zy);
  return r.x + r.y - 1.0;
}

void main() {
  vec4 c = bicubic(u_window.xy + v_uv * u_window.zw);
  float a = clamp(c.a, 0.0, 1.0);
  vec3 rgb = a > 0.0 ? c.rgb / max(c.a, 1e-5) : vec3(0.0);
  float y = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = max(mix(vec3(y), rgb, u_saturation), 0.0) * u_brightness;
  rgb += tpdf(gl_FragCoord.xy) / 255.0;
  o = vec4(clamp(rgb, 0.0, 1.0) * a, a);
}`;
