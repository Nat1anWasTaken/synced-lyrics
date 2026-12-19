// Import every entry point in plain Node (no DOM), as server-side rendering does,
// and check the public exports exist. Run after `npm run build`.
import assert from 'node:assert/strict';

const root = await import('../dist/index.js');
for (const name of ['LyricsRenderer', 'AmLyricsElement', 'defineAmLyrics', 'normalizeLyrics', 'parseLRC', 'parseTTML', 'parseTime', 'DEFAULT_FONT_FAMILY', 'constants', 'BackgroundRenderer', 'AmLyricsBackgroundElement', 'defineAmLyricsBackground', 'BACKGROUND_DEFAULTS', 'prepareArtwork']) {
  assert.ok(root[name], `synced-lyrics is missing export ${name}`);
}
assert.equal(root.parseLRC('[00:01.00]hello').lines[0].text, 'hello');

const element = await import('../dist/element.js');
assert.ok(element.AmLyricsElement && element.defineAmLyrics);

const background = await import('../dist/background.js');
assert.ok(background.AmLyricsBackgroundElement && background.defineAmLyricsBackground);

const react = await import('../dist/react.js');
assert.ok(react.AmLyrics, 'synced-lyrics/react is missing AmLyrics');
assert.ok(react.AmLyricsBackground, 'synced-lyrics/react is missing AmLyricsBackground');

const svelte = await import('../dist/svelte.js');
assert.equal(typeof svelte.amLyrics, 'function', 'synced-lyrics/svelte is missing amLyrics');
assert.equal(typeof svelte.amLyricsBackground, 'function', 'synced-lyrics/svelte is missing amLyricsBackground');

console.log('smoke: all entry points import cleanly without a DOM');
