import { createElement, forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties, type ReactNode } from 'react';
import { AmLyricsElement, defineAmLyrics, type LineClickDetail } from '../element.js';
import type { LyricsInput } from '../core/types.js';
import { AmLyricsBackgroundElement, defineAmLyricsBackground } from '../background-element.js';
import { BACKGROUND_DEFAULTS } from '../background/renderer.js';
import type { BackgroundImageSource, CrossOrigin } from '../background/image.js';
import { AmIconButtonElement, defineAmIconButton } from '../icon-button.js';
import { AmProgressElement, defineAmProgress, type ScrubDetail } from '../progress.js';
import { AmCoverElement, defineAmCover } from '../cover.js';
import { AmSongInfoElement, defineAmSongInfo } from '../song-info.js';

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
  /** Show lines' translations under them. Default true. */
  showTranslation?: boolean;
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

  const { lyrics, media, currentTime, playing, playbackRate, interludeMinGap, timeOffset, seekOnClick, showTranslation } = props;
  useEffect(() => {
    el.current!.renderer.setOptions({ interludeMinGap, timeOffset, seekOnClick });
  }, [interludeMinGap, timeOffset, seekOnClick]);
  // Through the attribute, which the element reads back whenever another attribute changes;
  // leaving the prop out restores the default (shown).
  useEffect(() => {
    el.current!.toggleAttribute('no-translation', showTranslation === false);
  }, [showTranslation]);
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

/* ------------------------------------------------------------ controls */

defineAmIconButton();
defineAmProgress();
defineAmCover();
defineAmSongInfo();

/** Keep a ref to the latest props so listeners added once see current handlers. */
function useLatest<T>(v: T) {
  const r = useRef(v);
  r.current = v;
  return r;
}

/** Set an attribute directly (React 17/18 and 19 differ on custom elements). */
function useAttr(el: { current: HTMLElement | null }, name: string, value: string | boolean | number | null | undefined) {
  useEffect(() => {
    const node = el.current!;
    if (value == null || value === false) node.removeAttribute(name);
    else node.setAttribute(name, value === true ? '' : String(value));
  }, [name, value]);
}

export interface AmIconButtonProps {
  /** `play`, `pause`, `forward`/`next`, `backward`/`previous`, or a name given to `defineIcon`. */
  icon: string;
  /** Accessible name; defaults from the icon. */
  label?: string;
  disabled?: boolean;
  /** Side of the button (default 61.6px, the phone's size in pt). */
  size?: string | number;
  className?: string;
  style?: CSSProperties;
  onClick?: (event: MouseEvent) => void;
}

/** React wrapper around `<am-icon-button>`. The ref is the element itself. */
export const AmIconButton = forwardRef<AmIconButtonElement, AmIconButtonProps>(function AmIconButton(props, ref) {
  const el = useRef<AmIconButtonElement>(null);
  useImperativeHandle(ref, () => el.current!, []);
  const latest = useLatest(props);
  useEffect(() => {
    const node = el.current!;
    const click = (e: MouseEvent) => latest.current.onClick?.(e);
    node.addEventListener('click', click);
    return () => node.removeEventListener('click', click);
  }, []);
  useAttr(el, 'icon', props.icon);
  useAttr(el, 'label', props.label);
  useAttr(el, 'disabled', !!props.disabled);
  useAttr(el, 'class', props.className);
  const style: Record<string, string | number | undefined> = { ...(props.style as Record<string, string | number>) };
  if (props.size != null) style['--am-icon-button-size'] = typeof props.size === 'number' ? `${props.size}px` : props.size;
  return createElement('am-icon-button', { ref: el, style });
});

export interface AmProgressProps {
  /** Follow an `<audio>` or `<video>` element (then the props below are ignored). */
  media?: HTMLMediaElement | null;
  duration?: number;
  /** Each change moves the bar there. */
  currentTime?: number;
  playing?: boolean;
  playbackRate?: number;
  /** Seek to the tapped point on a tap (the phone only seeks by dragging). */
  seekOnTap?: boolean;
  disabled?: boolean;
  label?: string;
  /** 1 = the phone's size in pt. */
  scale?: number;
  className?: string;
  style?: CSSProperties;
  onScrubStart?: (detail: ScrubDetail) => void;
  onScrub?: (detail: ScrubDetail) => void;
  onScrubEnd?: (detail: ScrubDetail) => void;
  /** Call `event.preventDefault()` to seek yourself instead of seeking `media`. */
  onSeek?: (detail: ScrubDetail, event: CustomEvent<ScrubDetail>) => void;
}

/** React wrapper around `<am-progress>`. The ref is the element itself. */
export const AmProgress = forwardRef<AmProgressElement, AmProgressProps>(function AmProgress(props, ref) {
  const el = useRef<AmProgressElement>(null);
  useImperativeHandle(ref, () => el.current!, []);
  const latest = useLatest(props);
  useEffect(() => {
    const node = el.current!;
    const on: [string, (e: Event) => void][] = [
      ['scrubstart', (e) => latest.current.onScrubStart?.((e as CustomEvent<ScrubDetail>).detail)],
      ['scrub', (e) => latest.current.onScrub?.((e as CustomEvent<ScrubDetail>).detail)],
      ['scrubend', (e) => latest.current.onScrubEnd?.((e as CustomEvent<ScrubDetail>).detail)],
      ['seek', (e) => latest.current.onSeek?.((e as CustomEvent<ScrubDetail>).detail, e as CustomEvent<ScrubDetail>)],
    ];
    for (const [t, f] of on) node.addEventListener(t, f);
    return () => {
      for (const [t, f] of on) node.removeEventListener(t, f);
    };
  }, []);
  const { media, duration, currentTime, playing, playbackRate } = props;
  useEffect(() => {
    el.current!.media = media ?? null;
  }, [media]);
  useEffect(() => {
    if (duration != null) el.current!.duration = duration;
  }, [duration]);
  useEffect(() => {
    if (currentTime != null) el.current!.currentTime = currentTime;
  }, [currentTime]);
  useEffect(() => {
    if (playing != null && !media) el.current!.playing = playing;
  }, [playing, media]);
  useEffect(() => {
    if (playbackRate != null && !media) el.current!.playbackRate = playbackRate;
  }, [playbackRate, media]);
  useAttr(el, 'seek-on-tap', !!props.seekOnTap);
  useAttr(el, 'disabled', !!props.disabled);
  useAttr(el, 'label', props.label);
  useAttr(el, 'class', props.className);
  const style: Record<string, string | number | undefined> = { ...(props.style as Record<string, string | number>) };
  if (props.scale != null) style['--am-progress-scale'] = props.scale;
  return createElement('am-progress', { ref: el, style });
});

export interface AmCoverProps {
  src?: string;
  srcSet?: string;
  sizes?: string;
  alt?: string;
  loading?: 'lazy' | 'eager';
  crossOrigin?: '' | 'anonymous' | 'use-credentials';
  /** Side of the cover; or set `width` through `style`. */
  size?: string | number;
  className?: string;
  style?: CSSProperties;
}

/** React wrapper around `<am-cover>`. The ref is the element itself. */
export const AmCover = forwardRef<AmCoverElement, AmCoverProps>(function AmCover(props, ref) {
  const el = useRef<AmCoverElement>(null);
  useImperativeHandle(ref, () => el.current!, []);
  useAttr(el, 'src', props.src);
  useAttr(el, 'srcset', props.srcSet);
  useAttr(el, 'sizes', props.sizes);
  useAttr(el, 'alt', props.alt);
  useAttr(el, 'loading', props.loading);
  useAttr(el, 'crossorigin', props.crossOrigin);
  useAttr(el, 'class', props.className);
  const style: Record<string, string | number | undefined> = { ...(props.style as Record<string, string | number>) };
  if (props.size != null) style['--am-cover-size'] = typeof props.size === 'number' ? `${props.size}px` : props.size;
  return createElement('am-cover', { ref: el, style });
});

export interface AmSongInfoProps {
  song?: string;
  artist?: string;
  /** `compact` (default): the header over the lyrics. `large`: under the full-size artwork. */
  variant?: 'compact' | 'large';
  /** 1 = the phone's size in pt. */
  scale?: number;
  className?: string;
  style?: CSSProperties;
}

/** React wrapper around `<am-song-info>`. The ref is the element itself. */
export const AmSongInfo = forwardRef<AmSongInfoElement, AmSongInfoProps>(function AmSongInfo(props, ref) {
  const el = useRef<AmSongInfoElement>(null);
  useImperativeHandle(ref, () => el.current!, []);
  useAttr(el, 'song', props.song);
  useAttr(el, 'artist', props.artist);
  useAttr(el, 'variant', props.variant);
  useAttr(el, 'class', props.className);
  const style: Record<string, string | number | undefined> = { ...(props.style as Record<string, string | number>) };
  if (props.scale != null) style['--am-song-info-scale'] = props.scale;
  return createElement('am-song-info', { ref: el, style });
});

export { AmIconButtonElement, AmProgressElement, AmCoverElement, AmSongInfoElement };
export type { ScrubDetail };
