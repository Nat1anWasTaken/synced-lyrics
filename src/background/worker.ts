/**
 * Worker entry: owns the OffscreenCanvas and runs the frame loop on the
 * worker's own requestAnimationFrame, so the background keeps the display's
 * refresh rate however busy the page's main thread is. Bundled into a string
 * at build time and started from a blob URL.
 */
import { BackgroundEngine } from './engine.js';
import { prepareArtwork } from './image.js';
import type { FromWorker, ToWorker } from './protocol.js';

const scope = self as unknown as {
  postMessage(m: FromWorker): void;
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
  requestAnimationFrame?: (cb: () => void) => number;
  cancelAnimationFrame?: (h: number) => void;
};

let engine: BackgroundEngine | null = null;
let latest = 0;

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') {
    const raf = scope.requestAnimationFrame;
    if (typeof raf !== 'function') {
      scope.postMessage({ type: 'ready', ok: false, reason: 'no requestAnimationFrame in workers' });
      return;
    }
    try {
      engine = new BackgroundEngine(m.canvas, m.options, {
        now: () => performance.now() / 1000,
        raf: (cb) => raf.call(scope, cb),
        caf: (h) => scope.cancelAnimationFrame?.call(scope, h),
        shown: (id) => scope.postMessage({ type: 'shown', id }),
        error: (error, id) => scope.postMessage({ type: 'error', id, message: String((error as Error)?.message ?? error) }),
      });
    } catch (error) {
      scope.postMessage({ type: 'ready', ok: false, reason: String(error) });
      return;
    }
    if (!engine.webgl) {
      scope.postMessage({ type: 'ready', ok: false, reason: 'no WebGL2 in workers' });
      return;
    }
    engine.setPlaying(m.playing);
    engine.setVisible(m.visible);
    engine.setReducedMotion(m.reducedMotion);
    engine.time = m.time;
    engine.setSize(m.size[0], m.size[1]);
    scope.postMessage({ type: 'ready', ok: true });
    return;
  }
  if (!engine) return;
  switch (m.type) {
    case 'options':
      engine.setOptions(m.options);
      break;
    case 'size':
      engine.setSize(m.w, m.h);
      break;
    case 'image':
      void showImage(m.id, m.source, m.crossOrigin);
      break;
    case 'playing':
      engine.setPlaying(m.value);
      break;
    case 'visible':
      engine.setVisible(m.value);
      break;
    case 'reducedMotion':
      engine.setReducedMotion(m.value);
      break;
    case 'time':
      engine.time = m.value;
      break;
    case 'suspend':
      engine.suspend();
      break;
    case 'resume':
      engine.resume();
      break;
    case 'destroy':
      engine.destroy();
      engine = null;
      break;
  }
};

async function showImage(id: number, source: Extract<ToWorker, { type: 'image' }>['source'], crossOrigin: Extract<ToWorker, { type: 'image' }>['crossOrigin']) {
  latest = id;
  if (source == null) {
    engine?.setImage(null, id);
    return;
  }
  try {
    const art = await prepareArtwork(source, { crossOrigin });
    if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) source.close();
    if (id === latest) engine?.setImage(art, id);
  } catch (error) {
    if (id === latest) scope.postMessage({ type: 'error', id, message: String((error as Error)?.message ?? error) });
  }
}
