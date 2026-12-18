import { LyricsRenderer, type RendererOptions } from '../core/renderer.js';
import type { LyricsInput } from '../core/types.js';
import { defineAmLyrics } from '../element.js';

defineAmLyrics();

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

export { LyricsRenderer };
