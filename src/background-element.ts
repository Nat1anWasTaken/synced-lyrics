import { BACKGROUND_DEFAULTS as D, BackgroundRenderer, type BackgroundOptions } from './background/renderer.js';
import type { BackgroundImageSource } from './background/image.js';

const HOST_STYLE = `
:host { display: block; position: relative; overflow: hidden; isolation: isolate; contain: layout paint style; }
:host([hidden]) { display: none; }
/* Positioned without a z-index: painted after the canvas, and not a stacking
   context, so slotted lyrics blend (plus-lighter) with the canvas below them. */
.amb-content { position: relative; height: 100%; }
`;

/** On the server (SSR) there is no HTMLElement; a stand-in keeps imports from throwing. */
const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as unknown as typeof HTMLElement);

/**
 * `<am-lyrics-background>`: a flowing, blurred background made from an image
 * (album art), drawn with WebGL2. Children are shown on top of it.
 *
 * Attributes: `src`, `speed`, `brightness`, `saturation`, `blur`, `transition`,
 * `resolution`, `crossorigin`, `paused`.
 * Properties: `image` (URL, Blob, `<img>`, canvas, ImageBitmap, VideoFrame, ImageData), `playing`, `renderer`.
 * Methods: `play()`, `pause()`.
 * Events: `load`, `error`.
 */
export class AmLyricsBackgroundElement extends BaseElement {
  static readonly observedAttributes = ['src', 'speed', 'brightness', 'saturation', 'blur', 'transition', 'resolution', 'crossorigin', 'paused'];

  readonly renderer: BackgroundRenderer;
  private _image: BackgroundImageSource | null = null;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = HOST_STYLE;
    root.append(style);
    this.renderer = new BackgroundRenderer(root, this.readOptions());
    const content = document.createElement('div');
    content.className = 'amb-content';
    content.part.add('content');
    content.append(document.createElement('slot'));
    root.append(content);
    for (const type of ['load', 'error']) {
      this.renderer.addEventListener(type, (e) => {
        this.dispatchEvent(new CustomEvent(type, { detail: (e as CustomEvent).detail }));
      });
    }
  }

  private readOptions(): BackgroundOptions {
    // A removed or invalid attribute goes back to the default.
    const num = (name: string, fallback: number) => {
      const v = this.getAttribute(name);
      return v == null || v === '' || !Number.isFinite(Number(v)) ? fallback : Number(v);
    };
    return {
      speed: num('speed', D.speed),
      brightness: num('brightness', D.brightness),
      saturation: num('saturation', D.saturation),
      blur: num('blur', D.blur),
      transition: num('transition', D.transition),
      resolution: num('resolution', D.resolution),
      crossOrigin: this.getAttribute('crossorigin') === 'use-credentials' ? 'use-credentials' : 'anonymous',
    };
  }

  attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    if (old === value) return;
    switch (name) {
      case 'src':
        this.image = value || null;
        break;
      case 'paused':
        if (value == null) this.renderer.play();
        else this.renderer.pause();
        break;
      default:
        this.renderer.setOptions(this.readOptions());
    }
  }

  connectedCallback(): void {
    this.renderer.resume();
  }

  disconnectedCallback(): void {
    this.renderer.suspend();
  }

  /** Reflects the `src` attribute: URL of the image. */
  get src(): string {
    return this.getAttribute('src') ?? '';
  }
  set src(v: string) {
    if (v) this.setAttribute('src', v);
    else this.removeAttribute('src');
  }

  /** The image the background is made from. Changing it crossfades. */
  get image(): BackgroundImageSource | null {
    return this._image;
  }
  set image(v: BackgroundImageSource | null) {
    if (v === this._image) return;
    this._image = v;
    // Errors are reported through the `error` event.
    this.renderer.setImage(v).catch(() => {});
  }

  get playing(): boolean {
    return this.renderer.playing;
  }
  set playing(p: boolean) {
    this.toggleAttribute('paused', !p);
  }
  play(): void {
    this.playing = true;
  }
  pause(): void {
    this.playing = false;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'am-lyrics-background': AmLyricsBackgroundElement;
  }
}

/** Register `<am-lyrics-background>` (idempotent). Importing this module calls it. */
export function defineAmLyricsBackground(tag = 'am-lyrics-background'): typeof AmLyricsBackgroundElement {
  if (typeof customElements !== 'undefined' && !customElements.get(tag)) customElements.define(tag, AmLyricsBackgroundElement);
  return AmLyricsBackgroundElement;
}

defineAmLyricsBackground();
