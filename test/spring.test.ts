import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SpringSegment, SpringValue, Tween, easeOutCubic } from '../src/core/spring.js';
import { blurSigmaEm, springFor } from '../src/core/constants.js';

test('spring starts at rest and settles on the target', () => {
  const { omega, zeta } = springFor(0.42);
  const s = new SpringSegment(0, 100, 0, 0, omega, zeta);
  assert.equal(s.eval(0)[0], 100);
  assert.equal(s.eval(0)[1], 0);
  assert.ok(Math.abs(s.eval(2)[0]) < 0.01);
});

test('spring constants reproduce the measured fits', () => {
  // Δ = 0.42 s → ω 13.09, ζ 0.90 (measured 13.04 / 0.902)
  const a = springFor(0.42);
  assert.ok(Math.abs(a.omega - 13.09) < 0.05 && Math.abs(a.zeta - 0.9) < 1e-9);
  // Δ = 0.87 s → ω ≈ 9.6, ζ ≈ 0.83 (measured 9.69 / 0.827)
  const b = springFor(0.87);
  assert.ok(Math.abs(b.omega - 9.63) < 0.1 && Math.abs(b.zeta - 0.825) < 0.01);
  // overshoot of an underdamped step ≈ 1 % (measured 2.9 px of 287 px)
  const s = new SpringSegment(0, 287, 0, 0, b.omega, b.zeta);
  let min = 0;
  for (let t = 0; t < 2; t += 0.001) min = Math.min(min, s.eval(t)[0]);
  assert.ok(min < -1 && min > -6, `overshoot ${min}`);
});

test('retargeting keeps position and velocity continuous', () => {
  const v = new SpringValue(0);
  v.retarget(0, 0, 100, 10, 0.8);
  const before = v.value(0.2);
  v.retarget(0.2, 0.2, 300, 10, 0.8);
  assert.ok(Math.abs(v.value(0.2) - before) < 1e-9);
});

test('delayed retarget waits for its start time', () => {
  const v = new SpringValue(0);
  v.retarget(0, 0.1, 100, 10, 0.8);
  assert.equal(v.value(0.05), 0);
  assert.ok(v.value(0.3) > 0);
});

test('tween eases and ends exactly', () => {
  const tw = new Tween(0, easeOutCubic);
  tw.start(0, 1, 0.5);
  assert.ok(tw.value(0.25) > 0.5);
  assert.equal(tw.value(0.5), 1);
});

test('blur grows with distance and saturates', () => {
  assert.equal(blurSigmaEm(0), 0);
  assert.ok(blurSigmaEm(1) < blurSigmaEm(2) && blurSigmaEm(2) < blurSigmaEm(3));
  assert.equal(blurSigmaEm(9), blurSigmaEm(20));
  assert.ok(blurSigmaEm(-1) > blurSigmaEm(1)); // sung lines blur more
});
