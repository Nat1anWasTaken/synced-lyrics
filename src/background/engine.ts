import { crossfadeWeights, gaussianKernel, LAYER_COUNT, layerTransforms } from './math.js';
import { BLUR, PRESENT, SCENE, VERTEX } from './shaders.js';

/** Options the drawing itself depends on. */
export interface EngineOptions {
  speed: number;
  brightness: number;
  saturation: number;
  blur: number;
  transition: number;
  resolution: number;
  respectReducedMotion: boolean;
}

export interface EngineHooks {
  /** An image was uploaded and has started fading in. */
  shown?(id: number): void;
  error?(error: unknown, id: number): void;
  /** Wall clock in seconds. */
  now(): number;
  /** requestAnimationFrame of the thread the engine runs on; omit to drive frames by hand. */
  raf?(cb: () => void): number;
  caf?(handle: number): void;
}

/** Blur σ in scene texels. The scene's resolution follows the blur so this stays constant. */
const SIGMA_TEXELS = 5;
/** Images on screen at once while crossfading. */
const MAX_SLOTS = 3;

interface Slot {
  /** null fades to nothing. Kept to re-upload after a lost context. */
  art: TexImageSource | null;
  tex: WebGLTexture | null;
  /** Wall-clock time its fade-in began. */
  start: number;
}

type Uniforms = Record<string, WebGLUniformLocation | null>;

/**
 * Draws the background into a canvas with WebGL2, and runs its own frame loop.
 * It touches no DOM, so it runs the same on the main thread (with an
 * HTMLCanvasElement) and in a worker (with an OffscreenCanvas).
 */
export class BackgroundEngine {
  private gl: WebGL2RenderingContext | null = null;
  private scene: { p: WebGLProgram; u: Uniforms } | null = null;
  private blur: { p: WebGLProgram; u: Uniforms } | null = null;
  private present: { p: WebGLProgram; u: Uniforms } | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private fbo: [WebGLFramebuffer, WebGLFramebuffer] | null = null;
  private tex: [WebGLTexture, WebGLTexture] | null = null;
  private texFormat: { internal: number; format: number; type: number } | null = null;
  /** Scene target size in texels. */
  sceneSize: [number, number] = [0, 0];
  private slots: Slot[] = [];

  private t = 0;
  private lastNow = -1;
  private playing = true;
  private visible = true;
  private suspended = false;
  private reducedMotion = false;
  private raf = 0;
  private size: [number, number] = [0, 0];
  private lost = false;
  private cleanup: (() => void)[] = [];

  private readonly kernel = gaussianKernel(SIGMA_TEXELS);
  // Per-frame buffers, reused so the frame loop allocates nothing.
  private readonly layerBuf = new Float32Array(LAYER_COUNT * 4);
  private readonly weightBuf = new Float32Array(MAX_SLOTS);
  private readonly starts: number[] = [];
  private readonly hasArt: boolean[] = [];

  constructor(
    readonly canvas: HTMLCanvasElement | OffscreenCanvas,
    private opts: EngineOptions,
    private hooks: EngineHooks,
  ) {
    const onLost = (e: Event) => {
      e.preventDefault(); // allows the context to be restored
      this.lost = true;
      this.stop();
    };
    const onRestored = () => {
      this.lost = false;
      this.initGL();
      for (const s of this.slots) s.tex = s.art ? this.upload(s.art, -1) : null;
      this.kick();
    };
    canvas.addEventListener('webglcontextlost', onLost as EventListener);
    canvas.addEventListener('webglcontextrestored', onRestored);
    this.cleanup.push(() => {
      canvas.removeEventListener('webglcontextlost', onLost as EventListener);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    });
    this.initGL();
  }

  /** Whether WebGL2 is available. Without it the engine draws nothing. */
  get webgl(): boolean {
    return !!this.gl;
  }

  /** Animation time in seconds; advances at `speed` while playing. */
  get time(): number {
    return this.t;
  }
  set time(v: number) {
    this.t = v;
    this.kick();
  }

  setOptions(o: Partial<EngineOptions>): void {
    for (const [k, v] of Object.entries(o)) if (v !== undefined) (this.opts as unknown as Record<string, unknown>)[k] = v;
    this.applySize();
    this.kick();
  }

  /** Size of the view in CSS pixels. Resizes the canvas and draws at once, so it never shows stretched. */
  setSize(w: number, h: number): void {
    this.size = [w, h];
    if (this.applySize()) this.renderFrame();
  }

  setPlaying(p: boolean): void {
    this.playing = p;
    this.kick();
  }
  setVisible(v: boolean): void {
    this.visible = v;
    this.kick();
  }
  setReducedMotion(v: boolean): void {
    this.reducedMotion = v;
    this.kick();
  }
  suspend(): void {
    this.suspended = true;
    this.stop();
  }
  resume(): void {
    this.suspended = false;
    this.lastNow = -1;
    this.kick();
  }

  /** Crossfade to a prepared artwork (see `prepareArtwork`); `null` fades out. */
  setImage(art: TexImageSource | null, id = 0): void {
    const now = this.hooks.now();
    if (!this.gl) return;
    // Nothing on screen and nothing to show: nothing to fade.
    if (!art && this.slots.every((s) => !s.art)) {
      for (const s of this.slots) this.dropSlot(s);
      this.slots = [];
      this.renderFrame(now);
      return;
    }
    const tex = art ? this.upload(art, id) : null;
    if (art && !tex) return;
    if (this.slots.length >= MAX_SLOTS) this.dropSlot(this.slots.shift()!);
    this.slots.push({ art, tex, start: now });
    if (art) this.hooks.shown?.(id);
    this.kick();
  }

  /** Draw one frame. Without a `raf` hook, call this from your own loop. */
  renderFrame(now = this.hooks.now()): void {
    const dt = this.lastNow < 0 ? 0 : Math.min(Math.max(now - this.lastNow, 0), 0.1);
    this.lastNow = now;
    if (this.moving()) this.t += dt * this.opts.speed;
    this.retireSlots(now);
    if (this.gl && !this.lost) this.draw(now);
  }

  destroy(): void {
    this.stop();
    for (const f of this.cleanup) f();
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      for (const s of this.slots) this.dropSlot(s);
      this.freeTargets();
      for (const p of [this.scene, this.blur, this.present]) if (p) gl.deleteProgram(p.p);
      if (this.vao) gl.deleteVertexArray(this.vao);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    for (const s of this.slots) if (typeof ImageBitmap !== 'undefined' && s.art instanceof ImageBitmap) s.art.close();
    this.slots = [];
    this.gl = null;
  }

  /* -------------------------------------------------------------- loop */

  private moving(): boolean {
    return this.playing && this.opts.speed !== 0 && !(this.reducedMotion && this.opts.respectReducedMotion);
  }

  private fading(now: number): boolean {
    const s = this.slots[this.slots.length - 1];
    return !!s && now - s.start < this.opts.transition;
  }

  private kick(): void {
    if (!this.hooks.raf || this.raf || this.suspended || this.lost) return;
    this.raf = this.hooks.raf(this.tick);
  }

  private stop(): void {
    if (this.raf) this.hooks.caf?.(this.raf);
    this.raf = 0;
  }

  private tick = (): void => {
    this.raf = 0;
    const now = this.hooks.now();
    this.renderFrame(now);
    // Keep going only while something changes on screen.
    const live = this.slots.length > 0 && (this.moving() || this.fading(now));
    if (live && this.visible && !this.suspended) this.kick();
    else this.lastNow = -1; // so a restart doesn't jump by the idle time
  };

  /* ------------------------------------------------------------ slots */

  private dropSlot(s: Slot): void {
    if (s.tex) this.gl?.deleteTexture(s.tex);
    s.tex = null;
  }

  /** Once the newest image has fully faded in, the ones under it are invisible. */
  private retireSlots(now: number): void {
    if (this.slots.length > 1 && !this.fading(now)) {
      const last = this.slots.pop()!;
      for (const s of this.slots) this.dropSlot(s);
      this.slots = last.art ? [last] : [];
      if (!last.art) this.dropSlot(last);
    }
  }

  /** Weight of each slot's stack: nested crossfades, newest on top. */
  private weights(now: number): Float32Array {
    this.starts.length = this.hasArt.length = 0;
    for (const s of this.slots) {
      this.starts.push(s.start);
      this.hasArt.push(!!s.tex);
    }
    return crossfadeWeights(this.starts, this.hasArt, now, this.opts.transition, this.weightBuf);
  }

  /* --------------------------------------------------------------- GL */

  private initGL(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    }) as WebGL2RenderingContext | null;
    this.gl = gl;
    if (!gl) return;
    const compile = (fs: string, names: string[]) => {
      const p = gl.createProgram()!;
      for (const [type, src] of [
        [gl.VERTEX_SHADER, VERTEX],
        [gl.FRAGMENT_SHADER, fs],
      ] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        gl.attachShader(p, s);
        gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
        throw new Error(`am-lyrics-background: shader failed to link: ${gl.getProgramInfoLog(p)}`);
      }
      const u: Uniforms = {};
      for (const n of names) u[n] = gl.getUniformLocation(p, n);
      return { p, u };
    };
    this.scene = compile(SCENE, ['u_art0', 'u_art1', 'u_art2', 'u_weight', 'u_extent', 'u_warp', 'u_time', 'u_layer']);
    this.blur = compile(BLUR, ['u_src', 'u_dir', 'u_taps', 'u_kernel', 'u_w0']);
    this.present = compile(PRESENT, ['u_src', 'u_srcSize', 'u_window', 'u_brightness', 'u_saturation']);
    // Constant uniforms are set once per program.
    gl.useProgram(this.scene.p);
    gl.uniform1i(this.scene.u.u_art0, 0);
    gl.uniform1i(this.scene.u.u_art1, 1);
    gl.uniform1i(this.scene.u.u_art2, 2);
    gl.uniform1f(this.scene.u.u_warp, 0.02);
    gl.useProgram(this.blur.p);
    gl.uniform1i(this.blur.u.u_src, 0);
    gl.uniform1i(this.blur.u.u_taps, this.kernel.taps);
    gl.uniform2fv(this.blur.u.u_kernel, this.kernel.data);
    gl.uniform1f(this.blur.u.u_w0, this.kernel.w0);
    gl.useProgram(this.present.p);
    gl.uniform1i(this.present.u.u_src, 0);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    // Intermediate format: half float where it can be rendered to, so the blur
    // never rounds (the present pass dithers once, at the end); else 8-bit.
    const half = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.texFormat = half ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
    this.fbo = null;
    this.tex = null;
    this.sceneSize = [0, 0];
    this.applySize();
  }

  private upload(art: TexImageSource, id: number): WebGLTexture | null {
    const gl = this.gl;
    if (!gl) return null;
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, art);
    } catch (error) {
      // A cross-origin image without CORS headers taints the canvas it is drawn into.
      gl.deleteTexture(t);
      this.hooks.error?.(error, id);
      return null;
    } finally {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // Mirrored, so wherever a copy's edge shows it continues into its reflection instead of a seam.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    return t;
  }

  private freeTargets(): void {
    const gl = this.gl;
    if (!gl) return;
    if (this.fbo) for (const f of this.fbo) gl.deleteFramebuffer(f);
    if (this.tex) for (const t of this.tex) gl.deleteTexture(t);
    this.fbo = null;
    this.tex = null;
  }

  /** View extent in long-side units, e.g. [0.46, 1] for a phone in portrait. */
  private aspect(): [number, number] {
    const [w, h] = this.size;
    const m = Math.max(w, h, 1);
    return [Math.max(w, 1) / m, Math.max(h, 1) / m];
  }

  /** Scene texels per long side. */
  private sceneScale(): number {
    return Math.min(Math.max(Math.round(SIGMA_TEXELS / Math.max(this.opts.blur, 1e-4)), 32), 1024);
  }

  /** Size the canvas and the scene targets. Returns whether there is anything to draw into. */
  private applySize(): boolean {
    const [cw, ch] = this.size;
    if (!(cw > 0 && ch > 0)) return false;
    const r = this.opts.resolution;
    const w = Math.max(1, Math.round(cw * r));
    const h = Math.max(1, Math.round(ch * r));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    const gl = this.gl;
    if (!gl || !this.texFormat || gl.isContextLost()) return !!gl;
    const [ax, ay] = this.aspect();
    const n = this.sceneScale();
    // A margin of 3σ on each side, so the blur near the view's edges sees real content.
    const margin = 3 * SIGMA_TEXELS;
    const sw = Math.ceil(ax * n) + 2 * margin;
    const sh = Math.ceil(ay * n) + 2 * margin;
    if (this.tex && this.sceneSize[0] === sw && this.sceneSize[1] === sh) return true;
    this.freeTargets();
    const f = this.texFormat;
    const make = (): [WebGLFramebuffer, WebGLTexture] => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, f.internal, sw, sh, 0, f.format, f.type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fb = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return [fb, t];
    };
    gl.activeTexture(gl.TEXTURE0);
    const a = make();
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && f.internal !== gl.RGBA8) {
      gl.deleteFramebuffer(a[0]);
      gl.deleteTexture(a[1]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.texFormat = { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
      return this.applySize();
    }
    const b = make();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.fbo = [a[0], b[0]];
    this.tex = [a[1], b[1]];
    this.sceneSize = [sw, sh];
    return true;
  }

  private draw(now: number): void {
    const gl = this.gl;
    const { scene, blur, present, fbo, tex } = this;
    if (!gl || !scene || !blur || !present || !fbo || !tex || gl.isContextLost()) return;
    const w = this.weights(now);
    const [sw, sh] = this.sceneSize;
    const W = this.canvas.width;
    const H = this.canvas.height;

    if (w[0] + w[1] + w[2] === 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    const n = this.sceneScale();
    const ex = sw / n;
    const ey = sh / n;
    const [ax, ay] = this.aspect();

    // 1. Scene: the copies of the artwork, at a few dozen texels per side.
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[0]);
    gl.viewport(0, 0, sw, sh);
    gl.useProgram(scene.p);
    for (let i = 0; i < MAX_SLOTS; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.slots[i]?.tex ?? null);
    }
    gl.uniform3f(scene.u.u_weight, w[0], w[1], w[2]);
    gl.uniform2f(scene.u.u_extent, ex, ey);
    gl.uniform1f(scene.u.u_time, this.t);
    gl.uniform4fv(scene.u.u_layer, layerTransforms(ax, ay, ex, ey, this.t, this.layerBuf));
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Blur, horizontal then vertical.
    gl.useProgram(blur.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[1]);
    gl.bindTexture(gl.TEXTURE_2D, tex[0]);
    gl.uniform2f(blur.u.u_dir, 1 / sw, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[0]);
    gl.bindTexture(gl.TEXTURE_2D, tex[1]);
    gl.uniform2f(blur.u.u_dir, 0, 1 / sh);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 3. Present: the only pass that touches every canvas pixel.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(present.p);
    gl.bindTexture(gl.TEXTURE_2D, tex[0]);
    gl.uniform2f(present.u.u_srcSize, sw, sh);
    const vw = (ax * n) / sw;
    const vh = (ay * n) / sh;
    gl.uniform4f(present.u.u_window, (1 - vw) / 2, (1 - vh) / 2, vw, vh);
    gl.uniform1f(present.u.u_brightness, this.opts.brightness);
    gl.uniform1f(present.u.u_saturation, this.opts.saturation);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
