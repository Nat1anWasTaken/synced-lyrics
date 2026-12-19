import {
  BLUR_DURATION,
  DOT_BREATH_PERIOD,
  DOT_DIAMETER_MAX_EM,
  DOT_DIAMETER_MIN_EM,
  DOT_DIM_ALPHA,
  DOT_EXIT_POWER,
  DOT_EXIT_SCALE,
  DOT_EXIT_START,
  DOT_FADE_END_AFTER,
  DOT_FADE_START,
  DOT_FILL_DELAY,
  DOT_FILL_DELAY_MAX_RATIO,
  DOT_FILL_END_BEFORE,
  DOT_SPACING_MAX_EM,
  DOT_SPACING_MIN_EM,
  DOT_SWELL_END,
  DOT_SWELL_START,
  DOTS_CENTER_X_EM,
  DOTS_CENTER_Y_EM,
  DOTS_GAP_EM,
  DOTS_ROW_EM,
  FILL_RAMP_EM,
  HIGHLIGHT_FADE,
  HIGHLIGHT_PAD_Y_EM,
  INACTIVE_OPACITY,
  INACTIVE_SCALE,
  INTERLUDE_LEAD,
  INTERLUDE_MIN_GAP,
  LIFT_EM,
  LIFT_TAU,
  LINE_GAP_EM,
  LINE_PRESS_MIN_HOLD,
  LINE_PRESS_OMEGA,
  LINE_PRESS_ZETA,
  LINE_PRESSED_SCALE,
  MANUAL_SCROLL_IDLE,
  ROMAN_BASELINE_GAP_EM,
  ROMAN_ROW_HEIGHT_EM,
  ROW_HEIGHT_EM,
  STAGGER,
  STATE_DURATION,
  TRANSLATION_ACTIVE_ALPHA,
  TRANSLATION_FADE,
  TRANSLATION_GAP_EM,
  TRANSLATION_ROW_HEIGHT_EM,
  TRANSLATION_SHOW_DURATION,
  UNSUNG_ALPHA,
  blurSigmaEm,
  springFor,
} from './constants.js';
import { normalizeLyrics } from './parse.js';
import { animateCurve, sampleTrack, type Track } from './sample.js';
import { easeInOutSine, easeOutCubic, linear, SpringValue, Tween } from './spring.js';
import { STYLES } from './styles.js';
import type { LyricLine, Lyrics, LyricsInput, LyricSyllable } from './types.js';

export interface RendererOptions {
  /** Gaps at least this long (seconds) show the breathing dots. Default 4. */
  interludeMinGap?: number;
  /** Seek when a line is clicked (only when the renderer owns the clock or a media element). Default true. */
  seekOnClick?: boolean;
  /** Seconds added to the clock before rendering (positive shows lyrics earlier). */
  timeOffset?: number;
  /** Seconds of inactivity after manual scrolling before following playback again. */
  manualScrollIdle?: number;
  /**
   * Wall clock in seconds used for animations. Defaults to `performance.now() / 1000`.
   * Replace it (with `autoFrame: false`) to render deterministic frames.
   */
  now?: () => number;
  /** Run the renderer's own requestAnimationFrame loop. Default true; set false and call `renderFrame()` yourself. */
  autoFrame?: boolean;
  /**
   * Run line motion (springs, fades, blur), word fills, lifts and the
   * interlude dots as Web Animations on the compositor (GPU). The main thread
   * then only wakes when a line changes, and the compositor draws every frame
   * at the display's refresh rate even when the page's main thread is busy.
   * Default true. Falls back to per-frame updates when false or unsupported.
   */
  compositor?: boolean;
  /** Show lines' translations (`LyricLine.translation`) under them. Default true. */
  showTranslation?: boolean;
}

export interface LineClickDetail {
  index: number;
  line: LyricLine | null;
  time: number;
}

/* --------------------------------------------------------------- models */

interface Stop {
  t0: number;
  t1: number;
  x0: number;
  x1: number;
}

/** A Web Animation whose local time 0 corresponds to media time `t0` (seconds). */
interface TimedAnim {
  a: Animation;
  t0: number;
}

interface Segment {
  m: HTMLElement;
  t: HTMLElement;
  text: Text;
  /** Character offset where each syllable starts, plus the text length at the end. */
  offsets: number[];
  times: [number, number][];
  stops: Stop[];
  width: number;
  lifts: boolean;
  p: number;
  lift: number;
  anims: TimedAnim[];
}

interface Word {
  el: HTMLElement;
  segments: Segment[];
  start: number;
  end: number;
}

/** A line's translation row. Its brightness follows media time, like a word fill. */
interface Translation {
  /** Row element; shown or hidden with `showTranslation`, faded in when turned on. */
  el: HTMLElement;
  /** Text element whose opacity carries the unsung → active brightening. */
  t: HTMLElement;
  /** Height of the row including its gap above, in px (measured, or estimated until then). */
  height: number;
  /** Last opacity written by the per-frame path (NaN: none). */
  o: number;
  anims: TimedAnim[];
}

interface Item {
  kind: 'line' | 'interlude';
  line: LyricLine | null;
  el: HTMLElement;
  start: number;
  end: number;
  /** Media time at which this item stops being the active one. */
  handover: number;
  /** Earliest media time at which any of its words (background vocals included) starts filling. */
  sungFrom: number;
  /** Height and syllable positions are estimates until the line is measured near the view. */
  stale: boolean;
  /** Not positioned yet: the first layout puts it in place instead of springing it there. */
  fresh: boolean;
  align: 'start' | 'end';
  words: Word[];
  bgWords: Word[];
  /** All segments of `words` and `bgWords`, in order. */
  segs: Segment[];
  bgEl: HTMLElement | null;
  tr: Translation | null;
  dots: HTMLElement[];
  synced: boolean;
  height: number;
  heightWithBg: number;
  gap: number;
  top: number;
  y: SpringValue;
  blur: Tween;
  opacity: Tween;
  scale: Tween;
  fill: boolean;
  expanded: boolean;
  hidden: boolean;
  liftDecay: { at: number; from: number[] } | null;
  /** Compositor animations owned by the item itself (interlude dots). */
  anims: TimedAnim[];
  written: { translate: string; scale: string; filter: string; opacity: string };
  /** Compositor animations of the line's own motion, per channel (wall-clock timed). */
  ch: Record<Chan, Channel>;
  /** Wall time by which a deferred channel must be rebuilt (0: none). */
  defer: number;
}

/** Position (translate), scale, opacity, blur. */
type Chan = 'y' | 's' | 'o' | 'b';
const CHANS: Chan[] = ['y', 's', 'o', 'b'];

interface Channel {
  a: Animation | null;
  /** Version of the trajectory the channel shows ('' = not built). */
  v: string;
  /** Wall time at which `a` ends. */
  end: number;
  /** Start of a delayed spring segment included in `a` (−∞: none). */
  pendingAt: number;
}

const emptyChannels = (): Record<Chan, Channel> => ({
  y: { a: null, v: '', end: 0, pendingAt: -Infinity },
  s: { a: null, v: '', end: 0, pendingAt: -Infinity },
  o: { a: null, v: '', end: 0, pendingAt: -Infinity },
  b: { a: null, v: '', end: 0, pendingAt: -Infinity },
});

/* ---------------------------------------------------------------- clock */

class Clock {
  media: HTMLMediaElement | null = null;
  private base = 0;
  private wall0 = 0;
  playing = false;
  rate = 1;

  time(now: number): number {
    if (this.media) return this.media.currentTime;
    return this.playing ? this.base + (now - this.wall0) * this.rate : this.base;
  }
  isPlaying(): boolean {
    if (this.media) return !this.media.paused && !this.media.ended;
    return this.playing;
  }
  play(now: number): void {
    if (this.media) {
      void this.media.play();
      return;
    }
    if (this.playing) return;
    this.wall0 = now;
    this.playing = true;
  }
  pause(now: number): void {
    if (this.media) {
      this.media.pause();
      return;
    }
    this.base = this.time(now);
    this.playing = false;
  }
  seek(t: number, now: number): void {
    if (this.media) {
      this.media.currentTime = t;
      return;
    }
    this.base = t;
    this.wall0 = now;
  }
  setRate(r: number, now: number): void {
    if (this.media) {
      this.media.playbackRate = r;
      return;
    }
    this.base = this.time(now);
    this.wall0 = now;
    this.rate = r;
  }
}

const defaultNow = () => performance.now() / 1000;
/** A press scale this close to its target (0.05 px across a 500 px line) has settled. */
const PRESS_TOL = 1e-4;
/**
 * Tolerances for compositor curves. Position 0.01 px; scale 2e-5 (0.01 px
 * across a 500 px line); opacity 1/2048 (an eighth of an 8-bit step).
 */
const Y_TOL = [0.01];
const SCALE_TOL = [2e-5];
/** A delayed spring is handed to the compositor this long (s) before it starts. */
const MOTION_LEAD = 0.05;
/** A line's fill is handed to the compositor this long (media s) before the line starts. */
const FILL_LEAD = 0.06;
const OPACITY_TOL = [1 / 2048];
const BLUR_TOL = [0.005];
/** Lift in px. */
const LIFT_TOL = [0.002];
/** Dot centre px, scale (of a 15 px dot), opacity. */
const DOT_TOL = [0.005, 1e-4, 1 / 2048];
const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/;
/** Scripts written without spaces, where every character is its own word. */
const IDEO = /[\u2e80-\u2fdf\u3000-\u303f\u3040-\u30ff\u3100-\u312f\u31a0-\u31ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/;

/** Split line-synced text into word tokens, keeping trailing whitespace. */
function tokenize(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (const ch of text) {
    if (/\s/.test(ch)) {
      cur += ch;
      continue;
    }
    if (IDEO.test(ch)) {
      if (cur) out.push(cur);
      out.push(ch);
      cur = '';
      continue;
    }
    if (/\s$/.test(cur)) {
      out.push(cur);
      cur = '';
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

/** Exponential smoothing of a 0→1 ramp over [t0, t1] (time constant `tau`). */
function smoothRamp(t: number, t0: number, t1: number, tau: number): number {
  const u = t - t0;
  if (u <= 0) return 0;
  const T = Math.max(t1 - t0, 1e-3);
  if (u <= T) return (u - tau * (1 - Math.exp(-u / tau))) / T;
  const yT = (T - tau * (1 - Math.exp(-T / tau))) / T;
  return 1 - (1 - yT) * Math.exp(-(u - T) / tau);
}

/* ------------------------------------------------------------- renderer */

/**
 * Framework-agnostic Apple Music lyrics renderer.
 *
 * All motion is closed-form (springs, tweens, fill and dot curves of media
 * time). By default it is handed to the GPU compositor as Web Animations, so
 * the main thread only wakes when a line changes. With `compositor: false`, while
 * scrolling by hand, or with a custom clock, the same model is evaluated every
 * frame instead. Either way only transforms, opacity and filter change, which
 * need no layout or paint. Nothing runs while paused and still.
 */
export class LyricsRenderer extends EventTarget {
  readonly element: HTMLDivElement;
  private readonly viewport: HTMLDivElement;
  private readonly highlight: HTMLDivElement;
  /** Visually hidden copy of the lyrics for assistive tech; the active line has aria-current. */
  private readonly srList: HTMLOListElement;
  private reducedMotion = false;
  private readonly opts: Required<RendererOptions>;
  private readonly clock = new Clock();
  private lyrics: Lyrics = { lines: [] };
  private items: Item[] = [];
  private active = -1;
  private lastT = 0;
  private raf = 0;
  private em = 34;
  private width = 0;
  private height = 0;
  private anchorPx = 0;
  /** Probe width (1 em) at the last measure. */
  private probeW = 0;
  /** Px values that follow the font size (see `measure`). */
  private readonly dynStyle: HTMLStyleElement;
  /** Tracks the font size and anchor for the resize observer (see `.aml-probe`). */
  private readonly probe: HTMLDivElement;
  private manualOffset = 0;
  private manualUntil = -1;
  private manual = false;
  private highlightState: { item: Item; pressed: boolean; releasedAt: number } | null = null;
  /** Lines sunk by a press, or still springing back from one (an extra `transform: scale()`). */
  private presses = new Map<Item, { s: SpringValue; at: number }>();
  private resizeObs: ResizeObserver | null = null;
  private mediaListeners: [string, EventListener][] = [];
  private pointer: { id: number; y0: number; off0: number; moved: boolean; item: Item | null } | null = null;
  private needsLayout = true;
  /** Snap positions on the next layout (new lyrics) instead of animating (appended lines). */
  private snapNextLayout = true;
  /** Compositor animations that follow media time and must be re-synced on play/pause/seek. */
  private live = new Set<TimedAnim>();
  private wakeTimer: ReturnType<typeof setTimeout> | 0 = 0;
  private destroyed = false;

  constructor(container: HTMLElement | ShadowRoot, options: RendererOptions = {}) {
    super();
    this.opts = {
      interludeMinGap: options.interludeMinGap ?? INTERLUDE_MIN_GAP,
      seekOnClick: options.seekOnClick ?? true,
      timeOffset: options.timeOffset ?? 0,
      manualScrollIdle: options.manualScrollIdle ?? MANUAL_SCROLL_IDLE,
      now: options.now ?? defaultNow,
      autoFrame: options.autoFrame ?? true,
      compositor: options.compositor ?? true,
      showTranslation: options.showTranslation ?? true,
    };
    const doc = (container as Node).ownerDocument ?? document;
    this.element = doc.createElement('div');
    this.element.className = 'aml-root';
    this.element.style.cssText = 'position:relative;width:100%;height:100%;';
    const style = doc.createElement('style');
    style.textContent = STYLES;
    this.dynStyle = doc.createElement('style');
    this.viewport = doc.createElement('div');
    this.viewport.className = 'aml-viewport' + (this.opts.showTranslation ? '' : ' aml-no-tr');
    this.viewport.setAttribute('part', 'viewport');
    this.highlight = doc.createElement('div');
    this.highlight.className = 'aml-highlight';
    this.srList = doc.createElement('ol');
    this.srList.className = 'aml-sr';
    this.srList.setAttribute('aria-label', 'Lyrics');
    this.probe = doc.createElement('div');
    this.probe.className = 'aml-probe';
    this.viewport.append(this.highlight, this.probe);
    this.element.append(style, this.dynStyle, this.viewport, this.srList);
    const mq = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq) {
      this.reducedMotion = mq.matches;
      mq.addEventListener?.('change', (e) => (this.reducedMotion = e.matches));
    }
    container.appendChild(this.element);

    this.resizeObs = new ResizeObserver(() => this.onResize());
    this.resizeObs.observe(this.viewport);
    this.resizeObs.observe(this.probe);
    this.viewport.addEventListener('wheel', this.onWheel, { passive: false });
    this.viewport.addEventListener('pointerdown', this.onPointerDown);
    this.viewport.addEventListener('pointermove', this.onPointerMove);
    this.viewport.addEventListener('pointerup', this.onPointerUp);
    this.viewport.addEventListener('pointercancel', this.onPointerUp);
    doc.fonts?.ready.then(() => this.invalidateLayout());
    doc.fonts?.addEventListener?.('loadingdone', this.invalidateLayout);
  }

  /* ------------------------------------------------------------ public */

  /** Replace the lyrics. Accepts LRC, enhanced LRC, TTML or the JSON model. */
  setLyrics(input: LyricsInput | null | undefined): void {
    this.lyrics = normalizeLyrics(input);
    this.build();
  }

  /** Append lines (for lyrics that arrive while playing). */
  appendLines(input: LyricsInput): void {
    const more = normalizeLyrics(input).lines;
    this.lyrics = { lines: [...this.lyrics.lines, ...more].sort((a, b) => a.start - b.start) };
    this.build(true);
  }

  getLyrics(): Lyrics {
    return this.lyrics;
  }

  /** Drive the renderer from an `<audio>` or `<video>` element. Pass `null` to use the internal clock. */
  attachMedia(media: HTMLMediaElement | null): void {
    for (const [type, fn] of this.mediaListeners) this.clock.media?.removeEventListener(type, fn);
    this.mediaListeners = [];
    const prev = this.clock.media;
    this.clock.media = media;
    if (!media && prev) this.clock.seek(prev.currentTime, this.opts.now());
    if (media) {
      const resync = () => this.resync();
      for (const type of ['play', 'playing', 'pause', 'waiting', 'seeking', 'seeked', 'ratechange', 'loadedmetadata', 'emptied']) {
        media.addEventListener(type, resync);
        this.mediaListeners.push([type, resync]);
      }
      const drift = () => this.checkDrift();
      media.addEventListener('timeupdate', drift);
      this.mediaListeners.push(['timeupdate', drift]);
    }
    this.resync();
  }

  get currentTime(): number {
    return this.clock.time(this.opts.now());
  }
  /** Jump to a time (seconds). Lines scroll there with the usual spring. */
  set currentTime(t: number) {
    this.seek(t);
  }
  get playing(): boolean {
    return this.clock.isPlaying();
  }
  play(): void {
    this.clock.play(this.opts.now());
    this.resync();
  }
  pause(): void {
    this.clock.pause(this.opts.now());
    this.resync();
  }
  seek(t: number): void {
    this.clock.seek(Math.max(0, t), this.opts.now());
    this.resync();
  }
  /**
   * Nudge the internal clock toward an externally reported time without
   * visible jumps (e.g. from a player SDK that reports position every 250 ms).
   */
  syncTime(t: number, playing?: boolean): void {
    const now = this.opts.now();
    if (playing === true) this.clock.play(now);
    if (playing === false) this.clock.pause(now);
    if (Math.abs(this.clock.time(now) - t) > 0.08) this.clock.seek(t, now);
    this.resync();
  }
  set playbackRate(r: number) {
    this.clock.setRate(r, this.opts.now());
    this.resync();
  }
  get playbackRate(): number {
    return this.clock.media ? this.clock.media.playbackRate : this.clock.rate;
  }
  setOptions(o: RendererOptions): void {
    const rebuild = o.interludeMinGap != null && o.interludeMinGap !== this.opts.interludeMinGap;
    const toggleTr = o.showTranslation != null && o.showTranslation !== this.opts.showTranslation;
    Object.assign(this.opts, Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)));
    // A rebuild lays the lines out afresh, so only the class has to follow; in place, lines move.
    if (rebuild) this.syncTranslationVisibility();
    if (rebuild) this.build();
    else if (toggleTr) this.toggleTranslations();
    this.kick();
  }

  /** Hide or show translations in the view and in the screen-reader copy of the lyrics. */
  private syncTranslationVisibility(): void {
    const show = this.opts.showTranslation;
    this.viewport.classList.toggle('aml-no-tr', !show);
    for (const el of Array.from(this.srList.querySelectorAll<HTMLElement>('.aml-sr-tr'))) el.hidden = !show;
  }

  /**
   * Show or hide translations in place. Lines spring to their new places
   * from wherever they are (the active line stays put), and translations that
   * appear fade in on the compositor while their lines move apart.
   */
  private toggleTranslations(): void {
    const show = this.opts.showTranslation;
    this.syncTranslationVisibility();
    for (const it of this.items) {
      const tr = it.tr;
      if (!tr) continue;
      // Lines that aren't re-measured right away keep an estimate that's off by just this row.
      // (Lines never laid out have no estimate yet; `measure` makes one with or without it.)
      if (it.height) {
        const d = show ? tr.height : -tr.height;
        it.height += d;
        it.heightWithBg += d;
      }
      // The active line's fill is rebuilt (seamlessly, from the clock) with or without its translation.
      if (it.fill) {
        this.dropLineAnims(it);
        tr.o = Number.NaN;
        tr.t.style.opacity = '';
      }
      if (show && !it.hidden && !this.reducedMotion && typeof tr.el.animate === 'function') {
        // Wall-clock fade, not tied to media time; finishes on its own.
        tr.el.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: TRANSLATION_SHOW_DURATION * 1000,
          easing: 'cubic-bezier(0.215, 0.61, 0.355, 1)',
        });
      }
    }
    this.snapNextLayout = false;
    this.invalidateLayout();
  }
  /** Index of the active item in `lines` (interludes excluded), or -1. */
  get activeLineIndex(): number {
    const it = this.items[this.active];
    return it?.line ? this.lyrics.lines.indexOf(it.line) : -1;
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    for (const ta of this.live) ta.a.cancel();
    this.live.clear();
    for (const it of this.items) this.cancelMotion(it);
    this.resizeObs?.disconnect();
    this.attachMedia(null);
    const doc = this.element.ownerDocument;
    doc.fonts?.removeEventListener?.('loadingdone', this.invalidateLayout);
    this.element.remove();
  }

  /* ----------------------------------------------------------- building */

  private build(keepPositions = false): void {
    const doc = this.element.ownerDocument;
    const old = new Map<LyricLine | null, Item>();
    for (const it of this.items) {
      if (keepPositions && it.line) old.set(it.line, it);
      this.cancelMotion(it);
      it.el.remove();
    }
    for (const ta of this.live) ta.a.cancel();
    this.live.clear();
    this.items = [];
    const lines = this.lyrics.lines;
    const gapMin = this.opts.interludeMinGap;
    let prevEnd = 0;
    lines.forEach((line, i) => {
      if (line.start - prevEnd >= gapMin) this.items.push(this.makeInterlude(doc, prevEnd, line.start));
      const prev = old.get(line);
      this.items.push(this.makeLine(doc, line, prev));
      prevEnd = Math.max(prevEnd, line.end);
      void i;
    });
    const frag = doc.createDocumentFragment();
    for (const it of this.items) frag.append(it.el);
    this.viewport.append(frag);
    this.srList.replaceChildren(
      ...lines.map((l) => {
        const li = doc.createElement('li');
        li.textContent = l.syllables.length ? l.syllables.map((s) => s.text).join('') : l.text ?? '';
        if (l.translation) {
          const tr = doc.createElement('div');
          tr.className = 'aml-sr-tr';
          tr.textContent = l.translation;
          tr.hidden = !this.opts.showTranslation;
          li.append(tr);
        }
        return li;
      }),
    );
    this.active = -1;
    this.snapNextLayout = !keepPositions;
    this.invalidateLayout();
  }

  private makeItemBase(el: HTMLElement): Pick<Item, 'y' | 'blur' | 'opacity' | 'scale' | 'written' | 'hidden' | 'ch' | 'defer' | 'stale' | 'fresh'> {
    return {
      y: new SpringValue(0),
      blur: new Tween(0, linear),
      opacity: new Tween(INACTIVE_OPACITY, easeOutCubic),
      scale: new Tween(INACTIVE_SCALE, easeOutCubic),
      written: { translate: '', scale: '', filter: '', opacity: '' },
      stale: true,
      fresh: true,
      hidden: el.classList.contains('aml-hidden'),
      ch: emptyChannels(),
      defer: 0,
    };
  }

  private makeInterlude(doc: Document, start: number, nextStart: number): Item {
    const el = doc.createElement('div');
    el.className = 'aml-line aml-interlude';
    const box = doc.createElement('div');
    box.className = 'aml-dots';
    box.style.height = `${DOTS_ROW_EM}em`;
    const dots = [0, 1, 2].map(() => {
      const d = doc.createElement('div');
      d.className = 'aml-dot';
      box.append(d);
      return d;
    });
    el.append(box);
    return {
      kind: 'interlude',
      line: null,
      el,
      start,
      end: nextStart,
      handover: Math.max(start, nextStart - INTERLUDE_LEAD),
      sungFrom: start,
      align: 'start',
      words: [],
      bgWords: [],
      segs: [],
      bgEl: null,
      tr: null,
      dots,
      synced: true,
      height: 0,
      heightWithBg: 0,
      gap: 0,
      top: 0,
      fill: false,
      expanded: false,
      liftDecay: null,
      anims: [],
      ...this.makeItemBase(el),
    };
  }

  private makeLine(doc: Document, line: LyricLine, prev?: Item): Item {
    const el = doc.createElement('div');
    const align = line.align ?? 'start';
    el.className = 'aml-line' + (align === 'end' ? ' aml-end' : '');
    if (line.syllables.some((s) => s.roman && s.roman.trim())) el.classList.add('aml-romanized');
    const rows = doc.createElement('div');
    rows.className = 'aml-rows';
    el.append(rows);
    const synced = line.syllables.length > 0;
    const words = this.buildWords(
      doc,
      rows,
      synced ? line.syllables : tokenize(line.text ?? '').map((text) => ({ text, start: line.start, end: line.start })),
      true,
    );
    // Under the main text, above the background vocals: those appear only while the line is
    // active, and the translation then stays where it is.
    let tr: Translation | null = null;
    if (line.translation) {
      const row = doc.createElement('div');
      row.className = 'aml-tr';
      const t = doc.createElement('div');
      t.className = 'aml-tr-t';
      t.textContent = line.translation;
      row.append(t);
      el.append(row);
      el.classList.add('aml-translated');
      tr = { el: row, t, height: 0, o: Number.NaN, anims: [] };
    }
    let bgEl: HTMLElement | null = null;
    let bgWords: Word[] = [];
    if (line.background?.length) {
      bgEl = doc.createElement('div');
      bgEl.className = 'aml-bg';
      el.append(bgEl);
      bgWords = this.buildWords(doc, bgEl, line.background, false);
    }
    el.setAttribute('aria-hidden', 'true');
    const base = this.makeItemBase(el);
    if (prev) {
      base.fresh = false;
      base.y = prev.y;
      base.blur = prev.blur;
      base.opacity = prev.opacity;
      base.scale = prev.scale;
    }
    return {
      kind: 'line',
      line,
      el,
      start: line.start,
      end: line.end,
      handover: line.end,
      sungFrom: Math.min(line.start, ...[...line.syllables, ...(line.background ?? [])].map((x) => x.start)),
      align,
      words,
      bgWords,
      segs: [...words, ...bgWords].flatMap((w) => w.segments),
      bgEl,
      tr,
      dots: [],
      synced,
      height: 0,
      heightWithBg: 0,
      gap: 0,
      top: 0,
      fill: false,
      expanded: true,
      liftDecay: null,
      anims: [],
      ...base,
    };
  }

  /**
   * Group syllables into words and build their DOM. Whitespace separates
   * words; CJK ideographs and kana are words of their own (lines may break
   * between any two of them); Hangul keeps its spaces like Latin.
   */
  private buildWords(doc: Document, parent: HTMLElement, syllables: LyricSyllable[], lifts: boolean): Word[] {
    const groups: { syls: LyricSyllable[]; spaceBefore: boolean }[] = [];
    let cur: LyricSyllable[] = [];
    let curSpace = false;
    let sawSpace = false;
    const flush = () => {
      if (cur.length) groups.push({ syls: cur, spaceBefore: curSpace });
      cur = [];
    };
    for (const s of syllables) {
      const core = s.text.trim();
      if (/^\s/.test(s.text)) sawSpace = true;
      if (!core) {
        sawSpace = true;
        continue;
      }
      const prev = cur[cur.length - 1];
      if (prev && (sawSpace || IDEO.test(core[0]) || IDEO.test(prev.text[prev.text.length - 1]))) flush();
      if (!cur.length) curSpace = sawSpace && groups.length > 0;
      sawSpace = /\s$/.test(s.text);
      cur.push({ ...s, text: core });
    }
    flush();

    const hasRoman = syllables.some((s) => s.roman && s.roman.trim());
    const words: Word[] = [];
    for (const { syls: g, spaceBefore } of groups) {
      const parts = g.map((s) => s.text);
      const text = parts.join('');
      const w = doc.createElement('span');
      w.className = 'aml-w';
      const segments: Segment[] = [];
      const makeSeg = (str: string, offsets: number[], segLifts: boolean, cls?: string) => {
        const m = doc.createElement('span');
        m.className = 'aml-m' + (cls ? ' ' + cls : '');
        const t = doc.createElement('span');
        t.className = 'aml-t';
        const node = doc.createTextNode(str);
        t.append(node);
        m.append(t);
        segments.push({
          m,
          t,
          text: node,
          offsets,
          times: g.map((s) => [s.start, s.end] as [number, number]),
          stops: [],
          width: 0,
          lifts: segLifts,
          p: Number.NaN,
          lift: Number.NaN,
          anims: [],
        });
        return m;
      };
      const offsets: number[] = [];
      let acc = 0;
      for (const p of parts) {
        offsets.push(acc);
        acc += p.length;
      }
      offsets.push(acc);
      if (hasRoman) {
        w.classList.add('aml-r');
        const romans = g.map((s) => (s.roman ?? '').trim());
        const rOffsets: number[] = [];
        let racc = 0;
        romans.forEach((r, i) => {
          rOffsets.push(racc);
          racc += r.length + (i < romans.length - 1 ? 1 : 0);
        });
        rOffsets.push(racc);
        w.append(makeSeg(text, offsets, lifts, 'aml-main'), makeSeg(romans.join(' '), rOffsets, false, 'aml-roman'));
      } else {
        w.append(makeSeg(text, offsets, lifts));
      }
      if (HANGUL.test(text)) w.classList.add('aml-hangul');
      // Romanized words are spaced by their own margins (see styles).
      if (spaceBefore && !hasRoman) parent.append(doc.createTextNode(' '));
      parent.append(w);
      words.push({ el: w, segments, start: g[0].start, end: g[g.length - 1].end });
    }
    return words;
  }

  /* ------------------------------------------------------------- layout */

  private invalidateLayout = (): void => {
    this.needsLayout = true;
    this.kick();
  };

  /**
   * Re-measure when the view's size, the font size or the anchor changes (all
   * reported by the resize observer). Resize observers run after layout and
   * before paint, so laying the lyrics out right here keeps them in step with
   * their container while it is resized, instead of a frame behind.
   */
  private onResize(): void {
    const r = this.viewport.getBoundingClientRect();
    const p = this.probe.getBoundingClientRect();
    if (r.width === this.width && r.height === this.height && p.width === this.probeW && p.height === this.anchorPx) return;
    this.needsLayout = true;
    if (this.opts.autoFrame && !this.suspended && !this.destroyed && this.items.length) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.renderFrame();
    } else this.kick();
  }

  /**
   * Measure what every line shares (view size, font size, anchor,
   * romanization offset). Line heights and syllable positions are measured
   * lazily, for the lines that can be seen soon (`measureNear`): after a
   * resize or font-size change only about a screenful of lines is laid out,
   * however long the song. The others keep their previous size, scaled with
   * the font, until they come near the view.
   */
  private measure(): void {
    const vp = this.viewport;
    const r = vp.getBoundingClientRect();
    this.width = r.width;
    this.height = r.height;
    const cs = getComputedStyle(vp);
    this.em = parseFloat(cs.fontSize) || 34;
    const p = this.probe.getBoundingClientRect();
    this.probeW = p.width;
    this.anchorPx = p.height;
    // Romanization: put the roman baseline 28.04 pt below the main baseline.
    const romanDy = this.placeRomanRow();
    // The fill ramp has the same absolute width in the main and romanization rows, so pin it in px.
    // These go in their own style sheet, on just the elements that use them: an inherited custom
    // property on the viewport would restyle every element of the lyrics.
    const dyn =
      `.aml-fill .aml-m{--aml-fw:${(FILL_RAMP_EM * this.em).toFixed(3)}px}` + `.aml-r>.aml-roman{--aml-roman-dy:${romanDy.toFixed(3)}px}`;
    if (this.dynStyle.textContent !== dyn) this.dynStyle.textContent = dyn;
    const k = this.em / (this.measuredEm || this.em);
    for (const it of this.items) {
      if (it.kind === 'interlude') {
        this.dropAnims(it.anims);
        it.height = DOTS_ROW_EM * this.em;
        it.heightWithBg = it.height;
        it.gap = DOTS_GAP_EM * this.em;
        continue;
      }
      it.gap = LINE_GAP_EM * this.em;
      if (it.tr) it.tr.height = it.tr.height ? it.tr.height * k : (TRANSLATION_GAP_EM + TRANSLATION_ROW_HEIGHT_EM) * this.em;
      if (it.height) {
        // Estimate until measured: same rows, new font size.
        it.height *= k;
        it.heightWithBg *= k;
      } else {
        it.height = it.heightWithBg =
          (it.el.classList.contains('aml-romanized') ? ROMAN_ROW_HEIGHT_EM : ROW_HEIGHT_EM) * this.em + (it.tr && this.opts.showTranslation ? it.tr.height : 0);
      }
      it.stale = true;
      this.dropLineAnims(it);
    }
    this.measuredEm = this.em;
    this.needsLayout = false;
  }

  /** Font size the current height estimates are based on. */
  private measuredEm = 0;

  /**
   * Measure the stale lines whose resting place is within about a screen of
   * the view when item `anchor` is active, and those that scroll past on the
   * way from item `from` (a seek). Returns whether any was measured.
   */
  private measureNear(anchor: number, from = anchor): boolean {
    if (!this.items.some((it) => it.stale)) return false;
    this.computeTops();
    const H = this.height;
    const lo = Math.min(anchor, from);
    const hi = Math.max(anchor, from);
    const list: Item[] = [];
    this.items.forEach((it, i) => {
      if (!it.stale) return;
      const y = this.targetY(it, anchor);
      if ((y + it.heightWithBg > -H && y < 2 * H) || (i >= lo && i <= hi)) list.push(it);
    });
    if (!list.length) return false;
    this.measureLines(list);
    return true;
  }

  /**
   * Measure line heights and syllable positions of `lines`. All reads come
   * first, with the lines laid out as at rest (untransformed, background
   * vocals expanded), then all writes, so the browser lays them out a couple
   * of times however many there are.
   */
  private measureLines(lines: Item[]): void {
    for (const it of lines) {
      it.el.classList.add('aml-meas');
      if (it.bgEl) it.el.classList.remove('aml-collapsed');
    }
    for (const it of lines) {
      it.heightWithBg = it.el.getBoundingClientRect().height;
      // Background vocals are measured while shown (collapsed they have no width).
      for (const seg of it.segs) this.measureSegment(seg);
      // Hidden translations keep their last height, for when they're turned back on.
      if (it.tr && this.opts.showTranslation) it.tr.height = it.tr.el.getBoundingClientRect().height + TRANSLATION_GAP_EM * this.em;
    }
    for (const it of lines) if (it.bgEl) it.el.classList.add('aml-collapsed');
    for (const it of lines) it.height = it.bgEl ? it.el.getBoundingClientRect().height : it.heightWithBg;
    // Writes.
    for (const it of lines) {
      this.dropLineAnims(it);
      for (const seg of it.segs) seg.m.style.setProperty('--w', `${seg.width.toFixed(3)}px`);
      it.el.classList.remove('aml-meas');
      if (it.bgEl) it.el.classList.toggle('aml-collapsed', !it.fill);
      it.stale = false;
    }
  }

  /**
   * While the reader scrolls by hand, measure stale lines as they come near
   * and move the lines beyond them by however much their size changed.
   */
  private measureWhileScrolling(now: number): void {
    if (!this.items.some((it) => it.stale)) return;
    const before = this.items.map((it) => this.targetY(it, this.active));
    const H = this.height;
    const list = this.items.filter((it) => {
      if (!it.stale) return false;
      const y = it.y.value(now);
      return y + it.heightWithBg > -H && y < 2 * H;
    });
    if (!list.length) return;
    this.measureLines(list);
    this.computeTops();
    this.items.forEach((it, i) => {
      const d = this.targetY(it, this.active) - before[i];
      if (Math.abs(d) > 1e-6) it.y.shift(d, now);
    });
  }

  /** Offset that puts the roman baseline 28.04 pt below the main baseline, in px. */
  private placeRomanRow(): number {
    const doc = this.element.ownerDocument;
    const w = doc.createElement('span');
    w.className = 'aml-w aml-r';
    w.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0';
    const main = doc.createElement('span');
    main.className = 'aml-m aml-main';
    const roman = doc.createElement('span');
    roman.className = 'aml-m aml-roman';
    const probe = () => {
      const p = doc.createElement('span');
      p.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      return p;
    };
    const p1 = probe();
    const p2 = probe();
    main.append('Hg', p1);
    roman.append('Hg', p2);
    w.append(main, roman);
    roman.style.setProperty('--aml-roman-dy', '0px');
    this.viewport.append(w);
    const top = w.getBoundingClientRect().top;
    const b1 = p1.getBoundingClientRect().top - top;
    const b2 = p2.getBoundingClientRect().top - top;
    w.remove();
    const want = b1 + ROMAN_BASELINE_GAP_EM * this.em;
    return want - b2;
  }

  /** Reads only; `measure` writes the results. */
  private measureSegment(s: Segment): void {
    const t = s.t;
    const rect = t.getBoundingClientRect();
    s.width = rect.width;
    const doc = this.element.ownerDocument;
    const range = doc.createRange();
    const len = s.text.length;
    const xAt = (off: number) => {
      if (off >= len) return s.width;
      if (off <= 0) return 0;
      range.setStart(s.text, off);
      range.setEnd(s.text, Math.min(off + 1, len));
      const rr = range.getClientRects()[0] ?? range.getBoundingClientRect();
      return rr.left - rect.left;
    };
    const xs = s.offsets.map((o) => xAt(o));
    xs[xs.length - 1] = s.width;
    s.stops = s.times.map(([t0, t1], i) => ({ t0, t1, x0: xs[i], x1: xs[i + 1] ?? s.width }));
    s.p = Number.NaN;
    s.lift = Number.NaN;
  }

  /** Layout tops of every item, given which items are active/expanded. */
  private computeTops(): void {
    let y = 0;
    for (const it of this.items) {
      it.top = y;
      const h = it.kind === 'interlude' ? (it.expanded ? it.height : 0) : it.fill && it.bgEl ? it.heightWithBg : it.height;
      const gap = it.kind === 'interlude' && !it.expanded ? 0 : it.gap;
      y += h + gap;
    }
  }

  private targetY(it: Item, anchorIdx: number): number {
    const a = this.items[anchorIdx];
    let anchorTop = 0;
    if (a) anchorTop = a.top;
    else if (this.items.length) {
      // Everything has been sung: scroll the last line up as if another followed.
      const last = this.items[this.items.length - 1];
      anchorTop = last.top + (last.kind === 'interlude' ? last.height : last.height) + last.gap;
    }
    return this.anchorPx + it.top - anchorTop + this.manualOffset;
  }

  /* -------------------------------------------------------------- frame */

  private suspended = false;

  /** Stop scheduling frames (e.g. while detached from the document). Playback state is untouched. */
  suspend(): void {
    this.suspended = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.wakeTimer = 0;
  }

  resume(): void {
    if (!this.suspended) return;
    this.suspended = false;
    this.resync();
  }

  private kick = (): void => {
    if (this.destroyed || this.suspended || this.raf || !this.opts.autoFrame) return;
    this.raf = requestAnimationFrame(this.frame);
  };

  private frame = (): void => {
    this.raf = 0;
    this.renderFrame();
  };

  /**
   * Render one frame now. Called automatically unless `autoFrame` is false.
   * Returns true while something is still animating.
   */
  renderFrame(now: number = this.opts.now()): boolean {
    if (this.destroyed) return false;
    if (this.needsLayout) {
      this.measure();
      this.relayout(now, this.snapNextLayout);
      this.snapNextLayout = true;
    }
    const playing = this.clock.isPlaying();
    const rate = this.playbackRate || 1;
    const t = this.clock.time(now) + this.opts.timeOffset;
    this.clockAt = now;
    const idx = this.findActive(t);
    if (idx !== this.active) this.transition(this.active, idx, t, now, playing, rate);
    else this.refreshStates(now, t, idx - 3, idx + 4);
    this.lastT = t;

    if (this.manual && now > this.manualUntil && !this.pointer) this.endManual(now);

    let busy = this.render(t, now);
    busy = this.updateHighlight(now) || busy;
    busy = this.updatePresses(now) || busy;
    if (busy || (playing && !this.waapi)) this.kick();
    else this.sleep(t, now, playing, rate);
    return busy;
  }

  /* ------------------------------------------------- compositor animations */

  private get waapi(): boolean {
    return this.opts.compositor && this.opts.autoFrame && typeof Element !== 'undefined' && 'animate' in Element.prototype;
  }

  /**
   * Line motion runs on the compositor when Web Animations are available, the
   * wall clock is `performance.now()` (the document timeline's clock) and the
   * reader isn't scrolling by hand (which follows the pointer every frame).
   */
  private get motionOnCompositor(): boolean {
    return this.waapi && this.opts.now === defaultNow && !this.manual;
  }

  /**
   * While only compositor animations are running, sleep until the next
   * moment that needs the main thread: the active line's hand-over, a
   * nearby line starting or ending, line motion finishing, or the end of
   * manual scrolling.
   */
  private sleep(t: number, now: number, playing: boolean, rate: number): void {
    let ms = Infinity;
    if (playing) {
      const r = Math.max(rate, 1e-3);
      const lo = Math.max(0, this.active - 2);
      const hi = Math.min(this.items.length, this.active + 4);
      // Wake a few ms before each event; before a line starts, early enough to hand its fill to the compositor.
      const wake = (x: number, lead: number) => {
        if (x <= t + 1e-4) return;
        let w = (x - t) / r - lead;
        if (w <= 0) w = Math.max(0, (x - t) / r - 0.008);
        ms = Math.min(ms, w * 1000);
      };
      for (let i = lo; i < hi; i++) {
        const it = this.items[i];
        wake(it.start, 0.008);
        if (it.fill && this.needsFillAnims(it)) wake(it.sungFrom, FILL_LEAD);
        wake(it.end, 0.008);
        wake(it.handover, 0.008);
      }
    }
    // Wake when line motion has settled (to cull lines that came to rest off screen) and before deferred channels start.
    let motionEnd = 0;
    let defer = Infinity;
    for (const it of this.items) {
      for (const c of CHANS) if (it.ch[c].a && it.ch[c].end > motionEnd) motionEnd = it.ch[c].end;
      if (it.defer) defer = Math.min(defer, it.defer);
    }
    if (motionEnd > now) ms = Math.min(ms, (motionEnd - now) * 1000 + 1);
    if (Number.isFinite(defer)) ms = Math.min(ms, Math.max(0, (defer - now) * 1000));
    if (this.manual) ms = Math.min(ms, Math.max(0, (this.manualUntil - now) * 1000) + 1);
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.wakeTimer = 0;
    if (!Number.isFinite(ms)) return;
    this.wakeTimer = setTimeout(() => {
      this.wakeTimer = 0;
      this.kick();
    }, ms);
  }

  private trackAnim(a: Animation, t0: number): TimedAnim {
    const ta = { a, t0 };
    this.live.add(ta);
    return ta;
  }

  private dropAnims(list: TimedAnim[]): void {
    for (const ta of list) {
      ta.a.cancel();
      this.live.delete(ta);
    }
    list.length = 0;
  }

  /**
   * Whether an active line's media-timed animations still have to be built: its words' (once
   * measured), or for a line without words, its shown translation's.
   */
  private needsFillAnims(it: Item): boolean {
    if (it.segs.length) return !it.segs[0].anims.length && it.segs[0].stops.length > 0;
    return this.opts.showTranslation && !!it.tr && !it.tr.anims.length;
  }

  /** Drop the media-timed animations of a line's words and translation. */
  private dropLineAnims(it: Item): void {
    for (const seg of it.segs) if (seg.anims.length) this.dropAnims(seg.anims);
    if (it.tr?.anims.length) this.dropAnims(it.tr.anims);
  }

  /**
   * Opacity of a line's translation text at media time `t` while the line is
   * active: the unsung level until the line starts, then an ease-out to the
   * active level.
   */
  private trAlpha(it: Item, t: number): number {
    const dur = Math.max(Math.min(TRANSLATION_FADE, it.end - it.start), 1e-3);
    const u = Math.min(1, Math.max(0, (t - it.start) / dur));
    return UNSUNG_ALPHA + (TRANSLATION_ACTIVE_ALPHA - UNSUNG_ALPHA) * easeOutCubic(u);
  }

  /** Align every compositor animation with the clock (after play, pause, seek, rate change, stalls). */
  private resync = (): void => {
    if (this.wakeTimer) {
      clearTimeout(this.wakeTimer);
      this.wakeTimer = 0;
    }
    const now = this.opts.now();
    this.clockAt = now;
    const t = this.clock.time(now) + this.opts.timeOffset;
    const playing = this.clock.isPlaying();
    const rate = this.playbackRate || 1;
    for (const ta of this.live) this.syncAnim(ta, t, playing, rate);
    this.kick();
  };

  /** Wall time (s) at which the media time passed to `syncAnim` was read. */
  private clockAt = 0;

  /**
   * Put a media-timed animation at media time `t` (read at wall time
   * `clockAt`). While playing, the start time is pinned on the document
   * timeline, so the compositor shows exactly the media time of each frame
   * it draws, however late in the frame this code runs.
   */
  private syncAnim(ta: TimedAnim, t: number, playing: boolean, rate: number): void {
    const a = ta.a;
    if (a.playbackRate !== rate) a.playbackRate = rate;
    const ct = (t - ta.t0) * 1000;
    if (playing && this.opts.now === defaultNow) {
      a.startTime = this.clockAt * 1000 - ct / rate;
      return;
    }
    if (playing) {
      if (a.playState !== 'running') a.play();
    } else if (a.playState !== 'paused') a.pause();
    a.currentTime = ct;
  }

  /** Correct compositor animations that drifted from a media element's clock. */
  private checkDrift(): void {
    if (!this.live.size) return;
    const now = this.opts.now();
    const t = this.clock.time(now) + this.opts.timeOffset;
    const rate = this.playbackRate || 1;
    // An animation's current time is taken at the timeline's time (the last frame), not at `now`.
    const tl = this.element.ownerDocument.timeline?.currentTime;
    const lag = this.opts.now === defaultNow && typeof tl === 'number' && this.clock.isPlaying() ? now - tl / 1000 : 0;
    for (const ta of this.live) {
      const ct = ta.a.currentTime;
      if (typeof ct === 'number' && Math.abs(ct / 1000 - (t - lag * rate - ta.t0)) > 0.012) {
        this.resync();
        return;
      }
    }
  }

  /**
   * Word fill (and lift) of an active line as compositor animations.
   *
   * Every animation of the line spans the same interval and holds its value
   * before and after its own word. Animations that start or finish one by one
   * make Chrome service them on the main thread; a shared span keeps the main
   * thread idle while the line is sung.
   */
  private startFillAnims(it: Item, t: number): void {
    if (it.stale) this.measureLines([it]);
    const ramp = FILL_RAMP_EM * this.em;
    const liftPx = this.reducedMotion ? 0 : LIFT_EM * this.em;
    const playing = this.clock.isPlaying();
    const rate = this.playbackRate || 1;
    type FillTrack = { el: HTMLElement; prop: string; fmt: (v: number) => string; digits: number; tr: Track; owner: TimedAnim[] };
    const tracks: FillTrack[] = [];
    this.dropLineAnims(it);
    for (const w of it.words.concat(it.bgWords)) {
      for (const s of w.segments) {
        // Static styles from while paused give way to the animations.
        s.p = Number.NaN;
        s.lift = Number.NaN;
        s.m.style.transform = '';
        s.t.style.transform = '';
        const pts = this.edgeKeyframes(s, ramp);
        if (!pts.length) continue;
        const edge: Track = { times: pts.map((q) => q[0]), values: pts.map((q) => q[1]) };
        const back: Track = { times: edge.times, values: edge.values.map((v) => -v) };
        tracks.push({ el: s.m, prop: 'transform', fmt: (v) => `translate3d(${v}px,0,0)`, digits: 3, tr: edge, owner: s.anims });
        tracks.push({ el: s.t, prop: 'transform', fmt: (v) => `translate3d(${v}px,0,0)`, digits: 3, tr: back, owner: s.anims });
        if (s.lifts && it.synced && liftPx > 0) {
          // The lift is a smoothed ramp: sample it to within 0.002 px.
          const l0 = w.start;
          const l1 = w.end + 6 * LIFT_TAU;
          const lift = sampleTrack(l0, l1, 1 / 240, (x, o, k) => (o[k] = -liftPx * smoothRamp(x, w.start, w.end, LIFT_TAU)), LIFT_TOL);
          tracks.push({ el: s.m, prop: 'translate', fmt: (v) => `0px ${v}px`, digits: 4, tr: lift, owner: s.anims });
        }
      }
    }
    // A hidden translation gets no animation: in a display:none subtree it can't run on the
    // compositor, and Chrome would then service it on the main thread every frame.
    const trn = this.opts.showTranslation ? it.tr : null;
    if (trn) {
      // In the line's shared span like the fills, so it starts and ends with them.
      trn.o = Number.NaN;
      trn.t.style.opacity = '';
      const t0 = it.start;
      const t1 = t0 + Math.max(Math.min(TRANSLATION_FADE, it.end - it.start), 1e-3);
      const op = sampleTrack(t0, t1, 1 / 240, (x, o, k) => (o[k] = this.trAlpha(it, x)), OPACITY_TOL);
      tracks.push({ el: trn.t, prop: 'opacity', fmt: (v) => `${v}`, digits: 4, tr: op, owner: trn.anims });
    }
    if (!tracks.length) return;
    let L0 = Infinity;
    let L1 = -Infinity;
    for (const { tr } of tracks) {
      L0 = Math.min(L0, tr.times[0]);
      L1 = Math.max(L1, tr.times[tr.times.length - 1]);
    }
    L1 = Math.max(L1, L0 + 1e-3);
    for (const f of tracks) {
      const ta = this.trackAnim(animateCurve(f.el, f.prop, f.fmt, f.digits, f.tr, 1, 0, L0, L1, 'both'), L0);
      f.owner.push(ta);
      this.syncAnim(ta, t, playing, rate);
    }
  }

  /** (time, leading-edge px) points of a segment's fill, ending when the ramp has left the word. */
  private edgeKeyframes(s: Segment, ramp: number): [number, number][] {
    const stops = s.stops;
    if (!stops.length) return [];
    const full = s.width + ramp;
    const pts: [number, number][] = [];
    for (const st of stops) {
      pts.push([st.t0, st.x0], [st.t1, st.x1]);
    }
    const last = stops[stops.length - 1];
    const d = last.t1 - last.t0;
    const v = d > 0 ? Math.max((last.x1 - last.x0) / d, 1) : Infinity;
    pts.push([Number.isFinite(v) ? last.t1 + (full - last.x1) / v : last.t1, full]);
    // Keep time non-decreasing (overlapping syllables) and drop duplicates.
    const out: [number, number][] = [];
    for (const [tt, p] of pts) {
      const prev = out[out.length - 1];
      const time = prev ? Math.max(tt, prev[0]) : tt;
      if (prev && time === prev[0] && p === prev[1]) continue;
      out.push([time, p]);
    }
    return out;
  }

  /** Interlude dots as compositor animations sampled over the whole gap. */
  private startDotAnims(it: Item, t: number): void {
    this.dropAnims(it.anims);
    const S = it.start;
    const end = it.handover + DOT_FADE_END_AFTER + 0.02;
    const playing = this.clock.isPlaying();
    const rate = this.playbackRate || 1;
    const cy = DOTS_CENTER_Y_EM * this.em;
    it.dots.forEach((dot, k) => {
      const tr = sampleTrack(S, end, 1 / 120, (x, o, j) => this.dotState(it, x, this.em, k, o, j), DOT_TOL);
      const add = (prop: string, fmt: (v: number) => string, digits: number, d: number) =>
        it.anims.push(this.trackAnim(animateCurve(dot, prop, fmt, digits, tr, 3, d, S, end, 'both'), S));
      add('translate', (v) => `${v}px ${cy.toFixed(3)}px`, 3, 0);
      add('scale', (v) => `${v}`, 5, 1);
      add('opacity', (v) => `${v}`, 4, 2);
    });
    for (const ta of it.anims) this.syncAnim(ta, t, playing, rate);
  }

  /** The active item is the first one that hasn't handed over yet. */
  private findActive(t: number): number {
    const items = this.items;
    let lo = 0;
    let hi = items.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (items[mid].handover <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo; // may equal items.length once everything has been sung
  }

  private styleTargets(it: Item, i: number, active: number, t: number) {
    const singing = it.kind === 'line' && t >= it.start && t < it.end;
    const d = singing ? 0 : i - active;
    const manual = this.manual;
    return {
      blur: manual ? 0 : blurSigmaEm(d) * this.em,
      opacity: d === 0 ? 1 : INACTIVE_OPACITY,
      scale: d === 0 ? 1 : INACTIVE_SCALE,
      fill: it.kind === 'line' && (i === active || singing),
    };
  }

  private transition(from: number, to: number, t: number, now: number, playing: boolean, rate: number): void {
    const items = this.items;
    // When playback crosses a hand-over, start exactly when it happened even if this frame is late.
    let at = now;
    const prev = items[from];
    const continuous =
      playing && to === from + 1 && !!prev && prev.handover >= this.lastT - 1e-6 && prev.handover <= t && t - prev.handover < 0.25;
    if (continuous) at = now - (t - prev.handover) / rate;
    const next = items[to];
    const lead = next ? Math.max(0, (next.start - (continuous ? prev.handover : t)) / rate) : 0;
    const { omega, zeta } = this.reducedMotion ? { omega: (2 * Math.PI) / 0.3, zeta: 1 } : springFor(next?.kind === 'interlude' ? 0 : lead);

    this.active = to;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.kind === 'interlude') it.expanded = i <= to;
    }
    this.measureNear(to, from < 0 ? to : from);
    this.refreshStates(at, t, 0, items.length);
    this.computeTops();

    const first = Math.max(0, Math.min(from < 0 ? to : from, to));
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const delay = this.reducedMotion ? 0 : Math.min(Math.max(i - first, 0), 20) * STAGGER;
      it.y.retarget(now, at + delay, this.targetY(it, to), omega, zeta);
    }
    const it = items[to];
    const lineIndex = it?.line ? this.lyrics.lines.indexOf(it.line) : -1;
    const li = this.srList.children;
    for (let i = 0; i < li.length; i++) {
      if (i === lineIndex) li[i].setAttribute('aria-current', 'true');
      else li[i].removeAttribute('aria-current');
    }
    this.dispatchEvent(new CustomEvent('activechange', { detail: { index: lineIndex, time: t } }));
  }

  /** Start blur/opacity/scale tweens and switch fill mode where the state changed, for items [lo, hi). */
  private refreshStates(at: number, t: number, lo: number, hi: number): void {
    const items = this.items;
    for (let i = Math.max(0, lo); i < Math.min(items.length, hi); i++) {
      const it = items[i];
      const s = this.styleTargets(it, i, this.active, t);
      it.blur.start(at, s.blur, BLUR_DURATION);
      it.opacity.start(at, s.opacity, STATE_DURATION);
      it.scale.start(at, s.scale, STATE_DURATION);
      if (s.fill !== it.fill) this.setFill(it, s.fill, at, t);
    }
  }

  private snapStates(t: number): void {
    this.items.forEach((it, i) => {
      const s = this.styleTargets(it, i, this.active, t);
      it.blur.set(s.blur);
      it.opacity.set(s.opacity);
      it.scale.set(s.scale);
    });
  }

  private setFill(it: Item, on: boolean, at: number, t: number = this.lastT): void {
    it.fill = on;
    it.el.classList.toggle('aml-fill', on);
    if (it.bgEl) it.el.classList.toggle('aml-collapsed', !on);
    const segs = it.segs;
    const liftPx = LIFT_EM * this.em;
    // Current lift of every segment (from the last write, or the model when on the compositor).
    const lifts = segs.map((s) => {
      if (!s.lifts || !it.synced) return 0;
      if (Number.isFinite(s.lift)) return s.lift;
      const w = it.words.concat(it.bgWords).find((ww) => ww.segments.includes(s))!;
      return s.anims.length ? liftPx * smoothRamp(t, w.start, w.end, LIFT_TAU) : 0;
    });
    this.dropLineAnims(it);
    if (it.tr) {
      // Back to plain white with the line at once, like the sung words.
      it.tr.o = Number.NaN;
      it.tr.t.style.opacity = '';
    }
    for (const s of segs) {
      s.p = Number.NaN;
      s.lift = Number.NaN;
      s.m.style.transform = '';
      s.m.style.translate = '';
      s.t.style.transform = '';
    }
    it.liftDecay = null;
    if (on) {
      // Before the line is sung its fill animations would only hold their first frame, which is what
      // the bare styles show anyway; they're created just before it starts (see `render`).
      if (this.waapi && this.clock.isPlaying() && t >= it.sungFrom - FILL_LEAD) this.startFillAnims(it, t);
      return;
    }
    // The sung highlight disappears at once; lifted words settle back down.
    if (!lifts.some((l) => l > 0.01)) return;
    if (this.waapi) {
      segs.forEach((s, i) => {
        if (lifts[i] <= 0.01) return;
        const kf: Keyframe[] = [];
        for (let k = 0; k <= 24; k++) kf.push({ translate: `0px ${(-lifts[i] * Math.exp(-(k / 24) * 5)).toFixed(3)}px`, offset: k / 24 });
        // Wall-clock decay: not tied to media time, so it isn't tracked for resync.
        s.m.animate(kf, { duration: 5 * LIFT_TAU * 1000, easing: 'linear' });
      });
    } else it.liftDecay = { at, from: lifts };
  }

  /** Recompute targets after a resize or lyrics change; positions jump when `snap`. */
  private relayout(now: number, snap: boolean): void {
    const t = this.clock.time(now) + this.opts.timeOffset;
    this.active = this.findActive(t);
    this.measureNear(this.active);
    this.items.forEach((it, i) => {
      if (it.kind === 'interlude') it.expanded = i <= this.active;
      const s = this.styleTargets(it, i, this.active, t);
      if (s.fill !== it.fill) this.setFill(it, s.fill, now, t);
    });
    this.computeTops();
    for (const it of this.items) {
      const y = this.targetY(it, this.active);
      if (snap || it.fresh) it.y.set(y, now);
      else it.y.retarget(now, now, y, springFor(0).omega, springFor(0).zeta);
      it.fresh = false;
    }
    if (snap) this.snapStates(t);
    this.lastT = t;
  }

  /** Write styles for this frame. Returns true while anything is still animating on the main thread. */
  private render(t: number, now: number): boolean {
    let busy = false;
    const H = this.height;
    const em = this.em;
    const comp = this.motionOnCompositor;
    const mediaComp = this.waapi && this.clock.isPlaying();
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      let off: boolean;
      if (comp) {
        off = this.updateMotion(it, t, now);
      } else {
        if (it.ch.y.v || it.ch.s.v || it.ch.o.v || it.ch.b.v) this.cancelMotion(it);
        const y = it.y.value(now);
        const h = it.kind === 'interlude' ? it.height : it.heightWithBg;
        const blur = it.blur.value(now);
        off = y + h + blur * 3 < -H * 0.25 || y - blur * 3 > H * 1.25 || (it.kind === 'interlude' && !this.dotsVisible(it, t));
        if (!it.y.idle(now) || !it.blur.idle(now) || !it.opacity.idle(now) || !it.scale.idle(now)) busy = true;
        if (!off) {
          const scale = it.scale.value(now);
          // Outside fill mode the text is plain white, so scale it to the unsung level.
          const op = it.opacity.value(now) * this.opacityFactor(it);
          this.writeStatic(it, y, scale, blur, op);
        }
      }
      if (off !== it.hidden) {
        it.hidden = off;
        it.el.classList.toggle('aml-hidden', off);
        if (it.kind === 'interlude') {
          if (off) this.dropAnims(it.anims);
          else if (this.waapi) this.startDotAnims(it, t);
        }
      }
      if (off) continue;
      // Fills, lifts and dots follow media time: on the compositor while playing. While paused they
      // stand still, so they're plain styles, written exactly as the per-frame path writes them.
      if (mediaComp) {
        if (it.kind === 'interlude' && !it.anims.length) this.startDotAnims(it, t);
        else if (it.fill && this.needsFillAnims(it) && t >= it.sungFrom - FILL_LEAD) this.startFillAnims(it, t);
        continue;
      }
      if (it.kind === 'interlude') {
        if (it.anims.length) this.dropAnims(it.anims);
        this.renderDots(it, t, em);
      } else if (it.fill) {
        this.dropLineAnims(it);
        this.renderFill(it, t);
      } else if (it.liftDecay) busy = this.renderLiftDecay(it, now) || busy;
    }
    return busy;
  }

  /** Outside fill mode the text is plain white, so lines are dimmed to the unsung level. */
  private opacityFactor(it: Item): number {
    return it.fill || it.kind === 'interlude' ? 1 : UNSUNG_ALPHA;
  }

  /**
   * Lines move with the individual `translate` and `scale` properties, which
   * compose exactly like `transform: translate(…) scale(…)` but can be
   * animated separately (position on a spring, scale on an ease).
   */
  private writeStatic(it: Item, y: number, scale: number, blur: number, op: number): void {
    this.writeChan(it, 'y', y);
    this.writeChan(it, 's', scale);
    this.writeChan(it, 'b', blur);
    this.writeChan(it, 'o', op);
  }

  private writeChan(it: Item, c: Chan, v: number): void {
    const w = it.written;
    const st = it.el.style;
    if (c === 'y') {
      const tr = `0 ${v.toFixed(2)}px`;
      if (w.translate !== tr) st.translate = w.translate = tr;
    } else if (c === 's') {
      const sc = v !== 1 ? v.toFixed(4) : '';
      if (w.scale !== sc) st.scale = w.scale = sc;
    } else if (c === 'b') {
      const fl = v > 0.05 ? `blur(${v.toFixed(2)}px)` : 'none';
      if (w.filter !== fl) st.filter = w.filter = fl;
    } else {
      const op = v.toFixed(3);
      if (w.opacity !== op) st.opacity = w.opacity = op;
    }
  }

  private cancelMotion(it: Item): void {
    for (const c of CHANS) {
      const ch = it.ch[c];
      ch.a?.cancel();
      ch.a = null;
      ch.v = '';
      ch.end = 0;
      ch.pendingAt = -Infinity;
    }
    it.defer = 0;
  }

  /**
   * Compositor path for a line's own motion. When one of its trajectories
   * changes, sample it from now until it settles and hand the curve to the
   * compositor, timed on the document timeline (whose clock is
   * `performance.now()`, the renderer's default wall clock). Inline styles
   * hold the values the line comes to rest at, so nothing changes when an
   * animation ends.
   *
   * A spring that starts later (the 50 ms stagger down the list) is built
   * shortly before it starts: until then the line keeps doing what is already
   * on screen, which spreads the work of a transition over several frames.
   * Returns whether the line is off screen.
   */
  private updateMotion(it: Item, t: number, now: number): boolean {
    const fill = this.opacityFactor(it);
    const ver: Record<Chan, string> = {
      y: `${it.y.version}`,
      s: `${it.scale.version}`,
      o: `${it.opacity.version}:${fill}`,
      b: `${it.blur.version}`,
    };
    const ch = it.ch;
    const dotsOff = it.kind === 'interlude' && !this.dotsVisible(it, t);
    let stale = dotsOff !== (it.hidden && it.kind === 'interlude') || (it.defer > 0 && now >= it.defer);
    for (const c of CHANS) if (ch[c].v !== ver[c] || (ch[c].a && now >= ch[c].end)) stale = true;
    if (!stale) return it.hidden;

    // Off screen for the whole trajectory? (Conservative spring envelope.)
    const H = this.height;
    const h = it.kind === 'interlude' ? it.height : it.heightWithBg;
    const [ylo, yhi] = it.y.bounds(now);
    const blurMax = it.blur.bounds(now)[1];
    if (dotsOff || yhi + h + blurMax * 3 < -H * 0.25 || ylo - blurMax * 3 > H * 1.25) {
      this.cancelMotion(it);
      return true;
    }
    const shown = !it.hidden;
    it.defer = 0;
    const step = 1 / 480;
    const el = it.el;
    for (const c of CHANS) {
      const cur = ch[c];
      if (cur.v === ver[c]) {
        if (cur.a && now >= cur.end) {
          cur.a.cancel();
          cur.a = null;
        }
        continue;
      }
      let end: number;
      let target: number;
      let curve: () => Animation;
      if (c === 'y') {
        const startAt = it.y.pendingAt(now);
        // What's on screen follows the current segment until the new one starts: build it just before then.
        if (shown && cur.v && cur.pendingAt <= now && startAt > now + MOTION_LEAD) {
          it.defer = it.defer ? Math.min(it.defer, startAt - MOTION_LEAD) : startAt - MOTION_LEAD;
          continue;
        }
        cur.pendingAt = startAt;
        end = it.y.settleTime(now);
        target = it.y.target;
        curve = () => {
          const y = it.y.trajectory(now);
          const tr = sampleTrack(now, end, step, (x, o, k) => (o[k] = y(x)), Y_TOL);
          tr.values[tr.values.length - 1] = target;
          return animateCurve(el, 'translate', (v) => `0 ${v}px`, 3, tr, 1, 0, now, end, 'backwards');
        };
      } else {
        const tw = c === 's' ? it.scale : c === 'o' ? it.opacity : it.blur;
        const k = c === 'o' ? fill : 1;
        end = tw.end;
        target = tw.target * k;
        curve = () => {
          const tr = sampleTrack(now, end, step, (x, o, j) => (o[j] = tw.value(x) * k), c === 's' ? SCALE_TOL : c === 'o' ? OPACITY_TOL : BLUR_TOL);
          if (c === 's') return animateCurve(el, 'scale', (v) => `${v}`, 5, tr, 1, 0, now, end, 'backwards');
          if (c === 'o') return animateCurve(el, 'opacity', (v) => `${v}`, 4, tr, 1, 0, now, end, 'backwards');
          // Blur is linear in time, so this is two keyframes. (Chrome runs filter animations on the main thread.)
          return animateCurve(el, 'filter', (v) => `blur(${v}px)`, 3, tr, 1, 0, now, end, 'backwards');
        };
      }
      cur.a?.cancel();
      cur.a = null;
      cur.v = ver[c];
      this.writeChan(it, c, target);
      if (end > now + 1e-3) {
        const a = curve();
        // The frame is drawn at the document timeline's time, which is earlier than `now`, so
        // the animation hasn't started yet in that frame. Its backwards fill holds the value at
        // `now` there; without it the inline target shows through and the line jumps to where
        // it comes to rest for one frame.
        a.startTime = now * 1000;
        cur.a = a;
        cur.end = end;
      }
    }
    return false;
  }

  /** Fill and lift depend only on media time, so they need no frames while paused. */
  private renderFill(it: Item, t: number): void {
    if (it.stale) this.measureLines([it]);
    const ramp = FILL_RAMP_EM * this.em;
    const liftPx = this.reducedMotion ? 0 : LIFT_EM * this.em;
    for (const w of it.words.concat(it.bgWords)) {
      for (const s of w.segments) {
        const p = this.leadingEdge(s, t, ramp);
        const lift = s.lifts && it.synced ? liftPx * smoothRamp(t, w.start, w.end, LIFT_TAU) : 0;
        if (Math.abs(p - s.p) < 0.01 && Math.abs(lift - s.lift) < 0.005) continue;
        s.p = p;
        s.lift = lift;
        s.m.style.transform = `translate3d(${p.toFixed(2)}px,${(-lift).toFixed(2)}px,0)`;
        s.t.style.transform = `translate3d(${(-p).toFixed(2)}px,0,0)`;
      }
    }
    const tr = this.opts.showTranslation ? it.tr : null;
    if (tr) {
      const o = this.trAlpha(it, t);
      if (!(Math.abs(o - tr.o) < 1 / 2048)) {
        tr.o = o;
        tr.t.style.opacity = o.toFixed(4);
      }
    }
  }

  /** Position of the fill's leading edge inside a segment, in px. */
  private leadingEdge(s: Segment, t: number, ramp: number): number {
    const stops = s.stops;
    if (!stops.length) return 0;
    const full = s.width + ramp;
    if (t <= stops[0].t0) return 0;
    for (let k = 0; k < stops.length; k++) {
      const st = stops[k];
      if (t < st.t0) return stops[k - 1].x1;
      if (t <= st.t1) {
        const d = st.t1 - st.t0;
        return d > 0 ? st.x0 + ((st.x1 - st.x0) * (t - st.t0)) / d : st.x1;
      }
    }
    // After the last syllable the edge keeps its speed until the ramp has passed.
    const last = stops[stops.length - 1];
    const d = last.t1 - last.t0;
    const v = d > 0 ? Math.max((last.x1 - last.x0) / d, 1) : Infinity;
    return Math.min(full, last.x1 + v * (t - last.t1));
  }

  private renderLiftDecay(it: Item, now: number): boolean {
    const dec = it.liftDecay!;
    const k = Math.exp(-(now - dec.at) / LIFT_TAU);
    it.segs.forEach((s, i) => {
      const l = dec.from[i] * k;
      s.m.style.transform = l > 0.01 ? `translate3d(0,${(-l).toFixed(2)}px,0)` : '';
    });
    if (k * Math.max(...dec.from) < 0.01) {
      it.liftDecay = null;
      return false;
    }
    return true;
  }

  /* --------------------------------------------------------- interlude */

  private dotsVisible(it: Item, t: number): boolean {
    return it.expanded && t >= it.start - 0.5 && t < it.handover + DOT_FADE_END_AFTER + 0.03;
  }

  private renderDots(it: Item, t: number, em: number): void {
    const o = this.dotBuf;
    const cy = DOTS_CENTER_Y_EM * em;
    it.dots.forEach((dot, k) => {
      this.dotState(it, t, em, k, o, 0);
      dot.style.translate = `${o[0].toFixed(2)}px ${cy.toFixed(2)}px`;
      dot.style.scale = o[1].toFixed(4);
      dot.style.opacity = o[2].toFixed(3);
    });
  }

  private dotBuf = new Float64Array(3);

  /** Centre x (px), scale and opacity of dot `k` at media time `t`, written to `out[o…o+2]`. */
  private dotState(it: Item, t: number, em: number, k: number, out: Float64Array, o: number): void {
    const S = it.start;
    const Ts = it.handover;
    const swellStart = Ts - DOT_SWELL_START;
    // Breathing: small at the start, one cycle every 4.3 s.
    const breath = (time: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (time - S)) / DOT_BREATH_PERIOD);
    let b = breath(t);
    if (t >= swellStart) {
      const b0 = breath(swellStart);
      const u = Math.min(1, (t - swellStart) / (DOT_SWELL_START - DOT_SWELL_END));
      b = b0 + (1 - b0) * easeInOutSine(u);
    }
    let size = 1;
    let alpha = 1;
    if (t >= Ts - DOT_EXIT_START) {
      const e = Math.min(1, (t - (Ts - DOT_EXIT_START)) / DOT_EXIT_START);
      size = 1 - (1 - DOT_EXIT_SCALE) * e ** DOT_EXIT_POWER;
      alpha = 1 - Math.min(1, Math.max(0, (t - (Ts - DOT_FADE_START)) / (DOT_FADE_START + DOT_FADE_END_AFTER)));
    }
    if (t < S) alpha = 0;
    // One scale drives both diameter and spacing; spacing contracts 0.8× as much (breathing and exit alike).
    const sMin = DOT_DIAMETER_MIN_EM / DOT_DIAMETER_MAX_EM;
    const kk = (1 - DOT_SPACING_MIN_EM / DOT_SPACING_MAX_EM) / (1 - sMin);
    const sc = (sMin + (1 - sMin) * b) * size;
    const spacing = DOT_SPACING_MAX_EM * em * (1 - kk * (1 - sc));
    const cx = DOTS_CENTER_X_EM * em;
    const fillStart = S + Math.min(DOT_FILL_DELAY, DOT_FILL_DELAY_MAX_RATIO * (Ts - S));
    const fillEnd = Math.max(fillStart + 0.01, Ts - DOT_FILL_END_BEFORE);
    const third = (fillEnd - fillStart) / 3;
    const f = Math.min(1, Math.max(0, (t - (fillStart + k * third)) / third));
    out[o] = cx + (k - 1) * spacing;
    out[o + 1] = sc;
    out[o + 2] = (DOT_DIM_ALPHA + (1 - DOT_DIM_ALPHA) * f) * alpha;
  }

  /* -------------------------------------------------------- interaction */

  private itemAt(clientY: number): Item | null {
    const top = this.viewport.getBoundingClientRect().top;
    const y = clientY - top;
    const now = this.opts.now();
    let best: Item | null = null;
    for (const it of this.items) {
      if (it.hidden || (it.kind === 'interlude' && !it.expanded)) continue;
      const iy = it.y.value(now);
      const h = it.kind === 'interlude' ? it.height : it.fill && it.bgEl ? it.heightWithBg : it.height;
      const pad = HIGHLIGHT_PAD_Y_EM * this.em;
      if (y >= iy - pad && y <= iy + h + pad) best = it;
    }
    return best;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const item = this.itemAt(e.clientY);
    this.pointer = { id: e.pointerId, y0: e.clientY, off0: this.manualOffset, moved: false, item };
    if (item) {
      this.highlightState = { item, pressed: true, releasedAt: 0 };
      this.pressLine(item, this.opts.now());
    }
    this.kick();
  };

  private onPointerMove = (e: PointerEvent): void => {
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    const dy = e.clientY - p.y0;
    if (!p.moved && Math.abs(dy) > 6 && e.pointerType !== 'mouse') {
      p.moved = true;
      this.viewport.setPointerCapture(e.pointerId);
      if (this.highlightState) this.highlightState = { ...this.highlightState, pressed: false, releasedAt: this.opts.now() };
      if (p.item) this.releaseLine(p.item, this.opts.now());
      this.beginManual();
    }
    if (p.moved) this.scrollManual(p.off0 + dy - this.manualOffset);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    this.pointer = null;
    const now = this.opts.now();
    if (this.highlightState?.pressed) this.highlightState = { ...this.highlightState, pressed: false, releasedAt: now };
    if (p.item) this.releaseLine(p.item, now);
    if (!p.moved && p.item && e.type === 'pointerup') {
      const it = p.item;
      const time = it.start;
      const detail: LineClickDetail = { index: it.line ? this.lyrics.lines.indexOf(it.line) : -1, line: it.line, time };
      const ev = new CustomEvent('lineclick', { detail, cancelable: true });
      this.dispatchEvent(ev);
      if (!ev.defaultPrevented && this.opts.seekOnClick) {
        this.endManual(now);
        this.seek(time);
      }
    }
    this.manualUntil = now + this.opts.manualScrollIdle;
    this.kick();
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.items.length) return;
    e.preventDefault();
    this.beginManual();
    const dy = e.deltaMode === 1 ? e.deltaY * this.em : e.deltaMode === 2 ? e.deltaY * this.height : e.deltaY;
    this.scrollManual(-dy);
  };

  private beginManual(): void {
    const now = this.opts.now();
    this.manualUntil = now + this.opts.manualScrollIdle;
    if (this.manual) return;
    this.manual = true;
    // Like the phone: blur clears while the reader browses.
    for (const it of this.items) it.blur.start(now, 0, BLUR_DURATION);
    this.kick();
  }

  private scrollManual(dy: number): void {
    const now = this.opts.now();
    const items = this.items;
    if (!items.length) return;
    const anchorTop = items[Math.min(this.active, items.length - 1)]?.top ?? 0;
    const last = items[items.length - 1];
    const min = -(last.top - anchorTop);
    const max = anchorTop;
    const next = Math.min(max, Math.max(min, this.manualOffset + dy));
    const d = next - this.manualOffset;
    this.manualOffset = next;
    for (const it of items) it.y.shift(d, now);
    this.measureWhileScrolling(now);
    this.manualUntil = now + this.opts.manualScrollIdle;
    this.kick();
  }

  private endManual(now: number): void {
    if (!this.manual) return;
    this.manual = false;
    this.manualOffset = 0;
    const t = this.clock.time(now) + this.opts.timeOffset;
    const { omega, zeta } = springFor(0.8);
    this.items.forEach((it, i) => {
      it.y.retarget(now, now, this.targetY(it, this.active), omega, zeta);
      it.blur.start(now, this.styleTargets(it, i, this.active, t).blur, BLUR_DURATION);
    });
    this.kick();
  }

  private updateHighlight(now: number): boolean {
    const h = this.highlightState;
    const el = this.highlight;
    if (!h) {
      if (el.style.opacity !== '0') el.style.opacity = '0';
      return false;
    }
    const it = h.item;
    const pad = HIGHLIGHT_PAD_Y_EM * this.em;
    const height = (it.kind === 'interlude' ? it.height : it.fill && it.bgEl ? it.heightWithBg : it.height) + 2 * pad;
    const y = it.y.value(now) - pad;
    el.style.height = `${height.toFixed(2)}px`;
    el.style.transform = `translate3d(0,${y.toFixed(2)}px,0)`;
    let a = 1;
    if (!h.pressed) a = Math.max(0, 1 - (now - h.releasedAt) / HIGHLIGHT_FADE);
    el.style.opacity = a.toFixed(3);
    if (!h.pressed && a <= 0) {
      this.highlightState = null;
      return false;
    }
    return true;
  }

  /** Sink a pressed line under the highlight, as the controls' glyphs sink. */
  private pressLine(it: Item, now: number): void {
    if (this.reducedMotion) return;
    let p = this.presses.get(it);
    if (!p) this.presses.set(it, (p = { s: new SpringValue(1), at: now }));
    p.at = now;
    p.s.retarget(now, now, LINE_PRESSED_SCALE, LINE_PRESS_OMEGA, LINE_PRESS_ZETA);
  }

  private releaseLine(it: Item, now: number): void {
    const p = this.presses.get(it);
    if (!p || p.s.target === 1) return;
    p.s.retarget(now, Math.max(now, p.at + LINE_PRESS_MIN_HOLD), 1, LINE_PRESS_OMEGA, LINE_PRESS_ZETA);
  }

  /**
   * The press scale is a `transform`, applied after the line's own `translate`
   * and `scale` (which may run on the compositor) about the same origin, so the
   * two sizes multiply without touching the line's motion.
   */
  private updatePresses(now: number): boolean {
    let busy = false;
    for (const [it, p] of this.presses) {
      const idle = p.s.idle(now, PRESS_TOL);
      const done = p.s.target === 1 && idle;
      if (done || !this.items.includes(it)) {
        it.el.style.transform = '';
        this.presses.delete(it);
        continue;
      }
      it.el.style.transform = `scale(${p.s.value(now).toFixed(4)})`;
      if (!idle) busy = true;
    }
    return busy;
  }
}
