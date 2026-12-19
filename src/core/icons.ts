import {
  BUTTON_SIZE,
  FAVORITE_INNER,
  FAVORITE_OUTER,
  FAVORITE_STROKE,
  FAVORITE_TIP_RADIUS,
  MORE_DOT,
  MORE_STEP,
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
 * SVG path of a polygon whose corners are circular arcs of radius `r` (one
 * radius for every corner, or one per corner; 0 keeps a corner sharp).
 * Each arc is tangent to both edges, so a corner falls short of its sharp
 * vertex by r / sin(θ/2) − r along its bisector.
 */
export function roundedPolygon(points: readonly Pt[], r: number | readonly number[]): string {
  const n = points.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[(i + 1) % n];
    area += x0 * y1 - x1 * y0;
  }
  let d = '';
  for (let i = 0; i < n; i++) {
    const [px, py] = points[(i + n - 1) % n];
    const [vx, vy] = points[i];
    const [nx, ny] = points[(i + 1) % n];
    const ri = typeof r === 'number' ? r : r[i];
    const l1 = Math.hypot(px - vx, py - vy);
    const l2 = Math.hypot(nx - vx, ny - vy);
    const u1 = [(px - vx) / l1, (py - vy) / l1];
    const u2 = [(nx - vx) / l2, (ny - vy) / l2];
    const theta = Math.acos(Math.min(1, Math.max(-1, u1[0] * u2[0] + u1[1] * u2[1])));
    const t = Math.min(ri / Math.tan(theta / 2), l1 / 2, l2 / 2);
    const a = [vx + u1[0] * t, vy + u1[1] * t];
    const b = [vx + u2[0] * t, vy + u2[1] * t];
    d += `${i ? 'L' : 'M'}${f(a[0])} ${f(a[1])}`;
    if (t > 0) {
      // A corner turning the same way as the polygon is convex; the arc bends with it.
      const turn = (vx - px) * (ny - vy) - (vy - py) * (nx - vx);
      const sweep = turn * area > 0 ? 1 : 0;
      const rr = t * Math.tan(theta / 2);
      d += `A${f(rr)} ${f(rr)} 0 0 ${sweep} ${f(b[0])} ${f(b[1])}`;
    }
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

/** Five-pointed star, point up, centred on the origin: the centre line of the favourite glyph's outline. */
function star(): string {
  const pts: Pt[] = [];
  const radii: number[] = [];
  for (let i = 0; i < 10; i++) {
    const a = ((-90 + 36 * i) * Math.PI) / 180;
    const r = i % 2 ? FAVORITE_INNER : FAVORITE_OUTER;
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
    radii.push(i % 2 ? 0 : FAVORITE_TIP_RADIUS);
  }
  return roundedPolygon(pts, radii);
}

/** Three dots in a row, centred on the origin. */
function dots(): string {
  const r = MORE_DOT / 2;
  return [-MORE_STEP, 0, MORE_STEP].map((x) => `M${f(x - r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`).join('');
}

/**
 * A glyph: SVG path data, filled; or a path drawn as a stroke of `stroke`
 * pt with round joins (and filled too when `fill` is set). Coordinates are
 * pt with the origin at the button's centre.
 */
export type Icon = string | { d: string; stroke?: number; fill?: boolean };

const starPath = star();

/**
 * Built-in glyphs, drawn from the measured outlines. Paths are in pt with
 * the origin at the button's centre; the button's viewBox is
 * `BUTTON_SIZE` pt square.
 */
export const ICONS: Record<string, Icon> = {
  play,
  pause,
  forward: skip(1),
  backward: skip(-1),
  favorite: { d: starPath, stroke: FAVORITE_STROKE },
  'favorite-filled': { d: starPath, stroke: FAVORITE_STROKE, fill: true },
  more: dots(),
};
/** Aliases. */
ICONS.next = ICONS.forward;
ICONS.previous = ICONS.backward;
ICONS.resume = ICONS.play;

/**
 * Add a glyph (or replace one) for `<am-icon-button icon="…">`: SVG path
 * data in pt with the origin at the button's centre (the drawing area is
 * `BUTTON_SIZE`, 61.6, pt square, so it spans −30.8…30.8), or
 * `{ d, stroke, fill }` for an outline.
 */
export function defineIcon(name: string, icon: Icon): void {
  ICONS[name] = icon;
}

/** Draw `icon` into `path` (fill, or stroke with round joins). */
export function applyIcon(path: SVGPathElement, icon: Icon | undefined): void {
  const def = typeof icon === 'string' || icon == null ? { d: icon ?? '' } : icon;
  path.setAttribute('d', def.d);
  const stroked = 'stroke' in def && def.stroke != null;
  path.style.fill = !stroked || ('fill' in def && def.fill) ? 'currentColor' : 'none';
  path.style.stroke = stroked ? 'currentColor' : 'none';
  if (stroked) {
    path.style.strokeWidth = String(def.stroke);
    path.style.strokeLinejoin = 'round';
  }
}

export const ICON_VIEWBOX = `${-BUTTON_SIZE / 2} ${-BUTTON_SIZE / 2} ${BUTTON_SIZE} ${BUTTON_SIZE}`;
