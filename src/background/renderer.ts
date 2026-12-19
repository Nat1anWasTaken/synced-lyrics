import WORKER_SOURCE from 'amb-worker-source';
import { BackgroundEngine, type EngineOptions } from './engine.js';
import { prepareArtwork, type BackgroundImageSource, type CrossOrigin } from './image.js';
import type { FromWorker, ToWorker, WorkerImage } from './protocol.js';

export interface BackgroundOptions {
  /** Animation speed multiplier. 0 holds the current frame. Default 1. */
  speed?: number;
  /**
   * Multiplies the colour. Measured against the recording, Apple Music shows
   * the artwork at about 65 % of its brightness behind the lyrics, so white
   * text added on top (`plus-lighter`) stays readable. Default 0.65.
   */
  brightness?: number;
  /** 1 keeps the artwork's colours, above 1 boosts them. Default 1.1. */
  saturation?: number;
  /** Gaussian σ of the blur as a fraction of the view's longer side. Default 0.08. */
  blur?: number;
  /** Crossfade between images, seconds. Default 1. */
  transition?: number;
  /**
   * Canvas pixels per CSS pixel. The image holds no detail finer than the
   * blur, so 1 looks the same as `devicePixelRatio` and draws a fraction of
   * the pixels. Default 1.
   */
  resolution?: number;
  /** `crossOrigin` for image URLs. Default `'anonymous'`. */
  crossOrigin?: CrossOrigin;
  /** Hold still while the user prefers reduced motion. Default true. */
  respectReducedMotion?: boolean;
  /**
   * Draw in a worker (OffscreenCanvas), so a busy main thread never drops a
   * frame. Falls back to the main thread where workers can't draw (or a
   * Content Security Policy forbids blob: workers). Default true.
   */
  worker?: boolean;
  /**
   * Run a frame loop. Default true; set false and call `renderFrame()` yourself
   * (this draws on the main thread).
   */
  autoFrame?: boolean;
  /** Wall clock in seconds for `autoFrame: false`. Defaults to `performance.now() / 1000`. */
  now?: () => number;
}

/** Default values of every option. */
export const BACKGROUND_DEFAULTS = {
  speed: 1,
  brightness: 0.65,
  saturation: 1.1,
  blur: 0.08,
  transition: 1,
  resolution: 1,
  crossOrigin: 'anonymous' as CrossOrigin,
  respectReducedMotion: true,
  worker: true,
  autoFrame: true,
};

/** Where frames are drawn: in a worker, on the main thread, or (without WebGL2) a static CSS-blurred image. */
export type BackgroundMode = 'starting' | 'worker' | 'main' | 'css';

let workerUrl: string | null = null;

const CANVAS_STYLE = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;';

function engineOptions(o: Required<Omit<BackgroundOptions, 'now'>>): EngineOptions {
  const { speed, brightness, saturation, blur, transition, resolution, respectReducedMotion } = o;
  return { speed, brightness, saturation, blur, transition, resolution, respectReducedMotion };
}

interface Pending {
  resolve(): void;
  reject(e: unknown): void;
  source: BackgroundImageSource | null;
}

/**
 * A flowing, blurred rendition of an image (album art), drawn with WebGL2
 * into a canvas that fills `container` (which should be positioned).
 *
 * Events: `load` (an image is on screen; detail `{ source }`), `error` (detail `{ error, source }`).
 */
export class BackgroundRenderer extends EventTarget {
  private _canvas: HTMLCanvasElement;
  private opts: Required<Omit<BackgroundOptions, 'now'>> & { now: () => number };
  private engine: BackgroundEngine | null = null;
  private worker: Worker | null = null;
  private _mode: BackgroundMode = 'starting';
  private container: HTMLElement | ShadowRoot;
  private doc: Document;

  private size: [number, number] = [0, 0];
  private playing_ = true;
  private visible = true;
  private suspended = false;
  private reducedMotion = false;
  /** Main-thread estimate of the animation time in worker mode. */
  private clock = { t: 0, at: 0 };
  private imageId = 0;
  private source: BackgroundImageSource | null = null;
  private pending = new Map<number, Pending>();
  private fallback: HTMLCanvasElement | null = null;
  private cleanup: (() => void)[] = [];
  private destroyed = false;

  constructor(container: HTMLElement | ShadowRoot, options: BackgroundOptions = {}) {
    super();
    this.opts = { ...BACKGROUND_DEFAULTS, now: () => performance.now() / 1000 };
    for (const [k, v] of Object.entries(options)) if (v !== undefined) (this.opts as Record<string, unknown>)[k] = v;
    this.container = container;
    this.doc = (container as Node).ownerDocument ?? document;
    this._canvas = this.makeCanvas();

    const win = this.doc.defaultView;
    const mq = win?.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq) {
      this.reducedMotion = mq.matches;
      const f = (e: MediaQueryListEvent) => {
        this.reducedMotion = e.matches;
        this.send({ type: 'reducedMotion', value: e.matches }, () => this.engine?.setReducedMotion(e.matches));
      };
      mq.addEventListener?.('change', f);
      this.cleanup.push(() => mq.removeEventListener?.('change', f));
    }

    if (this.opts.worker && this.opts.autoFrame && this.startWorker()) return;
    this.startMain();
  }

  /* ------------------------------------------------------------- public */

  /** The canvas drawn into. It is replaced if the worker turns out unable to draw. */
  get canvas(): HTMLCanvasElement {
    return this._canvas;
  }

  /** Where frames are drawn. */
  get mode(): BackgroundMode {
    return this._mode;
  }

  /** Whether WebGL2 is in use (in a worker or on the main thread). */
  get webgl(): boolean {
    return this._mode === 'worker' || (this._mode === 'main' && !!this.engine?.webgl);
  }

  setOptions(o: BackgroundOptions): void {
    for (const [k, v] of Object.entries(o)) if (v !== undefined) (this.opts as Record<string, unknown>)[k] = v;
    const eo = engineOptions(this.opts);
    this.send({ type: 'options', options: eo }, () => this.engine?.setOptions(eo));
    if (this.fallback) this.styleFallback();
  }

  /**
   * Show an image: URL, Blob, `<img>`, canvas, ImageBitmap, VideoFrame or ImageData.
   * It crossfades in once decoded; `null` fades the background out.
   * Resolves when the image is on screen (it has started fading in).
   */
  setImage(source: BackgroundImageSource | null): Promise<void> {
    const id = ++this.imageId;
    this.source = source;
    // Only the latest request settles; older ones resolve quietly when superseded.
    for (const [k, p] of this.pending) {
      this.pending.delete(k);
      p.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, source });
      void this.dispatchImage(id, source);
    });
  }

  get playing(): boolean {
    return this.playing_;
  }
  play(): void {
    this.setPlaying(true);
  }
  pause(): void {
    this.setPlaying(false);
  }

  /**
   * Animation time in seconds; advances at `speed` while playing. Set it for
   * deterministic frames. In worker mode reading it gives an estimate.
   */
  get time(): number {
    if (this.engine) return this.engine.time;
    return this.clock.t + (this.moving() ? (this.opts.now() - this.clock.at) * this.opts.speed : 0);
  }
  set time(v: number) {
    this.clock = { t: v, at: this.opts.now() };
    this.send({ type: 'time', value: v }, () => {
      if (this.engine) this.engine.time = v;
    });
  }

  /** Draw one frame (main-thread mode). With `autoFrame: false`, call this from your own loop. */
  renderFrame(now?: number): void {
    this.engine?.renderFrame(now ?? this.opts.now());
  }

  /** Stop drawing (e.g. while detached from the document). */
  suspend(): void {
    this.suspended = true;
    this.send({ type: 'suspend' }, () => this.engine?.suspend());
  }
  resume(): void {
    this.suspended = false;
    this.send({ type: 'resume' }, () => this.engine?.resume());
  }

  destroy(): void {
    this.destroyed = true;
    for (const f of this.cleanup) f();
    this.cleanup = [];
    this.worker?.terminate();
    this.worker = null;
    this.engine?.destroy();
    this.engine = null;
    this._canvas.remove();
    this.fallback?.remove();
    for (const p of this.pending.values()) p.resolve();
    this.pending.clear();
  }

  /* ------------------------------------------------------------ set-up */

  private makeCanvas(): HTMLCanvasElement {
    const c = this.doc.createElement('canvas');
    c.className = 'amb-canvas';
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = CANVAS_STYLE;
    this.container.prepend(c);
    this.observe(c);
    return c;
  }

  private observe(c: HTMLCanvasElement): void {
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver((entries) => {
        const r = entries[entries.length - 1].contentRect;
        this.size = [r.width, r.height];
        // On the main thread, resize and draw before this frame paints, so the canvas never shows stretched.
        this.send({ type: 'size', w: r.width, h: r.height }, () => this.engine?.setSize(r.width, r.height));
        if (this.fallback) this.styleFallback();
      });
      ro.observe(c);
      this.cleanup.push(() => ro.disconnect());
    }
    if (typeof IntersectionObserver !== 'undefined') {
      // Off screen, the loop stops: no frames, no power.
      const io = new IntersectionObserver((entries) => {
        this.visible = entries[entries.length - 1].isIntersecting;
        this.send({ type: 'visible', value: this.visible }, () => this.engine?.setVisible(this.visible));
      });
      io.observe(c);
      this.cleanup.push(() => io.disconnect());
    }
  }

  private startWorker(): boolean {
    const c = this._canvas;
    if (typeof Worker === 'undefined' || typeof c.transferControlToOffscreen !== 'function' || typeof Blob === 'undefined') return false;
    let worker: Worker;
    let offscreen: OffscreenCanvas;
    try {
      workerUrl ??= URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
      worker = new Worker(workerUrl, { name: 'am-lyrics-background' });
      offscreen = c.transferControlToOffscreen();
    } catch {
      return false;
    }
    this.worker = worker;
    const fail = () => {
      if (this.worker !== worker) return;
      worker.terminate();
      this.worker = null;
      this.fallBackToMain();
    };
    worker.onerror = (e) => {
      e.preventDefault();
      fail();
    };
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'ready') {
        if (m.ok) this._mode = 'worker';
        else fail();
      } else if (m.type === 'shown') this.settle(m.id, null);
      else if (m.type === 'error') this.settle(m.id, new Error(m.message));
    };
    const msg: ToWorker = {
      type: 'init',
      canvas: offscreen,
      options: engineOptions(this.opts),
      size: this.size,
      playing: this.playing_,
      visible: this.visible,
      reducedMotion: this.reducedMotion,
      time: this.clock.t,
    };
    worker.postMessage(msg, [offscreen]);
    return true;
  }

  /** The worker can't draw: start over on the main thread with a fresh canvas (the old one was transferred). */
  private fallBackToMain(): void {
    if (this.destroyed) return;
    this._canvas.remove();
    this._canvas = this.makeCanvas();
    this.startMain();
    // Replay the current image; requests made meanwhile were never answered.
    if (this.source != null || this.pending.size) {
      const id = this.imageId;
      void this.dispatchImage(id, this.source);
    }
  }

  private startMain(): void {
    const win = this.doc.defaultView;
    this.engine = new BackgroundEngine(this._canvas, engineOptions(this.opts), {
      now: this.opts.now,
      raf: this.opts.autoFrame && win ? (cb) => win.requestAnimationFrame(cb) : undefined,
      caf: (h) => win?.cancelAnimationFrame(h),
      shown: (id) => this.settle(id, null),
      error: (error, id) => this.settle(id, error),
    });
    this._mode = this.engine.webgl ? 'main' : 'css';
    this.engine.setPlaying(this.playing_);
    this.engine.setVisible(this.visible);
    this.engine.setReducedMotion(this.reducedMotion);
    this.engine.time = this.clock.t;
    if (this.suspended) this.engine.suspend();
    if (this.size[0] > 0) this.engine.setSize(this.size[0], this.size[1]);
  }

  /* ------------------------------------------------------------ images */

  private async dispatchImage(id: number, source: BackgroundImageSource | null): Promise<void> {
    try {
      if (this.worker) {
        const img = source == null ? null : await this.toWorkerImage(source);
        if (id !== this.imageId || !this.worker) {
          if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) img.close();
          return;
        }
        const msg: ToWorker = { type: 'image', id, source: img, crossOrigin: this.opts.crossOrigin };
        this.worker.postMessage(msg, typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap ? [img] : []);
        if (img == null) this.settle(id, null);
        return;
      }
      const art = source == null ? null : await prepareArtwork(source, { crossOrigin: this.opts.crossOrigin });
      if (id !== this.imageId) return;
      if (this._mode === 'css') {
        this.showFallback(art);
        this.settle(id, null);
      } else {
        this.engine?.setImage(art, id);
        if (art == null) this.settle(id, null);
      }
    } catch (error) {
      this.settle(id, error);
    }
  }

  /** Something the worker can take: a URL it fetches itself, or pixels it owns. */
  private async toWorkerImage(s: BackgroundImageSource): Promise<WorkerImage> {
    if (typeof s === 'string' || s instanceof URL) return new URL(String(s), this.doc.baseURI).href;
    if (s instanceof Blob || s instanceof ImageData) return s;
    if (typeof HTMLImageElement !== 'undefined' && s instanceof HTMLImageElement) {
      if (!s.complete || !s.naturalWidth) await s.decode();
    }
    // Copy into a bitmap we own, so the caller's object stays usable, and transfer that.
    return createImageBitmap(s as ImageBitmapSource);
  }

  private settle(id: number, error: unknown): void {
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    if (error == null) {
      if (p.source != null) this.dispatchEvent(new CustomEvent('load', { detail: { source: p.source } }));
      p.resolve();
    } else {
      this.dispatchEvent(new CustomEvent('error', { detail: { error, source: p.source } }));
      p.reject(error);
    }
  }

  /* ------------------------------------------------------------ helpers */

  private send(msg: ToWorker, local: () => void): void {
    if (this.worker) this.worker.postMessage(msg);
    else local();
  }

  private setPlaying(p: boolean): void {
    this.clock = { t: this.time, at: this.opts.now() };
    this.playing_ = p;
    this.send({ type: 'playing', value: p }, () => this.engine?.setPlaying(p));
  }

  private moving(): boolean {
    return this.playing_ && !this.suspended && this.visible && !(this.reducedMotion && this.opts.respectReducedMotion);
  }

  /* ---------------------------------------------------------- fallback */

  /** Without WebGL2: the artwork as a static, CSS-blurred image. */
  private showFallback(art: HTMLCanvasElement | OffscreenCanvas | null): void {
    this.fallback?.remove();
    this.fallback = null;
    if (!art || typeof HTMLCanvasElement === 'undefined' || !(art instanceof HTMLCanvasElement)) return;
    art.setAttribute('aria-hidden', 'true');
    this._canvas.after(art);
    this.fallback = art;
    this.styleFallback();
  }

  private styleFallback(): void {
    const art = this.fallback;
    if (!art) return;
    const px = this.opts.blur * Math.max(this.size[0], this.size[1]);
    art.style.cssText = `position:absolute;inset:${-3 * px}px;width:calc(100% + ${6 * px}px);height:calc(100% + ${6 * px}px);object-fit:cover;pointer-events:none;filter:blur(${px}px) saturate(${this.opts.saturation}) brightness(${this.opts.brightness});`;
  }
}
