/**
 * Closed-form damped spring. Evaluating it at any time costs a few
 * arithmetic ops, so lines off-screen never need to be integrated, and
 * results don't depend on the frame rate.
 */
export class SpringSegment {
  constructor(
    readonly t0: number,
    readonly from: number,
    readonly to: number,
    readonly v0: number,
    readonly omega: number,
    readonly zeta: number,
  ) {}

  /** Position and velocity at time `t`. */
  eval(t: number): [number, number] {
    const dt = Math.max(0, t - this.t0);
    const x0 = this.from - this.to;
    const { omega: w, zeta: z, v0 } = this;
    if (x0 === 0 && v0 === 0) return [this.to, 0];
    if (z < 1) {
      const wd = w * Math.sqrt(1 - z * z);
      const a = x0;
      const b = (v0 + z * w * x0) / wd;
      const e = Math.exp(-z * w * dt);
      const c = Math.cos(wd * dt);
      const s = Math.sin(wd * dt);
      const x = e * (a * c + b * s);
      const v = e * ((b * wd - z * w * a) * c - (a * wd + z * w * b) * s);
      return [this.to + x, v];
    }
    // Critically damped (over-damping is clamped to critical).
    const a = x0;
    const b = v0 + w * x0;
    const e = Math.exp(-w * dt);
    const x = (a + b * dt) * e;
    const v = (b - w * (a + b * dt)) * e;
    return [this.to + x, v];
  }

  settled(t: number, eps = 0.01): boolean {
    const [x, v] = this.eval(t);
    return Math.abs(x - this.to) < eps && Math.abs(v) < eps * 10;
  }
}

/** A value driven by springs that can be retargeted, optionally after a delay. */
export class SpringValue {
  private seg: SpringSegment;
  private pending: { at: number; to: number; omega: number; zeta: number } | null = null;

  constructor(value: number) {
    this.seg = new SpringSegment(0, value, value, 0, 1, 1);
  }

  get target(): number {
    return this.pending ? this.pending.to : this.seg.to;
  }

  /** Move toward `to` starting at time `at`, keeping current position and velocity. */
  retarget(now: number, at: number, to: number, omega: number, zeta: number): void {
    this.flush(now);
    if (at <= now) {
      const [x, v] = this.seg.eval(now);
      this.seg = new SpringSegment(now, x, to, v, omega, zeta);
      this.pending = null;
    } else {
      this.pending = { at, to, omega, zeta };
    }
  }

  /** Jump to a value with no animation. */
  set(value: number, now: number): void {
    this.seg = new SpringSegment(now, value, value, 0, 1, 1);
    this.pending = null;
  }

  /** Shift both the current position and the target (used when layout changes under a moving line). */
  shift(dy: number, now: number): void {
    this.flush(now);
    const [x, v] = this.seg.eval(now);
    this.seg = new SpringSegment(now, x + dy, this.seg.to + dy, v, this.seg.omega, this.seg.zeta);
    if (this.pending) this.pending.to += dy;
  }

  private flush(now: number): void {
    const p = this.pending;
    if (p && now >= p.at) {
      const [x, v] = this.seg.eval(p.at);
      this.seg = new SpringSegment(p.at, x, p.to, v, p.omega, p.zeta);
      this.pending = null;
    }
  }

  value(now: number): number {
    this.flush(now);
    return this.seg.eval(now)[0];
  }

  idle(now: number): boolean {
    this.flush(now);
    return !this.pending && this.seg.settled(now);
  }
}

/** A value that eases from one number to another over a fixed duration. */
export class Tween {
  private from: number;
  private to: number;
  private t0 = 0;
  private dur = 0;
  constructor(
    value: number,
    private readonly ease: (u: number) => number,
  ) {
    this.from = this.to = value;
  }
  get target(): number {
    return this.to;
  }
  start(now: number, to: number, duration: number): void {
    if (to === this.to) return;
    this.from = this.value(now);
    this.to = to;
    this.t0 = now;
    this.dur = duration;
  }
  set(value: number): void {
    this.from = this.to = value;
    this.dur = 0;
  }
  value(now: number): number {
    if (this.dur <= 0) return this.to;
    const u = (now - this.t0) / this.dur;
    if (u >= 1) return this.to;
    if (u <= 0) return this.from;
    return this.from + (this.to - this.from) * this.ease(u);
  }
  idle(now: number): boolean {
    return this.dur <= 0 || now >= this.t0 + this.dur;
  }
}

export const easeOutCubic = (u: number) => 1 - (1 - u) ** 3;
export const linear = (u: number) => u;
export const easeInOutSine = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * u);
export const easeInQuad = (u: number) => u * u;
