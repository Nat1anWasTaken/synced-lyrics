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

for (const [entry, names] of [
  ['icon-button', ['AmIconButtonElement', 'defineAmIconButton']],
  ['progress', ['AmProgressElement', 'defineAmProgress', 'formatTime']],
  ['cover', ['AmCoverElement', 'defineAmCover']],
  ['song-info', ['AmSongInfoElement', 'defineAmSongInfo']],
]) {
  const m = await import(`../dist/${entry}.js`);
  for (const n of names) assert.ok(m[n], `synced-lyrics/${entry} is missing ${n}`);
}
for (const name of ['watchIdle', 'AmIconButtonElement', 'AmProgressElement', 'AmCoverElement', 'AmSongInfoElement', 'ICONS', 'defineIcon']) assert.ok(root[name], `synced-lyrics is missing export ${name}`);

const react = await import('../dist/react.js');
for (const name of ['AmLyrics', 'AmLyricsBackground', 'AmIconButton', 'AmProgress', 'AmCover', 'AmSongInfo']) assert.ok(react[name], `synced-lyrics/react is missing ${name}`);

const svelte = await import('../dist/svelte.js');
assert.equal(typeof svelte.amLyrics, 'function', 'synced-lyrics/svelte is missing amLyrics');
assert.equal(typeof svelte.amLyricsBackground, 'function', 'synced-lyrics/svelte is missing amLyricsBackground');

console.log('smoke: all entry points import cleanly without a DOM');
