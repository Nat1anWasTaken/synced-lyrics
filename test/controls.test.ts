import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ICONS, roundedPolygon } from '../src/core/icons.js';
import { formatTime } from '../src/progress.js';
import { Channel } from '../src/core/motion.js';
import { easeInOutSine, SpringSegment } from '../src/core/spring.js';
import * as C from '../src/core/constants.js';

/** Points of a path made of M/L/A commands, end points only. */
function points(d: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of d.matchAll(/([MLA])([^MLAZ]*)/g)) {
    const n = m[2].trim().split(/[ ,]+/).map(Number);
    out.push([n[n.length - 2], n[n.length - 1]]);
  }
  return out;
}

test('rounded corners are tangent to both edges', () => {
  // A 10 × 10 square with radius 2: every corner arc runs between points 2 from the vertex.
  const d = roundedPolygon([[0, 0], [10, 0], [10, 10], [0, 10]], 2);
  const p = points(d);
  assert.deepEqual(p.slice(0, 2), [[0, 2], [2, 0]]);
  assert.match(d, /A2 2 0 0 1/);
});

test('an equilateral corner falls short of its vertex by r', () => {
  // Play's tip is a 60° corner: the arc's furthest point is r / sin 30° − r = r short of the tip.
  const h = 20;
  const w = h * Math.sqrt(3) / 2;
  const r = 3;
  const p = points(roundedPolygon([[0, -h / 2], [w, 0], [0, h / 2]], r));
  // Tangent points on either side of the tip sit r / tan 30° along each edge from it.
  const t = r / Math.tan(Math.PI / 6);
  const tip = p.filter(([x]) => x > w - t - 1e-3);
  for (const [x, y] of tip) assert.ok(Math.abs(Math.hypot(w - x, y) - t) < 0.01);
});

test('built-in glyphs follow the measured outlines', () => {
  for (const name of ['play', 'pause', 'forward', 'backward', 'next', 'previous']) assert.ok(ICONS[name]?.startsWith('M'));
  const xs = (d: string) => points(d).map(([x]) => x);
  const pause = xs(ICONS.pause);
  const half = C.PAUSE_BAR_WIDTH + C.PAUSE_GAP / 2;
  assert.ok(Math.abs(Math.min(...pause) + half) < 1e-3 && Math.abs(Math.max(...pause) - half) < 1e-3);
  const fwd = xs(ICONS.forward);
  const back = xs(ICONS.backward);
  assert.ok(Math.abs(Math.max(...fwd) + Math.min(...back)) < 1e-3, 'backward mirrors forward');
  for (const [x, y] of points(ICONS.play)) assert.ok(Math.abs(x) <= C.BUTTON_SIZE / 2 && Math.abs(y) <= C.BUTTON_SIZE / 2);
});

test('times read like the phone', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(25.9), '0:25');
  assert.equal(formatTime(212), '3:32');
  assert.equal(formatTime(3723), '1:02:03');
});

test('a channel continues from where its curve is, with no jump', () => {
  const style = new Map<string, string>();
  const el = { style: { setProperty: (k: string, v: string) => style.set(k, v) } } as unknown as Element;
  const ch = new Channel(el, 'scale', String, 1e-4, 1);
  assert.equal(style.get('scale'), '1');
  // Spring from 1 to 0.75, then interrupt it halfway with a spring back.
  ch.spring(0, 0.75, C.GLYPH_OMEGA, C.GLYPH_ZETA);
  const mid = ch.value(0.1);
  const v = ch.velocity(0.1);
  assert.ok(mid < 1 && mid > 0.75 && v < 0);
  ch.spring(0.1, 1, C.GLYPH_OMEGA, C.GLYPH_ZETA);
  assert.ok(Math.abs(ch.value(0.1) - mid) < 1e-9);
  assert.ok(Math.abs(ch.velocity(0.1) - v) < 0.05 * Math.abs(v));
  assert.ok(Math.abs(ch.value(5) - 1) < 1e-4);
  // The inline style always holds the end of the current curve.
  assert.equal(style.get('scale'), '1');
});

test('a delayed tween keeps the current curve until it starts', () => {
  const el = { style: { setProperty() {} } } as unknown as Element;
  const ch = new Channel(el, 'scale', String, 1e-4, 1);
  ch.tween(0, 0.9, 0.1425, easeInOutSine);
  // Release at 0.05, but the highlight holds until 0.1.
  ch.tween(0.05, 1, 0.1, easeInOutSine, 0.1);
  const at = (t: number) => ch.value(t);
  assert.ok(Math.abs(at(0.07) - (1 - 0.1 * easeInOutSine(0.07 / 0.1425))) < 1e-9);
  assert.ok(at(0.1) < at(0.15) && Math.abs(at(0.2) - 1) < 1e-9);
});

test('the swap-in spring overshoots like the recording', () => {
  // Fit: from 20 %, ω 12.25, ζ 0.6 peaks 6–9 % over and is within 0.1 % after about a second.
  const s = new SpringSegment(0, C.GLYPH_IN_SCALE, 1, 0, C.GLYPH_OMEGA, C.GLYPH_ZETA);
  let peak = 0;
  for (let t = 0; t < 1; t += 1 / 480) peak = Math.max(peak, s.pos(t));
  assert.ok(peak > 1.06 && peak < 1.1, `peak ${peak}`);
  assert.ok(s.settleTime(1e-3) < 1.2);
});

test('favourite and more glyphs follow the measured outlines', () => {
  const fav = ICONS.favorite as { d: string; stroke: number };
  assert.equal(fav.stroke, C.FAVORITE_STROKE);
  // The five notches sit exactly 4.23 pt from the centre. Each tip's arc starts r / tan(θ/2) ≈ 1.1 pt short of the sharp point.
  const pts = points(fav.d).map(([x, y]) => Math.hypot(x, y));
  const notches = pts.filter((r) => Math.abs(r - C.FAVORITE_INNER) < 1e-3);
  assert.equal(notches.length, 5);
  const far = Math.max(...pts);
  assert.ok(far < C.FAVORITE_OUTER && far > C.FAVORITE_OUTER - 1.2, `tip ${far}`);
  // Dots: three circles, 7.31 apart.
  const more = ICONS.more as string;
  const starts = [...more.matchAll(/M(-?[\d.]+) /g)].map((m) => +m[1] + C.MORE_DOT / 2);
  assert.deepEqual(starts.map((x) => +x.toFixed(2)), [-C.MORE_STEP, 0, C.MORE_STEP]);
});

test('a corner radius of 0 keeps the corner sharp', () => {
  const d = roundedPolygon([[0, 0], [10, 0], [5, 8]], [0, 2, 0]);
  assert.match(d, /^M0 0L/);
  assert.equal((d.match(/A/g) ?? []).length, 1);
});
