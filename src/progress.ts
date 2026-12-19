import {
  PROGRESS_FILL_ALPHA,
  PROGRESS_LABEL_ALPHA,
  PROGRESS_LABEL_BASELINE,
  PROGRESS_LABEL_SIZE,
  PROGRESS_LABEL_WEIGHT,
  PROGRESS_THICKNESS,
  PROGRESS_TRACK_ALPHA,
  SCRUB_FILL_ALPHA,
  SCRUB_LABEL_ALPHA,
  SCRUB_OMEGA,
  SCRUB_STRETCH_MAX,
  SCRUB_STRETCH_RESISTANCE,
  SCRUB_THICKNESS,
  SCRUB_TRACK_ALPHA,
  SCRUB_ZETA,
} from './core/constants.js';
import { registerUnit, UNIT } from './core/unit.js';
import { BaseElement, Channel, eventTime, now, prefersReducedMotion } from './core/motion.js';
import { DEFAULT_FONT_FAMILY } from './core/styles.js';

/** Lengths in the phone's pt, as em of the 12 pt label font. */
const pt = (v: number) => `${+(v / PROGRESS_LABEL_SIZE).toFixed(5)}em`;
const HIT_SLOP_Y = 18;
const HIT_SLOP_X = 8;
const HEIGHT = 32;

const STYLE = /* css */ `
:host {
  display: block;
  position: relative;
  height: ${pt(HEIGHT)};
  font-family: var(--am-progress-font-family, ${DEFAULT_FONT_FAMILY});
  font-size: calc(${PROGRESS_LABEL_SIZE} * ${UNIT} * var(--am-progress-scale, 1));
  font-weight: var(--am-progress-font-weight, ${PROGRESS_LABEL_WEIGHT});
  font-synthesis: none;
  color: var(--am-progress-color, #fff);
  mix-blend-mode: var(--am-progress-blend-mode, plus-lighter);
  contain: layout style;
  -webkit-tap-highlight-color: transparent;
  -webkit-user-select: none;
  user-select: none;
}
:host([hidden]) { display: none; }
:host([disabled]) { pointer-events: none; }
.hit {
  position: absolute;
  left: ${pt(-HIT_SLOP_X)};
  right: ${pt(-HIT_SLOP_X)};
  top: ${pt(PROGRESS_THICKNESS / 2 - HIT_SLOP_Y)};
  height: ${pt(2 * HIT_SLOP_Y)};
  cursor: pointer;
  touch-action: pan-y;
  outline: none;
  z-index: 1;
}
.hit:focus-visible + .stretch { outline: 2px solid currentColor; outline-offset: 3px; border-radius: ${pt(PROGRESS_THICKNESS)}; }
.stretch, .bar, .clip, .track, .fill { position: absolute; }
.stretch { left: 0; right: 0; top: 0; height: ${pt(PROGRESS_THICKNESS)}; }
.bar, .clip, .track, .fill { inset: 0; }
.clip { border-radius: ${pt(PROGRESS_THICKNESS / 2)}; overflow: hidden; }
.track, .fill { background: currentColor; }
.fill { translate: -100% 0; }
svg {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  fill: currentColor;
  font-variant-numeric: tabular-nums;
}
text { font: inherit; font-variant-numeric: tabular-nums; }
`;

const SVG_NS = 'http://www.w3.org/2000/svg';
const TOL = 0.0005;

/** Opacity of the fill drawn over the track so that together they add `total` white. */
const over = (total: number, under: number) => (total - under) / (1 - under);

/** `m:ss`, or `h:mm:ss` from an hour. */
export function formatTime(s: number): string {
  s = Math.max(0, Math.floor(s + 1e-6));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

export interface ScrubDetail {
  /** The time the bar points at, in seconds. */
  time: number;
}

/**
 * `<am-progress duration="237" current-time="25" playing>`: Apple Music's
 * playback progress bar, with the elapsed and remaining times underneath.
 *
 * While playing, the elapsed part is one linear compositor animation to the
 * end of the track, so it moves smoothly at any refresh rate without the
 * main thread; the times are redrawn once a second. Follow an `<audio>` or
 * `<video>` by setting `media`, or drive it with `currentTime`, `duration`,
 * `playing` and `playbackRate`.
 *
 * Scrubbing works as on the phone: press and the bar thickens and
 * brightens; drag and the position moves 1 : 1 with the finger from where it
 * was (a tap alone doesn't seek; add `seek-on-tap` for that); drag past an
 * end and the bar stretches with resistance; let go and it seeks. Arrow
 * keys, Page Up/Down, Home and End work too (`role="slider"`).
 *
 * Events: `scrubstart`, `scrub` (detail `{ time }`, while dragging),
 * `scrubend`, and `seek` (detail `{ time }`, cancelable: cancel it to seek
 * yourself; otherwise a bound `media` element is seeked).
 *
 * Styling: `--am-progress-scale` (1 = the phone's size in pt), `--am-progress-color`,
 * `--am-progress-blend-mode`, `--am-progress-font-family`, `--am-progress-font-weight`.
 * The bar fills the element's width; set it to 338px for the phone's.
 */
export class AmProgressElement extends BaseElement {
  static readonly observedAttributes = ['current-time', 'duration', 'playing', 'playback-rate', 'disabled', 'label'];

  private readonly hit: HTMLElement;
  private readonly stretchEl: HTMLElement;
  private readonly elapsedText: SVGTextElement;
  private readonly remainingText: SVGTextElement;
  private readonly fillX: Channel;
  private readonly thick: Channel;
  private readonly stretch: Channel;
  private readonly trackA: Channel;
  private readonly fillA: Channel;
  private readonly labelA: Channel;

  /** Clock: media time `baseTime` at wall time `baseWall`, advancing at `rate` (0 while paused). */
  private baseTime = 0;
  private baseWall = 0;
  private rate = 0;
  private _duration = 0;
  private _playing = false;
  private _playbackRate = 1;
  private _media: HTMLMediaElement | null = null;
  private mediaOff: (() => void) | null = null;
  private labelTimer: ReturnType<typeof setTimeout> | 0 = 0;
  private shownSecond = NaN;
  private shownDuration = NaN;
  /** Set while syncing attributes from properties, so they don't feed back. */
  private reflecting = false;

  private scrub: {
    id: number;
    x0: number;
    t0: number;
    width: number;
    left: number;
    px: number;
    moved: boolean;
    time: number;
  } | null = null;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open', delegatesFocus: true });
    const doc = document;
    const style = doc.createElement('style');
    style.textContent = STYLE;
    const el = (cls: string, parent: Node) => {
      const e = doc.createElement('div');
      e.className = cls;
      parent.appendChild(e);
      return e;
    };
    this.hit = doc.createElement('div');
    this.hit.className = 'hit';
    this.hit.tabIndex = 0;
    this.hit.setAttribute('role', 'slider');
    this.hit.setAttribute('aria-valuemin', '0');
    root.append(style, this.hit);
    this.stretchEl = el('stretch', root);
    this.stretchEl.setAttribute('part', 'bar');
    const bar = el('bar', this.stretchEl);
    const clip = el('clip', bar);
    const track = el('track', clip);
    track.setAttribute('part', 'track');
    const fill = el('fill', clip);
    fill.setAttribute('part', 'fill');

    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('part', 'labels');
    const text = (anchor: string) => {
      const t = doc.createElementNS(SVG_NS, 'text');
      t.setAttribute('y', pt(PROGRESS_THICKNESS / 2 + PROGRESS_LABEL_BASELINE));
      t.setAttribute('x', anchor === 'end' ? '100%' : '0');
      t.setAttribute('text-anchor', anchor);
      svg.appendChild(t);
      return t;
    };
    this.elapsedText = text('start');
    this.remainingText = text('end');
    root.append(svg);

    this.fillX = new Channel(fill, 'translate', (v) => `${v}% 0`, 0.001, -100, 4);
    this.thick = new Channel(bar, 'scale', (v) => `1 ${v}`, TOL, 1);
    this.stretch = new Channel(this.stretchEl, 'scale', (v) => `${v} 1`, TOL / 4, 1, 5);
    this.trackA = new Channel(track, 'opacity', String, TOL, PROGRESS_TRACK_ALPHA);
    this.fillA = new Channel(fill, 'opacity', String, TOL, over(PROGRESS_FILL_ALPHA, PROGRESS_TRACK_ALPHA));
    this.labelA = new Channel(svg, 'opacity', String, TOL, PROGRESS_LABEL_ALPHA);

    this.hit.addEventListener('pointerdown', this.onPointerDown);
    this.hit.addEventListener('pointermove', this.onPointerMove);
    this.hit.addEventListener('pointerup', this.onPointerUp);
    this.hit.addEventListener('pointercancel', this.onPointerUp);
    this.hit.addEventListener('lostpointercapture', this.onPointerUp);
    this.hit.addEventListener('keydown', this.onKeyDown);
    this.render(now());
  }

  /* ------------------------------------------------------- properties */

  get duration(): number {
    return this._duration;
  }
  set duration(d: number) {
    const t = now();
    const p = this.position(t);
    this._duration = Number.isFinite(d) && d > 0 ? d : 0;
    this.setClock(t, p, this.rate);
  }

  get currentTime(): number {
    return this.position(now());
  }
  set currentTime(v: number) {
    if (this._media) this._media.currentTime = v;
    else this.setClock(now(), v, this.rate);
  }

  get playing(): boolean {
    return this._media ? !this._media.paused : this._playing;
  }
  set playing(p: boolean) {
    if (this._media) {
      if (p) void this._media.play().catch(() => {});
      else this._media.pause();
      return;
    }
    this._playing = p;
    this.reflect('playing', p ? '' : null);
    const t = now();
    this.setClock(t, this.position(t), p ? this._playbackRate : 0);
  }

  get playbackRate(): number {
    return this._media ? this._media.playbackRate : this._playbackRate;
  }
  set playbackRate(r: number) {
    if (this._media) {
      this._media.playbackRate = r;
      return;
    }
    this._playbackRate = r;
    const t = now();
    this.setClock(t, this.position(t), this._playing ? r : 0);
  }

  get disabled(): boolean {
    return this.hasAttribute('disabled');
  }
  set disabled(v: boolean) {
    this.toggleAttribute('disabled', v);
  }

  /** An `<audio>` / `<video>` element to follow. `null` returns to the properties. */
  get media(): HTMLMediaElement | null {
    return this._media;
  }
  set media(m: HTMLMediaElement | null) {
    this.mediaOff?.();
    this.mediaOff = null;
    this._media = m;
    if (m) {
      const sync = () => this.syncMedia(false);
      const hard = () => this.syncMedia(true);
      const soft = ['timeupdate'];
      const firm = ['play', 'playing', 'pause', 'waiting', 'seeking', 'seeked', 'ratechange', 'durationchange', 'loadedmetadata', 'emptied', 'ended'];
      for (const type of soft) m.addEventListener(type, sync);
      for (const type of firm) m.addEventListener(type, hard);
      this.mediaOff = () => {
        for (const type of soft) m.removeEventListener(type, sync);
        for (const type of firm) m.removeEventListener(type, hard);
      };
      this.syncMedia(true);
    }
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (this.reflecting) return;
    const num = (v: string | null, d: number) => (v == null || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
    switch (name) {
      case 'current-time':
        this.currentTime = num(value, 0);
        break;
      case 'duration':
        this.duration = num(value, 0);
        break;
      case 'playing':
        this.playing = value != null;
        break;
      case 'playback-rate':
        this.playbackRate = num(value, 1);
        break;
      case 'disabled':
        this.hit.tabIndex = value != null ? -1 : 0;
        this.hit.setAttribute('aria-disabled', String(value != null));
        if (value != null) this.endScrub(now(), false);
        break;
      case 'label':
        if (value) this.hit.setAttribute('aria-label', value);
        else this.hit.removeAttribute('aria-label');
        break;
    }
  }

  connectedCallback(): void {
    if (!this.hit.hasAttribute('aria-label')) this.hit.setAttribute('aria-label', 'Playback position');
    const t = now();
    this.setClock(t, this.position(t), this.rate);
  }

  disconnectedCallback(): void {
    clearTimeout(this.labelTimer);
    this.labelTimer = 0;
  }

  /* ------------------------------------------------------------ clock */

  private position(t: number): number {
    const p = this.baseTime + (t - this.baseWall) * this.rate;
    return this._duration > 0 ? Math.min(Math.max(p, 0), this._duration) : Math.max(p, 0);
  }

  private setClock(t: number, time: number, rate: number): void {
    this.baseTime = Math.max(0, time);
    this.baseWall = t;
    this.rate = rate;
    this.render(t);
  }

  private syncMedia(force: boolean): void {
    const m = this._media;
    if (!m) return;
    const t = now();
    const d = Number.isFinite(m.duration) && m.duration > 0 ? m.duration : this._duration;
    const rate = m.paused || m.seeking || m.readyState < 3 ? 0 : m.playbackRate;
    // timeupdate fires ~4 times a second; only correct real drift, so the compositor animation runs on undisturbed.
    if (!force && d === this._duration && rate === this.rate && Math.abs(this.position(t) - m.currentTime) < 0.05) return;
    this._duration = d;
    this.setClock(t, m.currentTime, rate);
  }

  /** Draw the bar and times for the clock as of `t`, and keep them moving. */
  private render(t: number): void {
    if (this.scrub) return;
    const d = this._duration;
    const p = this.position(t);
    const x = (v: number) => (d > 0 ? (v / d - 1) * 100 : -100);
    if (this.rate > 0 && d > 0 && p < d) this.fillX.ramp(t, x(p), t + (d - p) / this.rate, 0);
    else this.fillX.set(x(p));
    this.drawLabels(p);
    this.scheduleLabels(p);
  }

  private scheduleLabels(p: number): void {
    clearTimeout(this.labelTimer);
    this.labelTimer = 0;
    if (!(this.rate > 0) || !this.isConnected || (this._duration > 0 && p >= this._duration)) return;
    const next = Math.floor(p + 1e-6) + 1;
    const ms = Math.max(4, ((next - p) / this.rate) * 1000 + 2);
    this.labelTimer = setTimeout(() => {
      const t2 = now();
      const p2 = this.position(t2);
      if (!this.scrub) this.drawLabels(p2);
      this.scheduleLabels(p2);
    }, ms);
  }

  private drawLabels(p: number): void {
    const s = Math.floor(p + 1e-6);
    const d = this._duration;
    if (s === this.shownSecond && d === this.shownDuration) return;
    this.shownSecond = s;
    this.shownDuration = d;
    const total = Math.round(d);
    this.elapsedText.textContent = formatTime(s);
    this.remainingText.textContent = `\u2212${formatTime(Math.max(0, total - s))}`;
    this.hit.setAttribute('aria-valuemax', String(total));
    this.hit.setAttribute('aria-valuenow', String(s));
    this.hit.setAttribute('aria-valuetext', `${formatTime(s)} of ${formatTime(total)}`);
  }

  private reflect(name: string, value: string | null): void {
    this.reflecting = true;
    if (value == null) this.removeAttribute(name);
    else this.setAttribute(name, value);
    this.reflecting = false;
  }

  /* ---------------------------------------------------------- scrubbing */

  private get reduced(): boolean {
    return prefersReducedMotion(this.ownerDocument);
  }

  private expand(t: number, on: boolean): void {
    const thick = on ? SCRUB_THICKNESS / PROGRESS_THICKNESS : 1;
    const ta = on ? SCRUB_TRACK_ALPHA : PROGRESS_TRACK_ALPHA;
    const fa = over(on ? SCRUB_FILL_ALPHA : PROGRESS_FILL_ALPHA, ta);
    const la = on ? SCRUB_LABEL_ALPHA : PROGRESS_LABEL_ALPHA;
    if (this.reduced) {
      this.thick.set(thick);
      this.trackA.set(ta);
      this.fillA.set(fa);
      this.labelA.set(la);
      return;
    }
    this.thick.spring(t, thick, SCRUB_OMEGA, SCRUB_ZETA);
    this.trackA.spring(t, ta, SCRUB_OMEGA, 1);
    this.fillA.spring(t, fa, SCRUB_OMEGA, 1);
    this.labelA.spring(t, la, SCRUB_OMEGA, 1);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || this.scrub || this.disabled || !(this._duration > 0)) return;
    const t = eventTime(e);
    const r = this.stretchEl.getBoundingClientRect();
    const px = (parseFloat(getComputedStyle(this).fontSize) || PROGRESS_LABEL_SIZE) / PROGRESS_LABEL_SIZE;
    this.hit.setPointerCapture(e.pointerId);
    const time = this.position(t);
    this.scrub = { id: e.pointerId, x0: e.clientX, t0: time, width: Math.max(1, r.width), left: r.left, px, moved: false, time };
    this.fillX.set((time / this._duration - 1) * 100);
    clearTimeout(this.labelTimer);
    this.expand(t, true);
    this.dispatchEvent(new CustomEvent<ScrubDetail>('scrubstart', { detail: { time }, bubbles: true, composed: true }));
  };

  private onPointerMove = (e: PointerEvent): void => {
    const s = this.scrub;
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x0;
    if (!s.moved && Math.abs(dx) < 3 * s.px) return;
    s.moved = true;
    const d = this._duration;
    const raw = s.t0 + (dx / s.width) * d;
    const time = Math.min(Math.max(raw, 0), d);
    // Past an end, stretch away from the other end with resistance that saturates at the maximum.
    const beyond = raw < 0 ? (raw / d) * s.width : raw > d ? ((raw - d) / d) * s.width : 0;
    const max = SCRUB_STRETCH_MAX * s.px;
    const pull = max * (1 - Math.exp((-Math.abs(beyond) * SCRUB_STRETCH_RESISTANCE) / max));
    this.stretchEl.style.transformOrigin = beyond < 0 ? '100% 50%' : '0 50%';
    this.stretch.set(1 + pull / s.width);
    s.time = time;
    this.fillX.set((time / d - 1) * 100);
    this.drawLabels(time);
    this.dispatchEvent(new CustomEvent<ScrubDetail>('scrub', { detail: { time }, bubbles: true, composed: true }));
  };

  private onPointerUp = (e: Event): void => {
    const s = this.scrub;
    if (!s || (e as PointerEvent).pointerId !== s.id) return;
    const pe = e as PointerEvent;
    let commit = s.moved && e.type === 'pointerup';
    if (!s.moved && e.type === 'pointerup' && this.hasAttribute('seek-on-tap')) {
      s.time = Math.min(Math.max(((pe.clientX - s.left) / s.width) * this._duration, 0), this._duration);
      commit = true;
    }
    this.endScrub(eventTime(e), commit);
  };

  private endScrub(t: number, commit: boolean): void {
    const s = this.scrub;
    if (!s) return;
    this.scrub = null;
    if (this.hit.hasPointerCapture?.(s.id)) this.hit.releasePointerCapture(s.id);
    this.expand(t, false);
    if (this.reduced) this.stretch.set(1);
    else this.stretch.spring(t, 1, SCRUB_OMEGA, SCRUB_ZETA);
    if (commit) this.seekTo(t, s.time);
    else this.render(t);
    this.dispatchEvent(new CustomEvent<ScrubDetail>('scrubend', { detail: { time: commit ? s.time : this.position(t) }, bubbles: true, composed: true }));
  }

  private seekTo(t: number, time: number): void {
    const ev = new CustomEvent<ScrubDetail>('seek', { detail: { time }, bubbles: true, composed: true, cancelable: true });
    if (this.dispatchEvent(ev)) {
      if (this._media) this._media.currentTime = time;
    }
    // Show the new position at once; a bound media element confirms it with `seeked`.
    this.setClock(t, time, this.rate);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const d = this._duration;
    if (!(d > 0) || this.disabled) return;
    const t = now();
    const p = this.position(t);
    const step: Record<string, number> = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, PageDown: -d / 10, PageUp: d / 10 };
    let time: number;
    if (e.key in step) time = p + step[e.key];
    else if (e.key === 'Home') time = 0;
    else if (e.key === 'End') time = d;
    else return;
    e.preventDefault();
    this.seekTo(t, Math.min(Math.max(time, 0), d));
  };
}


declare global {
  interface HTMLElementTagNameMap {
    'am-progress': AmProgressElement;
  }
  interface HTMLElementEventMap {
    scrubstart: CustomEvent<ScrubDetail>;
    scrub: CustomEvent<ScrubDetail>;
    scrubend: CustomEvent<ScrubDetail>;
    seek: CustomEvent<ScrubDetail>;
  }
}

/** Register `<am-progress>` (idempotent). */
export function defineAmProgress(tag = 'am-progress'): typeof AmProgressElement {
  registerUnit();
  if (typeof customElements !== 'undefined' && !customElements.get(tag)) customElements.define(tag, AmProgressElement);
  return AmProgressElement;
}

defineAmProgress();
