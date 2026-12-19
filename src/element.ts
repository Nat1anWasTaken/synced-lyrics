import { LyricsRenderer, type LineClickDetail, type RendererOptions } from './core/renderer.js';
import type { Lyrics, LyricsInput } from './core/types.js';

const HOST_STYLE = `
/* No layout or paint containment here: either makes the host an isolated
   stacking context, and the lyrics' plus-lighter blend would then only see
   the host's own transparent pixels instead of the background behind it.
   The viewport inside carries the containment. */
:host { display: block; position: relative; height: 100%; min-height: 200px; contain: style; }
:host([hidden]) { display: none; }
/* Fill the host even when its height comes only from min-height (a percentage height wouldn't resolve). */
.aml-root { position: absolute !important; inset: 0; }
`;

/**
 * `<am-lyrics>`: Apple Music style synced lyrics.
 *
 * Attributes: `src` (URL of LRC / TTML / JSON), `autoplay`, `time`,
 * `interlude-min-gap`, `time-offset`, `no-seek-on-click`, `no-translation`.
 * Properties: `lyrics`, `media`, `currentTime`, `playing`, `playbackRate`.
 * Methods: `play()`, `pause()`, `seek(t)`, `syncTime(t, playing?)`, `appendLines(lines)`.
 * Events: `lineclick` (cancelable; detail `{ index, line, time }`), `activechange` (detail `{ index, time }`).
 *
 * Styling: `--am-lyrics-font-family`, `--am-lyrics-font-size`,
 * `--am-lyrics-font-weight`, `--am-lyrics-color`, `--am-lyrics-blend-mode`,
 * `--am-lyrics-min-font-size`, `--am-lyrics-max-font-size`, `--am-lyrics-max-line-width`,
 * `--am-lyrics-anchor`, `--am-lyrics-fade-top`, `--am-lyrics-fade-bottom`,
 * `--am-lyrics-padding-inline`, `--am-lyrics-letter-spacing`, `--am-lyrics-translation-font-weight`.
 */
/** On the server (SSR) there is no HTMLElement; a stand-in keeps imports from throwing. */
const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as unknown as typeof HTMLElement);

export class AmLyricsElement extends BaseElement {
  static readonly observedAttributes = ['src', 'autoplay', 'time', 'interlude-min-gap', 'time-offset', 'no-seek-on-click', 'no-translation', 'font-family'];

  readonly renderer: LyricsRenderer;
  private _lyrics: LyricsInput | null = null;
  private _media: HTMLMediaElement | null = null;
  private srcToken = 0;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = HOST_STYLE;
    root.append(style);
    this.renderer = new LyricsRenderer(root, this.readOptions());
    for (const type of ['lineclick', 'activechange']) {
      this.renderer.addEventListener(type, (e) => {
        const ce = e as CustomEvent;
        const out = new CustomEvent(type, { detail: ce.detail, bubbles: true, composed: true, cancelable: ce.cancelable });
        if (!this.dispatchEvent(out)) ce.preventDefault();
      });
    }
  }

  private readOptions(): RendererOptions {
    const num = (name: string) => {
      const v = this.getAttribute(name);
      return v == null || v === '' ? undefined : Number(v);
    };
    return {
      interludeMinGap: num('interlude-min-gap'),
      timeOffset: num('time-offset'),
      seekOnClick: !this.hasAttribute('no-seek-on-click'),
      showTranslation: !this.hasAttribute('no-translation'),
    };
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    switch (name) {
      case 'src':
        if (value) void this.load(value);
        break;
      case 'time':
        if (value != null) this.renderer.seek(Number(value));
        break;
      case 'font-family':
        if (value) this.style.setProperty('--am-lyrics-font-family', value);
        else this.style.removeProperty('--am-lyrics-font-family');
        break;
      case 'autoplay':
        break;
      default:
        this.renderer.setOptions(this.readOptions());
    }
  }

  connectedCallback(): void {
    this.renderer.resume();
  }

  disconnectedCallback(): void {
    // Stop drawing but keep the clock (and any bound media) untouched, so the element can be moved.
    this.renderer.suspend();
  }

  private async load(url: string): Promise<void> {
    const token = ++this.srcToken;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`am-lyrics: failed to load ${url} (${res.status})`);
    const text = await res.text();
    if (token === this.srcToken) this.lyrics = text;
  }

  /** Lyrics as LRC / TTML text or the JSON model. Setting them starts playback when `autoplay` is present. */
  get lyrics(): Lyrics {
    return this.renderer.getLyrics();
  }
  set lyrics(v: LyricsInput | null) {
    this._lyrics = v;
    this.renderer.setLyrics(v);
    if (this.hasAttribute('autoplay') && !this._media) {
      this.renderer.seek(Number(this.getAttribute('time') ?? 0));
      this.renderer.play();
    }
  }

  /** Append lines to the current lyrics, e.g. for lyrics that stream in. */
  appendLines(v: LyricsInput): void {
    this.renderer.appendLines(v);
  }

  /** An `<audio>` / `<video>` element to follow. `null` switches back to the internal clock. */
  get media(): HTMLMediaElement | null {
    return this._media;
  }
  set media(m: HTMLMediaElement | null) {
    this._media = m;
    this.renderer.attachMedia(m);
  }

  get currentTime(): number {
    return this.renderer.currentTime;
  }
  set currentTime(t: number) {
    this.renderer.seek(t);
  }
  get playing(): boolean {
    return this.renderer.playing;
  }
  set playing(p: boolean) {
    if (p) this.renderer.play();
    else this.renderer.pause();
  }
  get playbackRate(): number {
    return this.renderer.playbackRate;
  }
  set playbackRate(r: number) {
    this.renderer.playbackRate = r;
  }
  play(): void {
    this.renderer.play();
  }
  pause(): void {
    this.renderer.pause();
  }
  seek(t: number): void {
    this.renderer.seek(t);
  }
  syncTime(t: number, playing?: boolean): void {
    this.renderer.syncTime(t, playing);
  }
  get activeLineIndex(): number {
    return this.renderer.activeLineIndex;
  }
  /** The value last assigned to `lyrics`, before normalization. */
  get rawLyrics(): LyricsInput | null {
    return this._lyrics;
  }
}

export type { LineClickDetail };

declare global {
  interface HTMLElementTagNameMap {
    'am-lyrics': AmLyricsElement;
  }
  interface HTMLElementEventMap {
    lineclick: CustomEvent<LineClickDetail>;
    activechange: CustomEvent<{ index: number; time: number }>;
  }
}

/** Register `<am-lyrics>` (idempotent). Importing this module calls it; bindings call it too so bundlers can't drop it. */
export function defineAmLyrics(tag = 'am-lyrics'): typeof AmLyricsElement {
  if (typeof customElements !== 'undefined' && !customElements.get(tag)) customElements.define(tag, AmLyricsElement);
  return AmLyricsElement;
}

defineAmLyrics();
