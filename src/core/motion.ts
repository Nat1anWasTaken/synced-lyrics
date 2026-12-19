import { animateCurve, sampleTrack } from './sample.js';
import { SpringSegment } from './spring.js';

/**
 * One animatable number (a scale, an opacity, a translation) of one element,
 * driven by closed-form curves of time.
 *
 * A change of course samples the new curve once and hands it to the
 * compositor as a single Web Animation, so the frames in between cost the
 * main thread nothing and are drawn at the display's own refresh rate
 * (60, 120, 144 Hz or more). Because the curve is known in closed form, the
 * value and velocity at any moment can be read back without touching the
 * DOM, which lets the next curve start exactly where this one is (no jump,
 * no `getComputedStyle`).
 */
export type Curve = (t: number) => number;

/** Wall clock in seconds, on the same timeline as `document.timeline` and `Animation.startTime`. */
export const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

const canAnimate = typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';

export class Channel {
  private curve: Curve;
  private t1 = -Infinity;
  private anim: Animation | null = null;

  /**
   * @param el    The element to animate.
   * @param prop  A CSS property the compositor can animate without layout or paint: `scale`, `opacity`, `translate`, `transform`.
   * @param fmt   Turns a value into the property's CSS text.
   * @param tol   Largest error allowed between keyframes, in the value's own unit.
   */
  constructor(
    private readonly el: Element,
    private readonly prop: string,
    private readonly fmt: (v: number) => string,
    private readonly tol: number,
    initial: number,
    private readonly digits = 4,
  ) {
    this.curve = () => initial;
    this.write(initial);
  }

  /** Value at time `t` (seconds). */
  value(t: number): number {
    return this.curve(Math.min(t, this.t1));
  }

  /** Velocity at time `t` (units per second), from the curve ahead of `t` (a new curve has none behind it). */
  velocity(t: number): number {
    if (t >= this.t1) return 0;
    const h = 1 / 10000;
    return (this.curve(Math.min(t + h, this.t1)) - this.curve(t)) / h;
  }

  /** Whether the value is still changing at time `t`. */
  moving(t: number): boolean {
    return t < this.t1;
  }

  /** Jump to `v` now. */
  set(v: number): void {
    this.cancel();
    this.curve = () => v;
    this.t1 = -Infinity;
    this.write(v);
  }

  /**
   * Follow `curve` from `t0` until `t1`, then hold `curve(t1)`. `t0` is
   * usually the time of the input event, so the animation is already that
   * far along on its first frame.
   */
  run(curve: Curve, t0: number, t1: number): void {
    this.cancel();
    this.curve = curve;
    this.t1 = t1;
    const end = curve(t1);
    this.write(end);
    if (!canAnimate || t1 <= t0) return;
    // About 200 checks along the curve (every 1/960–1/240 s): with these
    // curves' curvature, straight lines between checks stay within ~1/4 of
    // `tol`, and the reduction keeps only the keyframes needed to stay within
    // `tol`. The compositor interpolates between keyframes, so any refresh
    // rate lands on the curve.
    const step = Math.min(1 / 240, Math.max(1 / 960, (t1 - t0) / 200));
    const tr = sampleTrack(t0, t1, step, (x, o, k) => (o[k] = curve(x)), [this.tol]);
    const a = animateCurve(this.el, this.prop, this.fmt, this.digits, tr, 1, 0, t0, t1, 'backwards');
    a.startTime = t0 * 1000;
    this.anim = a;
    a.onfinish = () => {
      if (this.anim === a) {
        a.cancel();
        this.anim = null;
      }
    };
  }

  /**
   * Move linearly from `from` at `t0` to `to` at `t1` (two keyframes, however
   * long: a song's progress is one animation, not one per frame).
   */
  ramp(t0: number, from: number, t1: number, to: number): void {
    this.cancel();
    const k = (to - from) / Math.max(t1 - t0, 1e-9);
    this.curve = (t) => (t <= t0 ? from : from + (t - t0) * k);
    this.t1 = t1;
    this.write(to);
    if (!canAnimate || t1 <= t0) return;
    const a = this.el.animate([{ [this.prop]: this.fmt(from) }, { [this.prop]: this.fmt(to) }], {
      duration: (t1 - t0) * 1000,
      easing: 'linear',
      fill: 'backwards',
    });
    a.startTime = t0 * 1000;
    this.anim = a;
    a.onfinish = () => {
      if (this.anim === a) {
        a.cancel();
        this.anim = null;
      }
    };
  }

  /**
   * Spring from the current value and velocity at `t0` to `to`.
   * Returns the time it settles.
   */
  spring(t0: number, to: number, omega: number, zeta: number, from = this.value(t0), v0 = this.velocity(t0)): number {
    const seg = new SpringSegment(t0, from, to, v0, omega, zeta);
    const t1 = seg.settleTime(this.tol / 4);
    this.run((t) => (t >= t1 ? to : seg.pos(t)), t0, t1);
    return t1;
  }

  /**
   * Ease to `to` over `duration` seconds, starting at `start` (default `t0`)
   * from wherever the current curve is then; until `start` the current curve
   * carries on.
   */
  tween(t0: number, to: number, duration: number, ease: (u: number) => number = (u) => u, start = t0): number {
    const prev = this.curve;
    const prevEnd = this.t1;
    const before = (x: number) => prev(Math.min(x, prevEnd));
    const from = before(start);
    const t1 = start + Math.max(0, duration);
    this.run((t) => (t < start ? before(t) : t >= t1 ? to : from + (to - from) * ease((t - start) / duration)), t0, Math.max(t0, t1));
    return t1;
  }

  cancel(): void {
    if (this.anim) {
      this.anim.onfinish = null;
      this.anim.cancel();
      this.anim = null;
    }
  }

  private write(v: number): void {
    (this.el as HTMLElement).style.setProperty(this.prop, this.fmt(+v.toFixed(this.digits)));
  }
}

/**
 * An input event's time in seconds on the `performance.now()` clock, so an
 * animation it starts is already as far along on its first frame as the
 * time since the input. Falls back to now for browsers whose timestamps are
 * on another clock.
 */
export function eventTime(e: Event): number {
  const ts = e.timeStamp;
  const t = now();
  return ts > 0 && Math.abs(ts / 1000 - t) < 1 ? Math.min(ts / 1000, t) : t;
}

const motionQueries = new WeakMap<Document, MediaQueryList | null>();

/** Whether the user asked for less motion (one cached media query per document). */
export function prefersReducedMotion(doc: Document | null | undefined): boolean {
  if (!doc) return false;
  let mq = motionQueries.get(doc);
  if (mq === undefined) {
    mq = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
    motionQueries.set(doc, mq);
  }
  return !!mq?.matches;
}

/** On the server (SSR) there is no HTMLElement; a stand-in keeps imports from throwing. */
export const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as unknown as typeof HTMLElement);
