import { COVER_CORNER_EXTENT, COVER_CORNER_RADIUS, COVER_CORNER_SUPERELLIPSE } from './core/constants.js';
import { pt, registerUnit } from './core/unit.js';
import { BaseElement } from './core/motion.js';

const pct = (v: number) => `${+(v * 100).toFixed(2)}%`;

const STYLE = /* css */ `
:host {
  display: inline-block;
  position: relative;
  width: var(--am-cover-size, ${pt(72)});
  aspect-ratio: 1;
  vertical-align: middle;
  border-radius: ${pct(COVER_CORNER_RADIUS)};
  background: var(--am-cover-placeholder, rgba(128, 128, 128, 0.3));
  overflow: hidden;
  contain: content;
}
:host([hidden]) { display: none; }
@supports not (aspect-ratio: 1) {
  :host { height: var(--am-cover-size, ${pt(72)}); }
}
@supports (corner-shape: superellipse(2)) {
  :host {
    border-radius: ${pct(COVER_CORNER_EXTENT)};
    corner-shape: superellipse(${COVER_CORNER_SUPERELLIPSE});
  }
}
img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: inherit;
  corner-shape: inherit;
}
img:not([src]), img[src=""] { visibility: hidden; }
`;

/**
 * `<am-cover src="…" alt="…">`: album artwork with Apple Music's continuous
 * ("squircle") corners, at any size.
 *
 * The corner scales with the cover: 19 % of the side with
 * `corner-shape: superellipse(1.5)` where supported, otherwise a 14.3 %
 * circular radius (the closest circle to the same corner).
 *
 * Attributes: `src`, `srcset`, `sizes`, `alt`, `loading` (default `lazy`),
 * `crossorigin`, `referrerpolicy`. Styling: `--am-cover-size` (the side,
 * default 72px; or just set the element's `width`), `--am-cover-placeholder`
 * (shown until the image loads). The `<img>` is exposed as `::part(image)`.
 */
export class AmCoverElement extends BaseElement {
  static readonly observedAttributes = ['src', 'srcset', 'sizes', 'alt', 'loading', 'crossorigin', 'referrerpolicy'];

  readonly image: HTMLImageElement;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = STYLE;
    this.image = document.createElement('img');
    this.image.setAttribute('part', 'image');
    this.image.decoding = 'async';
    this.image.loading = 'lazy';
    this.image.alt = '';
    this.image.draggable = false;
    root.append(style, this.image);
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
    if (name === 'loading') this.image.loading = (value as 'lazy' | 'eager') || 'lazy';
    else if (value == null) this.image.removeAttribute(name);
    else this.image.setAttribute(name, value);
  }

  get src(): string {
    return this.getAttribute('src') ?? '';
  }
  set src(v: string) {
    this.setAttribute('src', v);
  }
  get alt(): string {
    return this.getAttribute('alt') ?? '';
  }
  set alt(v: string) {
    this.setAttribute('alt', v);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'am-cover': AmCoverElement;
  }
}

/** Register `<am-cover>` (idempotent). */
export function defineAmCover(tag = 'am-cover'): typeof AmCoverElement {
  registerUnit();
  if (typeof customElements !== 'undefined' && !customElements.get(tag)) customElements.define(tag, AmCoverElement);
  return AmCoverElement;
}

defineAmCover();
