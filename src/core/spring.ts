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

  /** Position only (no allocation), for sampling. */
  pos(t: number): number {
    const dt = Math.max(0, t - this.t0);
    const x0 = this.from - this.to;
    const { omega: w, zeta: z, v0 } = this;
    if (x0 === 0 && v0 === 0) return this.to;
    if (z < 1) {
      const wd = w * Math.sqrt(1 - z * z);
      const b = (v0 + z * w * x0) / wd;
      return this.to + Math.exp(-z * w * dt) * (x0 * Math.cos(wd * dt) + b * Math.sin(wd * dt));
    }
    return this.to + (x0 + (v0 + w * x0) * dt) * Math.exp(-w * dt);
  }

  settled(t: number, eps = 0.01): boolean {
    const [x, v] = this.eval(t);
    return Math.abs(x - this.to) < eps && Math.abs(v) < eps * 10;
  }

  /**
   * Bound on |x(t) − to| for every t ≥ t0 + dt: position stays within
   * `to ± envelope(dt)`. Velocity stays within ω × envelope.
   */
  envelope(dt: number): number {
    dt = Math.max(0, dt);
    const x0 = this.from - this.to;
    const { omega: w, zeta: z, v0 } = this;
    if (x0 === 0 && v0 === 0) return 0;
    if (z < 1) {
      const wd = w * Math.sqrt(1 - z * z);
      const b = (v0 + z * w * x0) / wd;
      return Math.hypot(x0, b) * Math.exp(-z * w * dt);
    }
    // (|a| + |b| s) e^{-ωs} is largest at s = 1/ω − |a|/|b| (or at s = dt if that is later).
    const a = Math.abs(x0);
    const b = Math.abs(v0 + w * x0);
    const s = Math.max(dt, b > 0 ? 1 / w - a / b : dt);
    return (a + b * s) * Math.exp(-w * s);
  }

  /**
   * Lowest and highest position over [ta, tb] (absolute times, tb may be ∞):
   * the ends plus the turning points in between, where velocity is zero.
   */
  range(ta: number, tb: number): [number, number] {
    let lo = this.pos(ta);
    let hi = lo;
    const add = (x: number) => {
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    };
    add(Number.isFinite(tb) ? this.pos(tb) : this.to);
    const x0 = this.from - this.to;
    const { omega: w, zeta: z, v0 } = this;
    if (x0 === 0 && v0 === 0) return [lo, hi];
    if (z < 1) {
      const wd = w * Math.sqrt(1 - z * z);
      const a = x0;
      const b = (v0 + z * w * x0) / wd;
      // v ∝ P cos(wd s) − Q sin(wd s): zero at wd s = atan(P / Q) + kπ.
      const P = b * wd - z * w * a;
      const Q = a * wd + z * w * b;
      const th = (((Math.atan2(P, Q) % Math.PI) + Math.PI) % Math.PI) / wd;
      const half = Math.PI / wd;
      let k = Math.max(0, Math.ceil((ta - this.t0 - th) / half));
      // Turning points shrink geometrically; the first few past ta bound the rest.
      for (let n = 0; n < 3; n++, k++) {
        const t = this.t0 + th + k * half;
        if (t > tb) break;
        if (t >= ta) add(this.pos(t));
      }
    } else {
      const b = v0 + w * x0;
      if (b !== 0) {
        const t = this.t0 + (b - w * x0) / (w * b);
        if (t > ta && t < tb && t > this.t0) add(this.pos(t));
      }
    }
    return [lo, hi];
  }

  /** Earliest time after which the spring stays settled (as `settled` defines it). */
  settleTime(eps = 0.01): number {
    const x0 = this.from - this.to;
    if (x0 === 0 && this.v0 === 0) return this.t0;
    const w = this.omega;
    const rate = Math.min(this.zeta, 1) * w;
    // Bound position by the envelope and velocity by ω × envelope (2× margin for the critical case).
    const need = Math.min(eps, (eps * 10) / w) / 2;
    let dt = Math.max(0, Math.log(this.envelope(0) / need) / rate);
    while (this.envelope(dt) > need) dt += 1 / 120;
    return this.t0 + dt;
  }
}

/** A value driven by springs that can be retargeted, optionally after a delay. */
export class SpringValue {
  private seg: SpringSegment;
  private pending: { at: number; to: number; omega: number; zeta: number } | null = null;
  /** Bumped whenever the trajectory changes (retarget, set, shift). */
  version = 0;

  constructor(value: number) {
    this.seg = new SpringSegment(0, value, value, 0, 1, 1);
  }

  get target(): number {
    return this.pending ? this.pending.to : this.seg.to;
  }

  /** Move toward `to` starting at time `at`, keeping current position and velocity. */
  retarget(now: number, at: number, to: number, omega: number, zeta: number): void {
    this.version++;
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
    this.version++;
    this.seg = new SpringSegment(now, value, value, 0, 1, 1);
    this.pending = null;
  }

  /** Shift both the current position and the target (used when layout changes under a moving line). */
  shift(dy: number, now: number): void {
    this.version++;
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

  idle(now: number, eps?: number): boolean {
    this.flush(now);
    return !this.pending && this.seg.settled(now, eps);
  }

  /** When the trajectory next changes course (a delayed retarget), or −∞. */
  pendingAt(now: number): number {
    this.flush(now);
    return this.pending ? this.pending.at : -Infinity;
  }

  /** The segment that takes over at the pending start, if any. */
  private next(): SpringSegment | null {
    const p = this.pending;
    if (!p) return null;
    const [x, v] = this.seg.eval(p.at);
    return new SpringSegment(p.at, x, p.to, v, p.omega, p.zeta);
  }

  /**
   * The trajectory from `now` on as a function of time, without changing
   * state (unlike `value`), for sampling ahead of time.
   */
  trajectory(now: number): (t: number) => number {
    this.flush(now);
    const seg = this.seg;
    const nxt = this.next();
    if (!nxt) return (t) => seg.pos(t);
    const at = nxt.t0;
    return (t) => (t >= at ? nxt.pos(t) : seg.pos(t));
  }

  /** Time after which the value stays settled at its target. */
  settleTime(now: number): number {
    this.flush(now);
    const nxt = this.next();
    return Math.max(now, (nxt ?? this.seg).settleTime());
  }

  /** Lowest and highest value the trajectory reaches from `now` on. */
  bounds(now: number): [number, number] {
    this.flush(now);
    const nxt = this.next();
    const r = this.seg.range(now, nxt ? nxt.t0 : Infinity);
    if (!nxt) return r;
    const r2 = nxt.range(nxt.t0, Infinity);
    return [Math.min(r[0], r2[0]), Math.max(r[1], r2[1])];
  }
}

/** A value that eases from one number to another over a fixed duration. */
export class Tween {
  private from: number;
  private to: number;
  private t0 = 0;
  private dur = 0;
  /** Bumped whenever the trajectory changes. */
  version = 0;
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
    this.version++;
    this.from = this.value(now);
    this.to = to;
    this.t0 = now;
    this.dur = duration;
  }
  set(value: number): void {
    if (this.dur > 0 || value !== this.to) this.version++;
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
  /** Time at which the tween reaches its target. */
  get end(): number {
    return this.dur <= 0 ? -Infinity : this.t0 + this.dur;
  }
  /** Lowest and highest value from now on. */
  bounds(now: number): [number, number] {
    const v = this.value(now);
    return [Math.min(v, this.to), Math.max(v, this.to)];
  }
}

export const easeOutCubic = (u: number) => 1 - (1 - u) ** 3;
export const linear = (u: number) => u;
export const easeInOutSine = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * u);
export const easeInQuad = (u: number) => u * u;
