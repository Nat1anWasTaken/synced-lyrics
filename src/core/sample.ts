/**
 * Turning closed-form motion into Web Animation keyframes.
 *
 * A curve is sampled densely, then reduced to the fewest samples whose
 * straight-line interpolation stays within a tolerance of every dense sample
 * (per dimension). The browser interpolates linearly between keyframes, so
 * the compositor reproduces the curve to within `tol` plus the dense step's
 * own interpolation error, with a fraction of the keyframes.
 */

export interface Track {
  /** Kept sample times, ascending. */
  times: number[];
  /** Kept samples, `dims` numbers per time. */
  values: number[];
}

let buf = new Float64Array(4096);

/**
 * Sample `f` on [t0, t1] every `step` seconds (plus t1) and keep only the
 * samples needed to stay within `tol[d]` in each dimension. `f(t, out, o)`
 * writes its `tol.length` values to `out[o…]`.
 *
 * Runs in O(n): for the current anchor it keeps, per dimension, the range of
 * slopes that pass within `tol` of every sample since the anchor; when a new
 * sample falls outside that range, the previous sample becomes the anchor.
 */
export function sampleTrack(
  t0: number,
  t1: number,
  step: number,
  f: (t: number, out: Float64Array, o: number) => void,
  tol: readonly number[],
): Track {
  const D = tol.length;
  const n = Math.max(1, Math.ceil((t1 - t0) / step - 1e-9));
  if (buf.length < (n + 1) * D) buf = new Float64Array((n + 1) * D * 2);
  const v = buf;
  for (let k = 0; k <= n; k++) f(k === n ? t1 : t0 + k * step, v, k * D);
  const tAt = (k: number) => (k === n ? t1 : t0 + k * step);
  const times = [t0];
  const values: number[] = [];
  for (let d = 0; d < D; d++) values.push(v[d]);
  const lo = new Float64Array(D);
  const hi = new Float64Array(D);
  lo.fill(-Infinity);
  hi.fill(Infinity);
  let a = 0;
  for (let j = 1; j <= n; j++) {
    let dt = tAt(j) - tAt(a);
    let ok = true;
    for (let d = 0; d < D; d++) {
      const s = (v[j * D + d] - v[a * D + d]) / dt;
      if (s < lo[d] - 1e-12 || s > hi[d] + 1e-12) {
        ok = false;
        break;
      }
    }
    if (!ok) {
      a = j - 1;
      times.push(tAt(a));
      for (let d = 0; d < D; d++) values.push(v[a * D + d]);
      lo.fill(-Infinity);
      hi.fill(Infinity);
      dt = tAt(j) - tAt(a);
    }
    for (let d = 0; d < D; d++) {
      const base = v[a * D + d];
      const vj = v[j * D + d];
      const l = (vj - tol[d] - base) / dt;
      const h = (vj + tol[d] - base) / dt;
      if (l > lo[d]) lo[d] = l;
      if (h < hi[d]) hi[d] = h;
    }
  }
  if (a !== n) {
    times.push(t1);
    for (let d = 0; d < D; d++) values.push(v[n * D + d]);
  }
  return { times, values };
}

/** Whether the browser takes `linear()` easing functions (CSS Easing 2). */
const LINEAR_EASING =
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timing-function', 'linear(0, 0.5 40%, 1)');

/**
 * Animate one CSS property along dimension `d` of a sampled track over
 * [t0, t1] (seconds; the track may start late or end early, and holds its
 * end values outside its own range). `fmt` turns a number, already rounded
 * to `digits` decimals, into the property's CSS value.
 *
 * Where `linear()` is supported the animation has just two keyframes and the
 * curve rides in the easing function: plain numbers instead of one parsed CSS
 * value per keyframe, which makes creating it several times cheaper.
 * Otherwise the samples become keyframes.
 */
export function animateCurve(
  el: Element,
  prop: string,
  fmt: (v: number) => string,
  digits: number,
  track: Track,
  D: number,
  d: number,
  t0: number,
  t1: number,
  fill: FillMode = 'none',
): Animation {
  const { times, values } = track;
  const n = times.length;
  const span = Math.max(t1 - t0, 1e-6);
  const duration = Math.max(1, span * 1000);
  const at = (k: number) => Math.min(1, Math.max(0, (times[k] - t0) / span));
  const round = (v: number) => +v.toFixed(digits);
  if (LINEAR_EASING) {
    const a = round(values[d]);
    let b = round(values[(n - 1) * D + d]);
    if (a === b) b = a + 1;
    const pts: string[] = [];
    const p = (k: number) => ((values[k * D + d] - a) / (b - a)).toFixed(digits + 2);
    if (at(0) > 0) pts.push(`${p(0)} 0%`);
    for (let k = 0; k < n; k++) pts.push(`${p(k)} ${(at(k) * 100).toFixed(5)}%`);
    if (at(n - 1) < 1) pts.push(`${p(n - 1)} 100%`);
    return el.animate([{ [prop]: fmt(a) }, { [prop]: fmt(b) }], { duration, easing: `linear(${pts.join(',')})`, fill });
  }
  const kf: Keyframe[] = [];
  if (at(0) > 0) kf.push({ [prop]: fmt(round(values[d])), offset: 0 });
  for (let k = 0; k < n; k++) kf.push({ [prop]: fmt(round(values[k * D + d])), offset: at(k) });
  if (at(n - 1) < 1) kf.push({ [prop]: fmt(round(values[(n - 1) * D + d])), offset: 1 });
  return el.animate(kf, { duration, easing: 'linear', fill });
}
