import {
  BUTTON_SIZE,
  PAUSE_BAR_HEIGHT,
  PAUSE_BAR_WIDTH,
  PAUSE_GAP,
  PAUSE_RADIUS,
  PLAY_DY,
  PLAY_HEIGHT,
  PLAY_LEFT,
  PLAY_RADIUS,
  PLAY_TIP,
  SKIP_RADIUS,
  SKIP_STEP,
  SKIP_TRIANGLE_HEIGHT,
  SKIP_TRIANGLE_WIDTH,
} from './constants.js';

type Pt = readonly [number, number];

const f = (v: number) => +v.toFixed(3);

/**
 * SVG path of a polygon whose corners are circular arcs of radius `r`
 * (each arc tangent to both edges, so the corner falls short of the sharp
 * vertex by r / sin(θ/2) − r along its bisector).
 */
export function roundedPolygon(points: readonly Pt[], r: number): string {
  const n = points.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[(i + 1) % n];
    area += x0 * y1 - x1 * y0;
  }
  const sweep = area > 0 ? 1 : 0;
  let d = '';
  for (let i = 0; i < n; i++) {
    const [px, py] = points[(i + n - 1) % n];
    const [vx, vy] = points[i];
    const [nx, ny] = points[(i + 1) % n];
    const l1 = Math.hypot(px - vx, py - vy);
    const l2 = Math.hypot(nx - vx, ny - vy);
    const u1 = [(px - vx) / l1, (py - vy) / l1];
    const u2 = [(nx - vx) / l2, (ny - vy) / l2];
    const theta = Math.acos(Math.min(1, Math.max(-1, u1[0] * u2[0] + u1[1] * u2[1])));
    const t = Math.min(r / Math.tan(theta / 2), l1 / 2, l2 / 2);
    const rr = t * Math.tan(theta / 2);
    const a = [vx + u1[0] * t, vy + u1[1] * t];
    const b = [vx + u2[0] * t, vy + u2[1] * t];
    d += `${i ? 'L' : 'M'}${f(a[0])} ${f(a[1])}A${f(rr)} ${f(rr)} 0 0 ${sweep} ${f(b[0])} ${f(b[1])}`;
  }
  return d + 'Z';
}

const rect = (x: number, y: number, w: number, h: number): Pt[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

const pauseHalf = PAUSE_BAR_WIDTH + PAUSE_GAP / 2;
const pause =
  roundedPolygon(rect(-pauseHalf, -PAUSE_BAR_HEIGHT / 2, PAUSE_BAR_WIDTH, PAUSE_BAR_HEIGHT), PAUSE_RADIUS) +
  roundedPolygon(rect(PAUSE_GAP / 2, -PAUSE_BAR_HEIGHT / 2, PAUSE_BAR_WIDTH, PAUSE_BAR_HEIGHT), PAUSE_RADIUS);

const play = roundedPolygon(
  [
    [PLAY_LEFT, PLAY_DY - PLAY_HEIGHT / 2],
    [PLAY_TIP, PLAY_DY],
    [PLAY_LEFT, PLAY_DY + PLAY_HEIGHT / 2],
  ],
  PLAY_RADIUS,
);

/** Two triangles pointing right, centred on the origin. */
function skip(dir: 1 | -1): string {
  const total = SKIP_STEP + SKIP_TRIANGLE_WIDTH;
  const h = SKIP_TRIANGLE_HEIGHT / 2;
  let d = '';
  for (const x0 of [-total / 2, -total / 2 + SKIP_STEP]) {
    const x1 = x0 + SKIP_TRIANGLE_WIDTH;
    const tri: Pt[] = [
      [x0 * dir, -h],
      [x1 * dir, 0],
      [x0 * dir, h],
    ];
    d += roundedPolygon(dir === 1 ? tri : [tri[0], tri[2], tri[1]], SKIP_RADIUS);
  }
  return d;
}

/**
 * Built-in glyphs, drawn from the measured outlines. Paths are in pt with
 * the origin at the button's centre; the button's viewBox is
 * `BUTTON_SIZE` pt square.
 */
export const ICONS: Record<string, string> = {
  play,
  pause,
  forward: skip(1),
  backward: skip(-1),
};
/** Aliases. */
ICONS.next = ICONS.forward;
ICONS.previous = ICONS.backward;
ICONS.resume = ICONS.play;

/**
 * Add a glyph (or replace one) for `<am-icon-button icon="…">`. `path` is
 * SVG path data in pt with the origin at the button's centre; the button is
 * `BUTTON_SIZE` (61.6) pt square, so it spans −30.8…30.8.
 */
export function defineIcon(name: string, path: string): void {
  ICONS[name] = path;
}

export const ICON_VIEWBOX = `${-BUTTON_SIZE / 2} ${-BUTTON_SIZE / 2} ${BUTTON_SIZE} ${BUTTON_SIZE}`;
