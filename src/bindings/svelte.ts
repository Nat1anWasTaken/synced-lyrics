import { LyricsRenderer, type RendererOptions } from '../core/renderer.js';
import type { LyricsInput } from '../core/types.js';
import { defineAmLyrics } from '../element.js';
import { BackgroundRenderer, type BackgroundOptions } from '../background/renderer.js';
import type { BackgroundImageSource } from '../background/image.js';
import { defineAmLyricsBackground } from '../background-element.js';

defineAmLyrics();
defineAmLyricsBackground();

export interface AmLyricsActionParams extends RendererOptions {
  lyrics?: LyricsInput | null;
  media?: HTMLMediaElement | null;
  currentTime?: number;
  playing?: boolean;
}

/**
 * Svelte action (works in Svelte 3, 4 and 5): `<div use:amLyrics={{ lyrics, media }} style="height: 600px" />`.
 * The node gets a `lineclick` and `activechange` event. The renderer is
 * exposed on `node.amLyrics` for imperative calls.
 */
export function amLyrics(node: HTMLElement, params: AmLyricsActionParams = {}) {
  const renderer = new LyricsRenderer(node, params);
  (node as HTMLElement & { amLyrics?: LyricsRenderer }).amLyrics = renderer;
  for (const type of ['lineclick', 'activechange']) {
    renderer.addEventListener(type, (e) => {
      const ce = e as CustomEvent;
      if (!node.dispatchEvent(new CustomEvent(type, { detail: ce.detail, cancelable: ce.cancelable }))) ce.preventDefault();
    });
  }
  let last: AmLyricsActionParams = {};
  const apply = (p: AmLyricsActionParams) => {
    renderer.setOptions(p);
    if (p.lyrics !== last.lyrics) renderer.setLyrics(p.lyrics ?? null);
    if (p.media !== last.media) renderer.attachMedia(p.media ?? null);
    if (p.currentTime != null && p.currentTime !== last.currentTime) renderer.seek(p.currentTime);
    if (p.playing != null && p.playing !== last.playing) {
      if (p.playing) renderer.play();
      else renderer.pause();
    }
    last = { ...p };
  };
  apply(params);
  return {
    update: apply,
    destroy: () => renderer.destroy(),
  };
}

export interface AmLyricsBackgroundActionParams extends Omit<BackgroundOptions, 'autoFrame' | 'now'> {
  /** URL, Blob, `<img>`, canvas, ImageBitmap, VideoFrame or ImageData. */
  image?: BackgroundImageSource | null;
  playing?: boolean;
}

/**
 * Svelte action: `<div use:amLyricsBackground={{ image: coverUrl }} style="position: absolute; inset: 0" />`.
 * Draws the flowing background into the node (made `position: relative` if
 * it is static). The node gets `load` and `error` events; the renderer is
 * exposed on `node.amLyricsBackground`.
 */
export function amLyricsBackground(node: HTMLElement, params: AmLyricsBackgroundActionParams = {}) {
  if (getComputedStyle(node).position === 'static') node.style.position = 'relative';
  const renderer = new BackgroundRenderer(node, params);
  (node as HTMLElement & { amLyricsBackground?: BackgroundRenderer }).amLyricsBackground = renderer;
  for (const type of ['load', 'error']) {
    renderer.addEventListener(type, (e) => node.dispatchEvent(new CustomEvent(type, { detail: (e as CustomEvent).detail })));
  }
  let last: AmLyricsBackgroundActionParams = {};
  const apply = (p: AmLyricsBackgroundActionParams) => {
    const { image, playing, ...opts } = p;
    renderer.setOptions(opts);
    if (image !== last.image) renderer.setImage(image ?? null).catch(() => {});
    if ((playing ?? true) !== (last.playing ?? true)) {
      if (playing ?? true) renderer.play();
      else renderer.pause();
    }
    last = { ...p };
  };
  apply(params);
  return {
    update: apply,
    destroy: () => renderer.destroy(),
  };
}

export { LyricsRenderer, BackgroundRenderer };
