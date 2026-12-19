/**
 * The background's motion, crossfade and blur kernel as plain functions (no
 * DOM, no WebGL), so they can be unit-tested. Every function writes into a
 * caller-owned array: the render loop allocates nothing per frame.
 */

/** Number of artwork copies layered in the scene. Must match `LAYERS` in the shader. */
export const LAYER_COUNT = 4;

/**
 * The copies of the artwork that make up the scene. Sizes are in units of
 * the view's mean side, centres in units of its half extents, rates in
 * radians per second of animation time. Neighbouring layers turn in opposite
 * directions at unrelated rates, so the pattern never visibly repeats.
 *
 * The rates were fitted to the recording: at speed 1, the edges of the
 * background change brightness by about 0.7 levels (of 255) per second,
 * against 0.8 on the phone.
 */
export const LAYOUT: readonly (readonly [cx: number, cy: number, orbit: number, orbitRate: number, phase: number, size: number, spin: number, angle: number])[] = [
  // The bottom copy: sized at run time to cover the whole view at any angle.
  [0.12, -0.18, 0.06, 0.026, 0.0, 0, 0.018, 0.0],
  [-0.5, 0.45, 0.25, 0.04, 1.3, 2.0, -0.036, 2.1],
  [0.55, -0.4, 0.25, 0.033, 4.0, 1.6, 0.051, 4.4],
  [0.1, -0.05, 0.3, 0.047, 2.6, 1.2, -0.066, 0.9],
];

/**
 * Centre (x, y), rotation and 1 / size of every copy at animation time `t`,
 * as the shader's `u_layer[]`, in units of the view's longer side.
 *
 * @param ax, ay   view extent, e.g. 0.46 × 1 for a phone in portrait
 * @param ex, ey   extent of the scene that is drawn (view plus blur margin)
 */
export function layerTransforms(ax: number, ay: number, ex: number, ey: number, t: number, out: Float32Array): Float32Array {
  const unit = (ax + ay) / 2;
  for (let i = 0; i < LAYER_COUNT; i++) {
    const [cx, cy, r, rate, phase, size, spin, angle] = LAYOUT[i];
    const ox = r * Math.cos(rate * t + phase);
    const oy = r * Math.sin(rate * 0.83 * t + phase * 1.7);
    const x = (cx + ox) * ax * 0.5;
    const y = (cy + oy) * ay * 0.5;
    // A square of side s, turned by any angle, covers a disc of radius s / 2.
    const s = i === 0 ? 2 * (Math.hypot(ex / 2, ey / 2) + Math.hypot(x, y) + r * Math.max(ax, ay) * 0.5) * 1.01 : size * unit;
    out[i * 4] = x;
    out[i * 4 + 1] = y;
    out[i * 4 + 2] = angle + spin * t;
    out[i * 4 + 3] = 1 / s;
  }
  return out;
}

/** Smoothstep ease for crossfades. */
export function ease(p: number): number {
  const x = p <= 0 ? 0 : p >= 1 ? 1 : p;
  return x * x * (3 - 2 * x);
}

/**
 * Weights of stacked crossfades, newest on top. Slot i began fading in at
 * `starts[i]`; a slot without an image (`hasArt[i]` false) fades everything
 * under it out. Weights sum to at most 1; the rest is transparent.
 */
export function crossfadeWeights(starts: readonly number[], hasArt: readonly boolean[], now: number, transition: number, out: Float32Array): Float32Array {
  out.fill(0);
  let above = 1;
  for (let i = starts.length - 1; i >= 0 && above > 0; i--) {
    const e = transition > 0 ? ease((now - starts[i]) / transition) : 1;
    if (hasArt[i]) out[i] = above * e;
    above *= 1 - e;
  }
  return out;
}

export interface Kernel {
  /** Weight of the centre tap. */
  w0: number;
  /** Number of merged tap pairs. */
  taps: number;
  /** For each pair: offset in texels, weight. */
  data: Float32Array;
}

/**
 * One side of a normalized Gaussian of radius 3σ, with neighbouring taps
 * merged into a single bilinear fetch at their weighted centre: a 15-texel
 * radius costs 8 fetches per side instead of 15.
 */
export function gaussianKernel(sigma: number): Kernel {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const w: number[] = [];
  let sum = 0;
  for (let i = 0; i <= radius; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    w.push(v);
    sum += i === 0 ? v : 2 * v;
  }
  const data = new Float32Array(Math.ceil(radius / 2) * 2);
  let n = 0;
  for (let i = 1; i <= radius; i += 2) {
    const a = w[i] / sum;
    const b = i + 1 <= radius ? w[i + 1] / sum : 0;
    data[n * 2] = (i * a + (i + 1) * b) / (a + b);
    data[n * 2 + 1] = a + b;
    n++;
  }
  return { w0: w[0] / sum, taps: n, data };
}
