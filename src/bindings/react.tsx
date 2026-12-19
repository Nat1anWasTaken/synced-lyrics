import { createElement, forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties, type ReactNode } from 'react';
import { AmLyricsElement, defineAmLyrics, type LineClickDetail } from '../element.js';
import type { LyricsInput } from '../core/types.js';
import { AmLyricsBackgroundElement, defineAmLyricsBackground } from '../background-element.js';
import { BACKGROUND_DEFAULTS } from '../background/renderer.js';
import type { BackgroundImageSource, CrossOrigin } from '../background/image.js';

export interface AmLyricsProps {
  /** LRC / TTML text or the JSON model. */
  lyrics?: LyricsInput | null;
  /** Follow an `<audio>` or `<video>` element. */
  media?: HTMLMediaElement | null;
  /** Controlled time in seconds. Each change seeks (use `syncTime` on the ref for coarse external clocks). */
  currentTime?: number;
  /** Controlled play state for the internal clock. */
  playing?: boolean;
  /** Start playing from 0 as soon as lyrics are set (internal clock only). */
  autoplay?: boolean;
  playbackRate?: number;
  interludeMinGap?: number;
  timeOffset?: number;
  seekOnClick?: boolean;
  /** Font stack, e.g. `'"Inter", sans-serif'`. Defaults to SF Pro / PingFang, then Noto Sans. */
  fontFamily?: string;
  /**
   * Lyric font size; every measurement scales with it. By default it follows the component's
   * box (34px × min(width / 402, height / 711), 16–128px); set it to pin the size.
   */
  fontSize?: string | number;
  className?: string;
  style?: CSSProperties;
  onLineClick?: (detail: LineClickDetail, event: CustomEvent<LineClickDetail>) => void;
  onActiveChange?: (detail: { index: number; time: number }) => void;
}

defineAmLyrics();

/** React wrapper around `<am-lyrics>`. The ref is the element itself. */
export const AmLyrics = forwardRef<AmLyricsElement, AmLyricsProps>(function AmLyrics(props, ref) {
  const el = useRef<AmLyricsElement>(null);
  useImperativeHandle(ref, () => el.current!, []);
  const handlers = useRef(props);
  handlers.current = props;

  useEffect(() => {
    const node = el.current!;
    const click = (e: Event) => handlers.current.onLineClick?.((e as CustomEvent<LineClickDetail>).detail, e as CustomEvent<LineClickDetail>);
    const change = (e: Event) => handlers.current.onActiveChange?.((e as CustomEvent).detail);
    node.addEventListener('lineclick', click);
    node.addEventListener('activechange', change);
    return () => {
      node.removeEventListener('lineclick', click);
      node.removeEventListener('activechange', change);
    };
  }, []);

  const { lyrics, media, currentTime, playing, playbackRate, interludeMinGap, timeOffset, seekOnClick } = props;
  useEffect(() => {
    el.current!.renderer.setOptions({ interludeMinGap, timeOffset, seekOnClick });
  }, [interludeMinGap, timeOffset, seekOnClick]);
  useEffect(() => {
    el.current!.lyrics = lyrics ?? null;
  }, [lyrics]);
  useEffect(() => {
    el.current!.media = media ?? null;
  }, [media]);
  useEffect(() => {
    if (currentTime != null) el.current!.currentTime = currentTime;
  }, [currentTime]);
  useEffect(() => {
    if (playing != null) el.current!.playing = playing;
  }, [playing]);
  useEffect(() => {
    if (playbackRate != null) el.current!.playbackRate = playbackRate;
  }, [playbackRate]);
  // React 17/18 and 19 treat className/boolean attributes on custom elements differently; set them directly.
  useEffect(() => {
    el.current!.className = props.className ?? '';
  }, [props.className]);
  useEffect(() => {
    el.current!.toggleAttribute('autoplay', !!props.autoplay);
    if (props.autoplay && el.current!.rawLyrics != null && !props.media) el.current!.play();
  }, [props.autoplay]);

  const style: Record<string, string | number | undefined> = { ...(props.style as Record<string, string | number>) };
  if (props.fontFamily) style['--am-lyrics-font-family'] = props.fontFamily;
  if (props.fontSize != null) style['--am-lyrics-font-size'] = typeof props.fontSize === 'number' ? `${props.fontSize}px` : props.fontSize;
  return createElement('am-lyrics', { ref: el, style });
});

export interface AmLyricsBackgroundProps {
  /** Image URL (album art). */
  src?: string;
  /** The image itself: URL, Blob, `<img>`, canvas, ImageBitmap, VideoFrame or ImageData. Takes precedence over `src`. */
  image?: BackgroundImageSource | null;
  /** Animation speed multiplier; 0 holds still. Default 1. */
  speed?: number;
  /** Multiplies the colour. Default 0.65. */
  brightness?: number;
  /** Default 1.1. */
  saturation?: number;
  /** Blur σ as a fraction of the longer side. Default 0.08. */
  blur?: number;
  /** Crossfade between images, seconds. Default 1. */
  transition?: number;
  /** Canvas pixels per CSS pixel. Default 1 (looks the same as devicePixelRatio, for a fraction of the work). */
  resolution?: number;
  crossOrigin?: CrossOrigin;
  /** Default true. */
  playing?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Shown on top of the background, e.g. `<AmLyrics>`. */
  children?: ReactNode;
  onLoad?: () => void;
  onError?: (error: unknown) => void;
}

defineAmLyricsBackground();

/** React wrapper around `<am-lyrics-background>`. The ref is the element itself. */
export const AmLyricsBackground = forwardRef<AmLyricsBackgroundElement, AmLyricsBackgroundProps>(function AmLyricsBackground(props, ref) {
  const el = useRef<AmLyricsBackgroundElement>(null);
  useImperativeHandle(ref, () => el.current!, []);
  const handlers = useRef(props);
  handlers.current = props;

  useEffect(() => {
    const node = el.current!;
    const load = () => handlers.current.onLoad?.();
    const error = (e: Event) => handlers.current.onError?.((e as CustomEvent).detail?.error);
    node.addEventListener('load', load);
    node.addEventListener('error', error);
    return () => {
      node.removeEventListener('load', load);
      node.removeEventListener('error', error);
    };
  }, []);

  const { src, image, speed, brightness, saturation, blur, transition, resolution, crossOrigin, playing } = props;
  useEffect(() => {
    const D = BACKGROUND_DEFAULTS;
    el.current!.renderer.setOptions({
      speed: speed ?? D.speed,
      brightness: brightness ?? D.brightness,
      saturation: saturation ?? D.saturation,
      blur: blur ?? D.blur,
      transition: transition ?? D.transition,
      resolution: resolution ?? D.resolution,
      crossOrigin: crossOrigin === undefined ? D.crossOrigin : crossOrigin,
    });
  }, [speed, brightness, saturation, blur, transition, resolution, crossOrigin]);
  useEffect(() => {
    el.current!.image = image ?? src ?? null;
  }, [image, src]);
  useEffect(() => {
    el.current!.playing = playing ?? true;
  }, [playing]);
  useEffect(() => {
    el.current!.className = props.className ?? '';
  }, [props.className]);

  return createElement('am-lyrics-background', { ref: el, style: props.style }, props.children);
});

export { AmLyricsElement, AmLyricsBackgroundElement };
export type { LineClickDetail, BackgroundImageSource };
