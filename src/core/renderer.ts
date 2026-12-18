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
  MANUAL_SCROLL_IDLE,
  ROMAN_BASELINE_GAP_EM,
  STAGGER,
  STATE_DURATION,
  UNSUNG_ALPHA,
  blurSigmaEm,
  springFor,
} from './constants.js';
import { normalizeLyrics } from './parse.js';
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
   * Run word fills, lifts and the interlude dots as Web Animations on the
   * compositor (GPU), so the main thread sleeps between line changes.
   * Default true. Falls back to per-frame updates when false or unsupported.
   */
  compositor?: boolean;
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

interface Item {
  kind: 'line' | 'interlude';
  line: LyricLine | null;
  el: HTMLElement;
  start: number;
  end: number;
  /** Media time at which this item stops being the active one. */
  handover: number;
  align: 'start' | 'end';
  words: Word[];
  bgWords: Word[];
  /** All segments of `words` and `bgWords`, in order. */
  segs: Segment[];
  bgEl: HTMLElement | null;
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
  written: { transform: string; filter: string; opacity: string };
}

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
 * Every frame it reads the clock once and writes only transforms, opacity
 * and filter values, which the browser composites on the GPU without layout
 * or paint. The loop stops when nothing moves and playback is paused.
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
  private manualOffset = 0;
  private manualUntil = -1;
  private manual = false;
  private highlightState: { item: Item; pressed: boolean; releasedAt: number } | null = null;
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
    };
    const doc = (container as Node).ownerDocument ?? document;
    this.element = doc.createElement('div');
    this.element.className = 'aml-root';
    this.element.style.cssText = 'position:relative;width:100%;height:100%;';
    const style = doc.createElement('style');
    style.textContent = STYLES;
    this.viewport = doc.createElement('div');
    this.viewport.className = 'aml-viewport';
    this.viewport.setAttribute('part', 'viewport');
    this.highlight = doc.createElement('div');
    this.highlight.className = 'aml-highlight';
    this.srList = doc.createElement('ol');
    this.srList.className = 'aml-sr';
    this.srList.setAttribute('aria-label', 'Lyrics');
    this.viewport.append(this.highlight);
    this.element.append(style, this.viewport, this.srList);
    const mq = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq) {
      this.reducedMotion = mq.matches;
      mq.addEventListener?.('change', (e) => (this.reducedMotion = e.matches));
    }
    container.appendChild(this.element);

    this.resizeObs = new ResizeObserver(() => this.onResize());
    this.resizeObs.observe(this.viewport);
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
    Object.assign(this.opts, Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)));
    if (rebuild) this.build();
    this.kick();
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
        return li;
      }),
    );
    this.active = -1;
    this.snapNextLayout = !keepPositions;
    this.invalidateLayout();
  }

  private makeItemBase(el: HTMLElement): Pick<Item, 'y' | 'blur' | 'opacity' | 'scale' | 'written' | 'hidden'> {
    return {
      y: new SpringValue(0),
      blur: new Tween(0, linear),
      opacity: new Tween(INACTIVE_OPACITY, easeOutCubic),
      scale: new Tween(INACTIVE_SCALE, easeOutCubic),
      written: { transform: '', filter: '', opacity: '' },
      hidden: el.classList.contains('aml-hidden'),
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
      align: 'start',
      words: [],
      bgWords: [],
      segs: [],
      bgEl: null,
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
      align,
      words,
      bgWords,
      segs: [...words, ...bgWords].flatMap((w) => w.segments),
      bgEl,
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

  private onResize(): void {
    const r = this.viewport.getBoundingClientRect();
    if (r.width !== this.width || r.height !== this.height) this.invalidateLayout();
  }

  private measure(): void {
    const vp = this.viewport;
    const r = vp.getBoundingClientRect();
    this.width = r.width;
    this.height = r.height;
    const cs = getComputedStyle(vp);
    this.em = parseFloat(cs.fontSize) || 34;
    const anchorProbe = this.element.ownerDocument.createElement('div');
    anchorProbe.style.cssText = 'position:absolute;top:0;left:0;height:var(--aml-anchor);width:0;visibility:hidden';
    vp.append(anchorProbe);
    this.anchorPx = anchorProbe.getBoundingClientRect().height;
    anchorProbe.remove();

    // The fill ramp has the same absolute width in the main and romanization rows, so pin it in px.
    vp.style.setProperty('--aml-fw', `${(FILL_RAMP_EM * this.em).toFixed(3)}px`);
    vp.classList.add('aml-measuring');
    // Romanization: put the roman baseline 26.43 pt below the main baseline.
    this.placeRomanRow();
    for (const it of this.items) {
      if (it.kind === 'interlude') {
        this.dropAnims(it.anims);
        it.height = DOTS_ROW_EM * this.em;
        it.heightWithBg = it.height;
        it.gap = DOTS_GAP_EM * this.em;
        continue;
      }
      if (it.bgEl) it.el.classList.remove('aml-collapsed');
      it.heightWithBg = it.el.getBoundingClientRect().height;
      if (it.bgEl) {
        it.el.classList.add('aml-collapsed');
        it.height = it.el.getBoundingClientRect().height;
      } else it.height = it.heightWithBg;
      it.gap = LINE_GAP_EM * this.em;
      for (const seg of it.segs) this.measureSegment(seg);
    }
    vp.classList.remove('aml-measuring');
    for (const it of this.items) if (it.bgEl) it.el.classList.toggle('aml-collapsed', !it.fill);
    this.needsLayout = false;
  }

  private placeRomanRow(): void {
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
    this.viewport.style.setProperty('--aml-roman-dy', '0px');
    this.viewport.append(w);
    const top = w.getBoundingClientRect().top;
    const b1 = p1.getBoundingClientRect().top - top;
    const b2 = p2.getBoundingClientRect().top - top;
    w.remove();
    const want = b1 + ROMAN_BASELINE_GAP_EM * this.em;
    this.viewport.style.setProperty('--aml-roman-dy', `${(want - b2).toFixed(3)}px`);
  }

  private measureSegment(s: Segment): void {
    this.dropAnims(s.anims);
    const t = s.t;
    const rect = t.getBoundingClientRect();
    s.width = rect.width;
    s.m.style.setProperty('--w', `${s.width.toFixed(3)}px`);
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
    const idx = this.findActive(t);
    if (idx !== this.active) this.transition(this.active, idx, t, now, playing, rate);
    else this.refreshStates(now, t, idx - 3, idx + 4);
    this.lastT = t;

    if (this.manual && now > this.manualUntil && !this.pointer) this.endManual(now);

    let busy = this.render(t, now);
    busy = this.updateHighlight(now) || busy;
    if (busy || this.manual || (playing && !this.waapi)) this.kick();
    else if (playing) this.sleepUntilNextEvent(t, rate);
    return busy;
  }

  /* ------------------------------------------------- compositor animations */

  private get waapi(): boolean {
    return this.opts.compositor && this.opts.autoFrame && typeof Element !== 'undefined' && 'animate' in Element.prototype;
  }

  /**
   * While only compositor animations are running, sleep until the next
   * moment that needs the main thread: the active line's hand-over or a
   * nearby line starting or ending.
   */
  private sleepUntilNextEvent(t: number, rate: number): void {
    let next = Infinity;
    const lo = Math.max(0, this.active - 2);
    const hi = Math.min(this.items.length, this.active + 4);
    for (let i = lo; i < hi; i++) {
      const it = this.items[i];
      for (const x of [it.start, it.end, it.handover]) if (x > t + 1e-4 && x < next) next = x;
    }
    if (!Number.isFinite(next)) return;
    const ms = Math.max(0, ((next - t) / Math.max(rate, 1e-3)) * 1000 - 8);
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.wakeTimer = setTimeout(() => {
      this.wakeTimer = 0;
      this.kick();
    }, ms);
  }

  private trackAnim(el: Element, keyframes: Keyframe[], durationMs: number, t0: number): TimedAnim {
    const a = el.animate(keyframes, { duration: Math.max(1, durationMs), fill: 'both', easing: 'linear' });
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

  /** Align every compositor animation with the clock (after play, pause, seek, rate change, stalls). */
  private resync = (): void => {
    if (this.wakeTimer) {
      clearTimeout(this.wakeTimer);
      this.wakeTimer = 0;
    }
    const t = this.clock.time(this.opts.now()) + this.opts.timeOffset;
    const playing = this.clock.isPlaying();
    const rate = this.playbackRate || 1;
    for (const ta of this.live) this.syncAnim(ta, t, playing, rate);
    this.kick();
  };

  private syncAnim(ta: TimedAnim, t: number, playing: boolean, rate: number): void {
    const a = ta.a;
    if (a.playbackRate !== rate) a.playbackRate = rate;
    if (playing) {
      if (a.playState !== 'running') a.play();
    } else if (a.playState !== 'paused') a.pause();
    a.currentTime = (t - ta.t0) * 1000;
  }

  /** Correct compositor animations that drifted from a media element's clock. */
  private checkDrift(): void {
    if (!this.live.size) return;
    const t = this.clock.time(this.opts.now()) + this.opts.timeOffset;
    for (const ta of this.live) {
      const ct = ta.a.currentTime;
      if (typeof ct === 'number' && Math.abs(ct / 1000 - (t - ta.t0)) > 0.012) {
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
    const ramp = FILL_RAMP_EM * this.em;
    const liftPx = this.reducedMotion ? 0 : LIFT_EM * this.em;
    const playing = this.clock.isPlaying();
    const rate = this.playbackRate || 1;
    type Track = { el: HTMLElement; prop: 'transform' | 'translate'; pts: [number, string][]; seg: Segment };
    const tracks: Track[] = [];
    for (const w of it.words.concat(it.bgWords)) {
      for (const s of w.segments) {
        this.dropAnims(s.anims);
        const pts = this.edgeKeyframes(s, ramp);
        if (!pts.length) continue;
        tracks.push({ el: s.m, prop: 'transform', seg: s, pts: pts.map(([tt, p]) => [tt, `translate3d(${p.toFixed(2)}px,0,0)`]) });
        tracks.push({ el: s.t, prop: 'transform', seg: s, pts: pts.map(([tt, p]) => [tt, `translate3d(${(-p).toFixed(2)}px,0,0)`]) });
        if (s.lifts && it.synced) {
          // The lift is a smoothed ramp; sample it at 30 Hz.
          const l0 = w.start;
          const l1 = w.end + 6 * LIFT_TAU;
          const n = Math.max(8, Math.ceil((l1 - l0) * 30));
          const lp: [number, string][] = [];
          for (let k = 0; k <= n; k++) {
            const tt = l0 + ((l1 - l0) * k) / n;
            lp.push([tt, `0px ${(-liftPx * smoothRamp(tt, w.start, w.end, LIFT_TAU)).toFixed(3)}px`]);
          }
          tracks.push({ el: s.m, prop: 'translate', seg: s, pts: lp });
        }
      }
    }
    if (!tracks.length) return;
    const L0 = Math.min(...tracks.map((tr) => tr.pts[0][0]));
    const L1 = Math.max(L0 + 1e-3, ...tracks.map((tr) => tr.pts[tr.pts.length - 1][0]));
    const span = L1 - L0;
    for (const tr of tracks) {
      const kf: Keyframe[] = [];
      const first = tr.pts[0];
      const last = tr.pts[tr.pts.length - 1];
      if (first[0] > L0) kf.push({ [tr.prop]: first[1], offset: 0 });
      for (const [tt, v] of tr.pts) kf.push({ [tr.prop]: v, offset: Math.min(1, Math.max(0, (tt - L0) / span)) });
      if (last[0] < L1) kf.push({ [tr.prop]: last[1], offset: 1 });
      const ta = this.trackAnim(tr.el, kf, span * 1000, L0);
      tr.seg.anims.push(ta);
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
    const times: number[] = [];
    // 20 Hz while breathing, 120 Hz for the exit.
    const exitFrom = it.handover - DOT_SWELL_START - 0.1;
    for (let x = S; x < Math.min(exitFrom, end); x += 1 / 20) times.push(x);
    for (let x = Math.max(S, exitFrom); x < end; x += 1 / 120) times.push(x);
    times.push(end);
    const frames = it.dots.map(() => [] as Keyframe[]);
    const span = Math.max(end - S, 1e-3);
    for (const x of times) {
      const st = this.dotState(it, x, this.em);
      st.forEach((d, k) => frames[k].push({ transform: d.transform, opacity: d.opacity, offset: Math.min(1, (x - S) / span) }));
    }
    it.dots.forEach((dot, k) => it.anims.push(this.trackAnim(dot, frames[k], span * 1000, S)));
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
    for (const s of segs) {
      this.dropAnims(s.anims);
      s.p = Number.NaN;
      s.lift = Number.NaN;
      s.m.style.transform = '';
      s.m.style.translate = '';
      s.t.style.transform = '';
    }
    it.liftDecay = null;
    if (on) {
      if (this.waapi) this.startFillAnims(it, t);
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
    this.items.forEach((it, i) => {
      if (it.kind === 'interlude') it.expanded = i <= this.active;
      const s = this.styleTargets(it, i, this.active, t);
      if (s.fill !== it.fill) this.setFill(it, s.fill, now, t);
    });
    this.computeTops();
    for (const it of this.items) {
      const y = this.targetY(it, this.active);
      if (snap) it.y.set(y, now);
      else it.y.retarget(now, now, y, springFor(0).omega, springFor(0).zeta);
    }
    if (snap) this.snapStates(t);
    this.lastT = t;
  }

  /** Write styles for this frame. Returns true while anything is still animating. */
  private render(t: number, now: number): boolean {
    let busy = false;
    const H = this.height;
    const em = this.em;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      const y = it.y.value(now);
      const h = it.kind === 'interlude' ? it.height : it.heightWithBg;
      const blur = it.blur.value(now);
      const off = y + h + blur * 3 < -H * 0.25 || y - blur * 3 > H * 1.25 || (it.kind === 'interlude' && !this.dotsVisible(it, t));
      if (!it.y.idle(now) || !it.blur.idle(now) || !it.opacity.idle(now) || !it.scale.idle(now)) busy = true;
      if (off !== it.hidden) {
        it.hidden = off;
        it.el.classList.toggle('aml-hidden', off);
        if (it.kind === 'interlude') {
          if (off) this.dropAnims(it.anims);
          else if (this.waapi) this.startDotAnims(it, t);
        }
      }
      if (off) continue;
      const scale = it.scale.value(now);
      // Outside fill mode the text is plain white, so scale it to the unsung level.
      const op = it.opacity.value(now) * (it.fill || it.kind === 'interlude' ? 1 : UNSUNG_ALPHA);
      const tr = `translate3d(0,${y.toFixed(2)}px,0)${scale !== 1 ? ` scale(${scale.toFixed(4)})` : ''}`;
      const fl = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : 'none';
      const opS = op.toFixed(3);
      const w = it.written;
      if (w.transform !== tr) it.el.style.transform = w.transform = tr;
      if (w.filter !== fl) it.el.style.filter = w.filter = fl;
      if (w.opacity !== opS) it.el.style.opacity = w.opacity = opS;
      if (this.waapi) {
        if (it.kind === 'interlude' && !it.anims.length) this.startDotAnims(it, t);
        else if (it.fill && it.segs.length && !it.segs[0].anims.length && it.segs[0].stops.length) this.startFillAnims(it, t);
        continue;
      }
      if (it.kind === 'interlude') this.renderDots(it, t, em);
      else if (it.fill) this.renderFill(it, t);
      else if (it.liftDecay) busy = this.renderLiftDecay(it, now) || busy;
    }
    return busy;
  }

  /** Fill and lift depend only on media time, so they need no frames while paused. */
  private renderFill(it: Item, t: number): void {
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
    this.dotState(it, t, em).forEach((d, k) => {
      const dot = it.dots[k];
      dot.style.transform = d.transform;
      dot.style.opacity = d.opacity;
    });
  }

  /** Transform and opacity of each dot at media time `t`. */
  private dotState(it: Item, t: number, em: number): { transform: string; opacity: string }[] {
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
    const k = (1 - DOT_SPACING_MIN_EM / DOT_SPACING_MAX_EM) / (1 - sMin);
    const sc = (sMin + (1 - sMin) * b) * size;
    const diameterScale = sc;
    const spacing = DOT_SPACING_MAX_EM * em * (1 - k * (1 - sc));
    const cx = DOTS_CENTER_X_EM * em;
    const cy = DOTS_CENTER_Y_EM * em;
    const fillStart = S + Math.min(DOT_FILL_DELAY, DOT_FILL_DELAY_MAX_RATIO * (Ts - S));
    const fillEnd = Math.max(fillStart + 0.01, Ts - DOT_FILL_END_BEFORE);
    const third = (fillEnd - fillStart) / 3;
    return it.dots.map((_, k) => {
      const f = Math.min(1, Math.max(0, (t - (fillStart + k * third)) / third));
      const a = (DOT_DIM_ALPHA + (1 - DOT_DIM_ALPHA) * f) * alpha;
      const x = cx + (k - 1) * spacing;
      return {
        transform: `translate3d(${x.toFixed(2)}px,${cy.toFixed(2)}px,0) scale(${diameterScale.toFixed(4)})`,
        opacity: a.toFixed(3),
      };
    });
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
    if (item) this.highlightState = { item, pressed: true, releasedAt: 0 };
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
}
