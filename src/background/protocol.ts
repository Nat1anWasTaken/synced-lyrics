import type { EngineOptions } from './engine.js';
import type { CrossOrigin } from './image.js';

/** What can cross into the worker: a URL it fetches itself, or decoded pixels. */
export type WorkerImage = string | Blob | ImageBitmap | ImageData;

export type ToWorker =
  | { type: 'init'; canvas: OffscreenCanvas; options: EngineOptions; size: [number, number]; playing: boolean; visible: boolean; reducedMotion: boolean; time: number }
  | { type: 'options'; options: Partial<EngineOptions> }
  | { type: 'size'; w: number; h: number }
  | { type: 'image'; id: number; source: WorkerImage | null; crossOrigin: CrossOrigin }
  | { type: 'playing' | 'visible' | 'reducedMotion'; value: boolean }
  | { type: 'time'; value: number }
  | { type: 'suspend' | 'resume' | 'destroy' };

export type FromWorker =
  | { type: 'ready'; ok: boolean; reason?: string }
  | { type: 'shown'; id: number }
  | { type: 'error'; id: number; message: string };
