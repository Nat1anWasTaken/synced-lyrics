/**
 * Turning whatever the caller passes into a small square canvas: the artwork
 * the background is made from. The background is blurred far beyond any
 * detail a 256 px image holds, so a larger texture would cost upload time and
 * memory and change nothing on screen.
 */

/** Anything `setImage` accepts. */
export type BackgroundImageSource = string | URL | Blob | ImageBitmap | HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | OffscreenCanvas | ImageData | SVGImageElement | VideoFrame;

/** `crossOrigin` for image URLs; `null` sends no CORS request (the image then can't be used by WebGL if it's cross-origin). */
export type CrossOrigin = '' | 'anonymous' | 'use-credentials' | null;

/** Side of the square artwork texture. */
export const ART_SIZE = 256;

export interface LoadOptions {
  /** `crossOrigin` for URLs. WebGL can only read cross-origin images served with CORS. Default `'anonymous'`. */
  crossOrigin?: CrossOrigin;
  signal?: AbortSignal;
}

type Drawable = CanvasImageSource;

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: HTMLCanvasElement | OffscreenCanvas): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D {
  const g = c.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!g) throw new Error('am-lyrics-background: 2D canvas unavailable');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  return g;
}

async function loadUrl(url: string, opts: LoadOptions): Promise<HTMLImageElement | ImageBitmap> {
  const co = opts.crossOrigin === undefined ? 'anonymous' : opts.crossOrigin;
  if (typeof Image === 'undefined') {
    // In a worker: fetch and decode off the main thread. Same CORS rules as <img crossorigin>.
    const res = await fetch(url, {
      mode: co == null ? 'no-cors' : 'cors',
      credentials: co === 'use-credentials' ? 'include' : 'same-origin',
      signal: opts.signal,
    });
    if (!res.ok && res.type !== 'opaque') throw new Error(`am-lyrics-background: failed to load image ${url} (${res.status})`);
    return createImageBitmap(await res.blob(), { imageOrientation: 'from-image' } as ImageBitmapOptions);
  }
  const img = new Image();
  if (co != null && !url.startsWith('data:') && !url.startsWith('blob:')) img.crossOrigin = co;
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch {
    throw new Error(`am-lyrics-background: failed to load image ${url}`);
  }
  return img;
}

function sizeOf(s: Drawable | ImageData): [number, number] {
  if (typeof HTMLImageElement !== 'undefined' && s instanceof HTMLImageElement) return [s.naturalWidth, s.naturalHeight];
  if (typeof HTMLVideoElement !== 'undefined' && s instanceof HTMLVideoElement) return [s.videoWidth, s.videoHeight];
  if (typeof VideoFrame !== 'undefined' && s instanceof VideoFrame) return [s.displayWidth, s.displayHeight];
  if (typeof SVGImageElement !== 'undefined' && s instanceof SVGImageElement) {
    const b = s.getBBox();
    return [b.width, b.height];
  }
  const r = s as { width: number; height: number };
  return [r.width, r.height];
}

/**
 * Centre-crop the source to a square and shrink it to `ART_SIZE`, halving at
 * most 2× per step so every source pixel contributes (a single large
 * downscale skips pixels in some browsers and leaves sparkle in the mips).
 */
export async function prepareArtwork(input: BackgroundImageSource, opts: LoadOptions = {}): Promise<HTMLCanvasElement | OffscreenCanvas> {
  let src: Drawable | ImageData;
  let close: (() => void) | undefined;
  if (typeof input === 'string' || input instanceof URL) {
    src = await loadUrl(String(input), opts);
    if (src instanceof ImageBitmap) {
      const bmp = src;
      close = () => bmp.close();
    }
  } else if (typeof Blob !== 'undefined' && input instanceof Blob) {
    const bmp = await createImageBitmap(input, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    src = bmp;
    close = () => bmp.close();
  } else {
    src = input as Drawable | ImageData;
  }
  opts.signal?.throwIfAborted();
  try {
    if (src instanceof ImageData) {
      const c = makeCanvas(src.width, src.height);
      ctx2d(c).putImageData(src, 0, 0);
      src = c;
    }
    const [w, h] = sizeOf(src);
    if (!(w > 0 && h > 0)) throw new Error('am-lyrics-background: image has no size');
    // Square centre crop, like a cover.
    let side = Math.min(w, h);
    let sx = (w - side) / 2;
    let sy = (h - side) / 2;
    let cur: Drawable = src;
    while (side > ART_SIZE * 2) {
      const next = Math.ceil(side / 2);
      const c = makeCanvas(next, next);
      ctx2d(c).drawImage(cur, sx, sy, side, side, 0, 0, next, next);
      cur = c;
      side = next;
      sx = sy = 0;
    }
    const out = makeCanvas(ART_SIZE, ART_SIZE);
    ctx2d(out).drawImage(cur, sx, sy, side, side, 0, 0, ART_SIZE, ART_SIZE);
    return out;
  } finally {
    close?.();
  }
}
