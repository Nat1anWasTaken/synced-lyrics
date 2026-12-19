import {
  BUTTON_DISC_DURATION,
  BUTTON_DISC_FADE_IN,
  BUTTON_DISC_FADE_OUT,
  BUTTON_DISC_MIN_HOLD,
  BUTTON_DISC_PRESSED,
  BUTTON_HIGHLIGHT_ALPHA,
  BUTTON_SIZE,
  GLYPH_IN_DELAY,
  GLYPH_IN_FADE,
  GLYPH_IN_SCALE,
  GLYPH_OMEGA,
  GLYPH_OUT_DURATION,
  GLYPH_OUT_SCALE,
  GLYPH_PRESSED_SCALE,
  GLYPH_ZETA,
} from './core/constants.js';
import { applyIcon, ICON_VIEWBOX, ICONS } from './core/icons.js';
import { pt, registerUnit } from './core/unit.js';
import { BaseElement, Channel, eventTime, now, prefersReducedMotion } from './core/motion.js';
import { easeInOutSine, SpringSegment } from './core/spring.js';

const easeInCubic = (u: number) => u * u * u;

const STYLE = /* css */ `
:host {
  display: inline-block;
  position: relative;
  --g: var(--am-icon-button-glyph-size, var(--am-icon-button-size, ${pt(BUTTON_SIZE)}));
  width: var(--am-icon-button-size, ${pt(BUTTON_SIZE)});
  height: var(--am-icon-button-size, ${pt(BUTTON_SIZE)});
  vertical-align: middle;
  color: var(--am-icon-button-color, #fff);
  mix-blend-mode: var(--am-icon-button-blend-mode, plus-lighter);
  contain: layout style;
  -webkit-tap-highlight-color: transparent;
  -webkit-user-select: none;
  user-select: none;
  touch-action: manipulation;
}
:host([hidden]) { display: none; }
:host([disabled]) { pointer-events: none; opacity: var(--am-icon-button-disabled-opacity, 0.35); }
button {
  all: unset;
  position: absolute;
  inset: 0;
  display: block;
  border-radius: 50%;
  cursor: pointer;
}
button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.disc, .glyph { position: absolute; inset: 0; pointer-events: none; }
.disc { border-radius: 50%; background: currentColor; opacity: 0; }
/* The glyph's 61.6 pt drawing area, centred: as big as the button unless --am-icon-button-glyph-size says otherwise. */
svg {
  position: absolute;
  left: 50%;
  top: 50%;
  width: var(--g);
  height: var(--g);
  margin: calc(var(--g) / -2) 0 0 calc(var(--g) / -2);
  overflow: visible;
  fill: currentColor;
}
`;

const LABELS: Record<string, string> = {
  play: 'Play',
  resume: 'Play',
  pause: 'Pause',
  forward: 'Next',
  next: 'Next',
  backward: 'Previous',
  previous: 'Previous',
  favorite: 'Favorite',
  'favorite-filled': 'Favorite',
  more: 'More',
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const DISC_PRESSED = BUTTON_DISC_PRESSED / BUTTON_SIZE;
const TOL_SCALE = 0.0005;
const TOL_OPACITY = 0.002;

interface Layer {
  el: HTMLElement;
  path: SVGPathElement;
  scale: Channel;
  opacity: Channel;
}

/**
 * `<am-icon-button icon="play">`: Apple Music's transport button.
 *
 * Pressing it shows the lyric highlight as a circle that settles in around
 * the glyph while the glyph sinks; releasing lets the circle swell and fade
 * and the glyph spring back. Changing `icon` (say play → pause in a click
 * handler) swaps glyphs the way the phone does: the old one shrinks away and
 * the new one springs in from 20 % with a slight overshoot. All of it runs
 * as compositor animations of closed-form curves, so it is drawn at the
 * display's refresh rate and the main thread does nothing between inputs.
 *
 * Attributes: `icon` (`play`, `pause`, `forward`/`next`, `backward`/`previous`,
 * `favorite`, `favorite-filled`, `more`, or a name given to `defineIcon`), `label` (accessible name; defaults from
 * the icon), `disabled`.
 *
 * Styling: `--am-icon-button-size` (61.6px: the phone's size in pt),
 * `--am-icon-button-glyph-size` (the glyph's 61.6 pt drawing area, default
 * the button size: set it to keep the glyph at the phone's scale in a smaller
 * button, as for favourite and more),
 * `--am-icon-button-color`, `--am-icon-button-blend-mode`
 * (`plus-lighter`, like the lyrics), `--am-icon-button-disabled-opacity`.
 * It fires ordinary `click` events.
 */
export class AmIconButtonElement extends BaseElement {
  static readonly observedAttributes = ['icon', 'label', 'disabled'];

  private readonly button: HTMLButtonElement;
  private readonly disc: HTMLElement;
  private readonly discScale: Channel;
  private readonly discOpacity: Channel;
  private readonly layers: [Layer, Layer];
  /** Index of the layer showing the current glyph. */
  private front = 0;
  private shown: string | null = null;
  /** The glyph on the front layer (differs from `shown` while a swap waits for release). */
  private displayed: string | null = null;
  private pressed = false;
  private pressedAt = -Infinity;
  private pointerId: number | null = null;
  /** An icon change that arrived while pressed; applied on release, as the phone does. */
  private pendingSwap = false;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open', delegatesFocus: true });
    const style = document.createElement('style');
    style.textContent = STYLE;
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.setAttribute('part', 'button');
    this.disc = document.createElement('span');
    this.disc.className = 'disc';
    this.disc.setAttribute('part', 'highlight');
    this.discScale = new Channel(this.disc, 'scale', String, TOL_SCALE, 1, 5);
    this.discOpacity = new Channel(this.disc, 'opacity', String, TOL_OPACITY / 10, 0, 5);
    const layer = (): Layer => {
      const el = document.createElement('span');
      el.className = 'glyph';
      el.setAttribute('part', 'glyph');
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', ICON_VIEWBOX);
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(SVG_NS, 'path');
      svg.append(path);
      el.append(svg);
      return { el, path, scale: new Channel(el, 'scale', String, TOL_SCALE, 1, 5), opacity: new Channel(el, 'opacity', String, TOL_OPACITY, 0) };
    };
    this.layers = [layer(), layer()];
    this.button.append(this.disc, this.layers[0].el, this.layers[1].el);
    root.append(style, this.button);

    this.button.addEventListener('pointerdown', this.onPointerDown);
    this.button.addEventListener('pointerup', this.onPointerUp);
    this.button.addEventListener('pointercancel', this.onPointerCancel);
    this.button.addEventListener('pointerleave', this.onPointerLeave);
    this.button.addEventListener('pointerenter', this.onPointerEnter);
    this.button.addEventListener('keydown', this.onKeyDown);
    this.button.addEventListener('keyup', this.onKeyUp);
    this.button.addEventListener('blur', () => this.release(now()));
  }

  get icon(): string {
    return this.getAttribute('icon') ?? '';
  }
  set icon(v: string) {
    this.setAttribute('icon', v);
  }

  get disabled(): boolean {
    return this.hasAttribute('disabled');
  }
  set disabled(v: boolean) {
    this.toggleAttribute('disabled', v);
  }

  attributeChangedCallback(name: string): void {
    if (name === 'icon') this.updateIcon(now());
    else if (name === 'disabled') {
      this.button.disabled = this.disabled;
      if (this.disabled) this.release(now());
    }
    this.updateLabel();
  }

  connectedCallback(): void {
    if (this.shown == null) this.updateIcon(now());
    this.updateLabel();
  }

  private get reduced(): boolean {
    return prefersReducedMotion(this.ownerDocument);
  }

  private updateLabel(): void {
    const label = this.getAttribute('label') ?? LABELS[this.icon] ?? this.icon;
    if (label) this.button.setAttribute('aria-label', label);
    else this.button.removeAttribute('aria-label');
  }

  private updateIcon(t: number): void {
    const name = this.icon;
    if (name === this.shown) return;
    const first = this.shown == null || !this.isConnected;
    this.shown = name;
    if (first || this.reduced) {
      const l = this.layers[this.front];
      applyIcon(l.path, ICONS[name]);
      this.displayed = name;
      l.opacity.set(1);
      l.scale.set(this.pressed && !this.reduced ? GLYPH_PRESSED_SCALE : 1);
      this.layers[1 - this.front].opacity.set(0);
      return;
    }
    if (this.pressed) {
      this.pendingSwap = true;
      return;
    }
    if (name !== this.displayed) this.swap(t);
  }

  /** Old glyph shrinks to 20 % and fades out; the new one springs in from 20 %. */
  private swap(t: number): void {
    this.pendingSwap = false;
    const out = this.layers[this.front];
    this.front = 1 - this.front;
    const inn = this.layers[this.front];
    applyIcon(inn.path, ICONS[this.shown ?? '']);
    this.displayed = this.shown;

    out.scale.tween(t, GLYPH_OUT_SCALE, GLYPH_OUT_DURATION);
    out.opacity.tween(t, 0, GLYPH_OUT_DURATION * Math.min(1, out.opacity.value(t)));

    const t0 = t + GLYPH_IN_DELAY;
    const seg = new SpringSegment(t0, GLYPH_IN_SCALE, 1, 0, GLYPH_OMEGA, GLYPH_ZETA);
    const t1 = seg.settleTime(TOL_SCALE / 4);
    inn.scale.run((x) => (x <= t0 ? GLYPH_IN_SCALE : x >= t1 ? 1 : seg.pos(x)), t, t1);
    inn.opacity.run((x) => Math.min(1, Math.max(0, (x - t0) / GLYPH_IN_FADE)), t, t0 + GLYPH_IN_FADE);
  }

  private press(t: number): void {
    if (this.pressed || this.disabled) return;
    this.pressed = true;
    this.pressedAt = t;
    if (this.reduced) {
      this.discOpacity.set(BUTTON_HIGHLIGHT_ALPHA);
      return;
    }
    // A highlight that has faded out starts again from the released size.
    if (this.discOpacity.value(t) < 1e-3) this.discScale.set(1);
    const s = this.discScale.value(t);
    this.discScale.tween(t, DISC_PRESSED, BUTTON_DISC_DURATION * ((s - DISC_PRESSED) / (1 - DISC_PRESSED)), easeInOutSine);
    const a = this.discOpacity.value(t) / BUTTON_HIGHLIGHT_ALPHA;
    this.discOpacity.tween(t, BUTTON_HIGHLIGHT_ALPHA, BUTTON_DISC_FADE_IN * (1 - Math.cbrt(Math.min(1, a))), easeInCubic);
    this.layers[this.front].scale.spring(t, GLYPH_PRESSED_SCALE, GLYPH_OMEGA, GLYPH_ZETA);
  }

  private release(t: number): void {
    if (!this.pressed) return;
    this.pressed = false;
    if (this.reduced) {
      this.discOpacity.set(0);
      return;
    }
    // A quick tap still shows the highlight for a moment.
    const at = Math.max(t, this.pressedAt + BUTTON_DISC_MIN_HOLD);
    const s = this.discScale.value(at);
    this.discScale.tween(t, 1, BUTTON_DISC_DURATION * ((1 - s) / (1 - DISC_PRESSED)), easeInOutSine, at);
    // Linear at the measured rate, from wherever the fade-in had got to.
    this.discOpacity.tween(t, 0, BUTTON_DISC_FADE_OUT * (this.discOpacity.value(at) / BUTTON_HIGHLIGHT_ALPHA), undefined, at);
    if (this.pendingSwap && this.shown !== this.displayed) this.swap(t);
    else {
      this.pendingSwap = false;
      this.layers[this.front].scale.spring(t, 1, GLYPH_OMEGA, GLYPH_ZETA);
    }
  }

  /* ------------------------------------------------------------ input */

  private onPointerDown = (e: PointerEvent): void => {
    // A pointer that left and was released elsewhere leaves a stale id behind; only a live press blocks.
    if (e.button !== 0 || (this.pressed && this.pointerId != null)) return;
    this.pointerId = e.pointerId;
    // Touch is captured implicitly; release it so sliding off the button un-presses it.
    if (this.button.hasPointerCapture?.(e.pointerId)) this.button.releasePointerCapture(e.pointerId);
    this.press(eventTime(e));
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    // The click handler runs right after this. If it changes the icon, `updateIcon`
    // swaps from the glyph's pressed size within the same frame, as the phone does on release.
    this.release(eventTime(e));
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.release(eventTime(e));
  };

  private onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerId === this.pointerId) this.release(eventTime(e));
  };

  private onPointerEnter = (e: PointerEvent): void => {
    if (e.pointerId === this.pointerId && e.buttons & 1) this.press(eventTime(e));
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) this.press(eventTime(e));
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.key === ' ' || e.key === 'Enter') this.release(eventTime(e));
  };
}


declare global {
  interface HTMLElementTagNameMap {
    'am-icon-button': AmIconButtonElement;
  }
}

/** Register `<am-icon-button>` (idempotent). */
export function defineAmIconButton(tag = 'am-icon-button'): typeof AmIconButtonElement {
  registerUnit();
  if (typeof customElements !== 'undefined' && !customElements.get(tag)) customElements.define(tag, AmIconButtonElement);
  return AmIconButtonElement;
}

defineAmIconButton();
