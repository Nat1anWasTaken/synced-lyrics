export { LyricsRenderer } from './core/renderer.js';
export type { RendererOptions, LineClickDetail } from './core/renderer.js';
export { normalizeLyrics, parseLRC, parseTTML, parseTime } from './core/parse.js';
export type { Lyrics, LyricLine, LyricSyllable, LyricsInput, LyricLineInput, LineAlign } from './core/types.js';
export { DEFAULT_FONT_FAMILY } from './core/styles.js';
export * as constants from './core/constants.js';
export { AmLyricsElement, defineAmLyrics } from './element.js';
