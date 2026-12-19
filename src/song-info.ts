import { SONG_ARTIST_ALPHA, SONG_ARTIST_WEIGHT, SONG_INFO, SONG_TITLE_WEIGHT } from './core/constants.js';
import { registerUnit, UNIT } from './core/unit.js';
import { BaseElement } from './core/motion.js';
import { DEFAULT_FONT_FAMILY } from './core/styles.js';

/** A length in the phone's pt, scaled by `--am-song-info-scale`. */
const pt = (v: number) => `calc(${v} * var(--u))`;

const variant = (name: keyof typeof SONG_INFO) => {
  const v = SONG_INFO[name];
  return `
  --title-size: ${pt(v.titleSize)};
  --artist-size: ${pt(v.artistSize)};
  --gap: ${pt(v.baselineGap)};
  --fade: ${pt(v.fade)};`;
};

const STYLE = /* css */ `
:host {
  --u: calc(${UNIT} * var(--am-song-info-scale, 1));
  ${variant('compact')}
  /* A column of flex items, so the lines' negative margins don't collapse into each other. */
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-family: var(--am-song-info-font-family, ${DEFAULT_FONT_FAMILY});
  font-synthesis: none;
  color: var(--am-song-info-color, #fff);
  mix-blend-mode: var(--am-song-info-blend-mode, plus-lighter);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  contain: layout style;
}
:host([variant='large']) { ${variant('large')} }
:host([hidden]) { display: none; }
/*
 * Each line's box runs from the top of its capitals to its baseline, so the
 * baselines sit exactly where they were measured whatever the font's own
 * line spacing. The clip box reaches 0.5 em beyond that so ascenders and
 * descenders aren't cut, and it carries the fade.
 */
.line {
  display: block;
  margin: -0.5em 0;
  padding: 0.5em 0;
  white-space: nowrap;
  overflow: hidden;
  line-height: 1.2;
}
.line > span { display: inline-block; vertical-align: baseline; }
.title { font-size: var(--title-size); font-weight: var(--am-song-info-title-weight, ${SONG_TITLE_WEIGHT}); }
.artist { font-size: var(--artist-size); font-weight: var(--am-song-info-artist-weight, ${SONG_ARTIST_WEIGHT}); opacity: var(--am-song-info-artist-opacity, ${SONG_ARTIST_ALPHA}); }
/* Without text-box trimming: SF's line box at line-height 1.2 puts the baseline 0.957 em down and the cap top at 0.252 em. */
.box { display: block; margin: -0.252em 0 -0.243em; }
.artist .box { margin-top: calc(var(--gap) - 0.705em - 0.252em); }
@supports (text-box: trim-both cap alphabetic) {
  .box { margin: 0; text-box: trim-both cap alphabetic; }
  .artist .box { margin-top: calc(var(--gap) - 1cap); }
}
.overflow {
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - var(--fade)), transparent);
  mask-image: linear-gradient(to right, #000 calc(100% - var(--fade)), transparent);
}
`;

/**
 * `<am-song-info song="…" artist="…">`: the song name and artist as Apple
 * Music shows them on the Now Playing screen.
 *
 * `variant="compact"` (default) is the header beside the small artwork over
 * the lyrics: title 17 pt semibold, artist 15 pt. `variant="large"` is the
 * layout under the full-size artwork: both 20 pt. The title is white, the
 * artist white added at half strength (`plus-lighter`, like the lyrics), and
 * a line that doesn't fit fades out at the end of the column instead of
 * ending in an ellipsis.
 *
 * The element is as wide as you make it (the column's end is where the fade
 * finishes; 168.9 pt after a 71.4 pt cover on the phone) and runs from the top
 * of the title's capitals to the artist's baseline.
 *
 * Styling: `--am-song-info-scale` (1 = the phone's size), `--am-song-info-color`,
 * `--am-song-info-blend-mode`, `--am-song-info-font-family`,
 * `--am-song-info-title-weight`, `--am-song-info-artist-weight`,
 * `--am-song-info-artist-opacity`. Parts: `title`, `artist`.
 */
export class AmSongInfoElement extends BaseElement {
  static readonly observedAttributes = ['song', 'artist'];

  private readonly lines: Record<'song' | 'artist', { line: HTMLElement; text: HTMLElement }>;
  private resizeObs: ResizeObserver | null = null;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    root.append(style);
    const make = (cls: string, part: string) => {
      const line = document.createElement('div');
      line.className = `line ${cls}`;
      line.setAttribute('part', part);
      const box = document.createElement('div');
      box.className = 'box';
      const text = document.createElement('span');
      box.append(text);
      line.append(box);
      root.append(line);
      return { line, text };
    };
    this.lines = { song: make('title', 'title'), artist: make('artist', 'artist') };
    this.lines.song.line.setAttribute('role', 'heading');
    this.lines.song.line.setAttribute('aria-level', '2');
  }

  get song(): string {
    return this.getAttribute('song') ?? '';
  }
  set song(v: string) {
    this.setAttribute('song', v);
  }
  get artist(): string {
    return this.getAttribute('artist') ?? '';
  }
  set artist(v: string) {
    this.setAttribute('artist', v);
  }

  attributeChangedCallback(name: 'song' | 'artist', _old: string | null, value: string | null): void {
    this.lines[name].text.textContent = value ?? '';
    this.measure();
  }

  connectedCallback(): void {
    if (!this.resizeObs && typeof ResizeObserver !== 'undefined') {
      // Watches the column and the text, so a new width, font or font size re-checks the fade.
      this.resizeObs = new ResizeObserver(() => this.measure());
      this.resizeObs.observe(this);
      for (const k of ['song', 'artist'] as const) this.resizeObs.observe(this.lines[k].text);
    }
    this.measure();
  }

  disconnectedCallback(): void {
    this.resizeObs?.disconnect();
    this.resizeObs = null;
  }

  /** Fade only the lines that don't fit, as the phone does. */
  private measure(): void {
    if (!this.isConnected) return;
    for (const k of ['song', 'artist'] as const) {
      const { line, text } = this.lines[k];
      line.classList.toggle('overflow', text.offsetWidth > line.clientWidth + 0.5);
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'am-song-info': AmSongInfoElement;
  }
}

/** Register `<am-song-info>` (idempotent). */
export function defineAmSongInfo(tag = 'am-song-info'): typeof AmSongInfoElement {
  registerUnit();
  if (typeof customElements !== 'undefined' && !customElements.get(tag)) customElements.define(tag, AmSongInfoElement);
  return AmSongInfoElement;
}

defineAmSongInfo();
