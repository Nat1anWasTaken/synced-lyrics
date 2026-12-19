import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crossfadeWeights, ease, gaussianKernel, LAYER_COUNT, layerTransforms } from '../src/background/math.js';

test('gaussian kernel sums to 1 and matches the discrete Gaussian', () => {
  for (const sigma of [1, 2.5, 5, 8]) {
    const k = gaussianKernel(sigma);
    let sum = k.w0;
    for (let i = 0; i < k.taps; i++) sum += 2 * k.data[i * 2 + 1];
    assert.ok(Math.abs(sum - 1) < 1e-6, `σ ${sigma}: sum ${sum}`);
    // A bilinear fetch at offset x splits its weight between texels floor(x) and
    // floor(x) + 1; the texels it reaches must get exactly the discrete Gaussian.
    const radius = Math.ceil(sigma * 3);
    const eff = new Float64Array(radius + 2);
    eff[0] = k.w0;
    for (let i = 0; i < k.taps; i++) {
      const x = k.data[i * 2];
      const w = k.data[i * 2 + 1];
      const f = x - Math.floor(x);
      eff[Math.floor(x)] += w * (1 - f);
      eff[Math.floor(x) + 1] += w * f;
    }
    const g = (i: number) => Math.exp(-(i * i) / (2 * sigma * sigma));
    for (let i = 1; i <= radius; i++) {
      const want = (g(i) / g(0)) * k.w0;
      assert.ok(Math.abs(eff[i] - want) < 1e-6, `σ ${sigma}: texel ${i} ${eff[i]} vs ${want}`);
    }
  }
  // σ 5 (what the renderer uses): radius 15 in 8 fetches per side.
  assert.equal(gaussianKernel(5).taps, 8);
});

test('crossfade weights: fade in from nothing, swap, and fade out', () => {
  const w = new Float32Array(3);
  // First image fading in from transparent.
  crossfadeWeights([0], [true], 0.5, 1, w);
  assert.ok(Math.abs(w[0] - ease(0.5)) < 1e-6);
  // Second image half way: weights sum to 1 (opaque throughout).
  crossfadeWeights([0, 10], [true, true], 10.3, 1, w);
  assert.ok(Math.abs(w[0] + w[1] - 1) < 1e-6);
  assert.ok(w[1] > 0 && w[1] < 0.5);
  // A third image while the second is still fading: still opaque, newest on top.
  crossfadeWeights([0, 10, 10.5], [true, true, true], 10.75, 1, w);
  assert.ok(Math.abs(w[0] + w[1] + w[2] - 1) < 1e-6);
  // Fading out (no image on top): total opacity falls to 0.
  crossfadeWeights([0, 10], [true, false], 10.5, 1, w);
  assert.ok(Math.abs(w[0] - 0.5) < 1e-6 && w[1] === 0);
  crossfadeWeights([0, 10], [true, false], 11, 1, w);
  assert.equal(w[0] + w[1], 0);
  // No transition: the newest image is shown at once.
  crossfadeWeights([0, 10], [true, true], 10, 0, w);
  assert.deepEqual([...w], [0, 1, 0]);
});

test('bottom copy covers the scene at every angle and time', () => {
  const out = new Float32Array(LAYER_COUNT * 4);
  for (const [ax, ay] of [
    [402 / 874, 1],
    [1, 9 / 16],
    [1, 1],
    [1, 0.1],
  ]) {
    const ex = ax + 0.5;
    const ey = ay + 0.5;
    for (let t = 0; t < 2000; t += 37) {
      layerTransforms(ax, ay, ex, ey, t, out);
      const half = 0.5 / out[3];
      const dx = Math.abs(out[0]) + ex / 2;
      const dy = Math.abs(out[1]) + ey / 2;
      // Farthest scene corner from the copy's centre lies within the square's inscribed circle.
      assert.ok(Math.hypot(dx, dy) <= half, `aspect ${ax}×${ay} t ${t}`);
    }
  }
});

test('motion is continuous and slow', () => {
  const a = new Float32Array(LAYER_COUNT * 4);
  const b = new Float32Array(LAYER_COUNT * 4);
  const dt = 1 / 240;
  for (let t = 0; t < 600; t += 13.7) {
    layerTransforms(0.46, 1, 0.8, 1.3, t, a);
    layerTransforms(0.46, 1, 0.8, 1.3, t + dt, b);
    for (let i = 0; i < LAYER_COUNT; i++) {
      // Under 0.1 % of the view and 0.03° per 240 Hz frame: no visible stepping at any refresh rate.
      assert.ok(Math.hypot(a[i * 4] - b[i * 4], a[i * 4 + 1] - b[i * 4 + 1]) < 1e-3);
      assert.ok(Math.abs(a[i * 4 + 2] - b[i * 4 + 2]) < 5e-4);
    }
  }
});
