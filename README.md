# synced-lyrics

Apple Music style time-synced lyrics as a framework-agnostic web component (`<am-lyrics>`), with React and Svelte bindings.

Not affiliated with or endorsed by Apple. "Apple Music" describes the visual style this component recreates.

Every motion and visual constant was measured frame by frame from 60 fps screen recordings of Apple Music on an iPhone, then checked by rendering the component at the phone's resolution and comparing it with the recorded frames. The measured values and how each was obtained are in [`src/core/constants.ts`](src/core/constants.ts).

## Install

```bash
npm install synced-lyrics
```

Or without a bundler, from a CDN (exposes `window.SyncedLyrics` and registers `<am-lyrics>`):

```html
<script src="https://cdn.jsdelivr.net/npm/synced-lyrics"></script>
```

### Web component

```js
import 'synced-lyrics/element'; // registers <am-lyrics>
```

```html
<am-lyrics src="/song.ttml" autoplay style="height: 600px"></am-lyrics>
```

```js
const el = document.querySelector('am-lyrics');
el.lyrics = lrcOrTtmlTextOrJson;   // any supported format; see below
el.media = document.querySelector('audio');   // follow an <audio>/<video>
// or drive the built-in clock:
el.play(); el.pause(); el.seek(42.5); el.currentTime = 10;
// or follow an external player that reports its position now and then:
el.syncTime(player.position, player.isPlaying);
el.addEventListener('lineclick', (e) => console.log(e.detail)); // { index, line, time }; cancel to stop the seek
```

| Attribute | Meaning |
| --- | --- |
| `src` | URL of an LRC, TTML or JSON file |
| `autoplay` | Start the internal clock as soon as lyrics are set |
| `time` | Seek to this many seconds |
| `interlude-min-gap` | Gap in seconds that shows the breathing dots (default 4) |
| `time-offset` | Seconds added to the clock (positive shows lyrics earlier) |
| `no-seek-on-click` | Clicking a line only fires `lineclick` |
| `font-family` | Shortcut for `--am-lyrics-font-family` |

Properties: `lyrics`, `media`, `currentTime`, `playing`, `playbackRate`, `activeLineIndex`, `renderer`.
Methods: `play()`, `pause()`, `seek(t)`, `syncTime(t, playing?)`, `appendLines(lines)`.
Events: `lineclick`, `activechange`.

### React

```tsx
import { AmLyrics } from 'synced-lyrics/react';

<AmLyrics
  lyrics={ttml}
  media={audioRef.current}
  fontFamily='"Inter", "Noto Sans", sans-serif'
  fontSize={28}
  onLineClick={(d) => console.log(d.time)}
  style={{ height: 600 }}
/>
```

Props: `lyrics`, `media`, `currentTime`, `playing`, `autoplay`, `playbackRate`, `interludeMinGap`, `timeOffset`, `seekOnClick`, `fontFamily`, `fontSize`, `className`, `style`, `onLineClick`, `onActiveChange`. The ref is the `<am-lyrics>` element.

### Svelte

```svelte
<script>
  import AmLyrics from 'synced-lyrics/svelte/AmLyrics.svelte';
  import { amLyrics } from 'synced-lyrics/svelte';
</script>

<AmLyrics lyrics={ttml} media={audio} fontSize={30} on:lineclick={(e) => console.log(e.detail)} />

<!-- or, with no wrapper element: -->
<div style="height: 600px" use:amLyrics={{ lyrics: ttml, media: audio }}></div>
```

The component works in Svelte 4 and in Svelte 5 (non-runes mode). The action works in Svelte 3, 4 and 5.

All entry points import safely during server-side rendering (Next.js, SvelteKit, Nuxt); the element only does work in the browser. The React binding is marked `"use client"`.

### Anything else

`LyricsRenderer` is the engine behind all of the above. It renders into any element:

```js
import { LyricsRenderer } from 'synced-lyrics';
const r = new LyricsRenderer(container, { interludeMinGap: 4 });
r.setLyrics(lyrics);
r.attachMedia(audio);
```

For your own render loop, pass `{ autoFrame: false }` and call `r.renderFrame(nowSeconds)`.

## Lyrics formats

Pass a string (auto-detected) or the JSON model.

- **TTML** as served by Apple Music: `<p>` per line, `<span>` per syllable, whitespace between spans marks word boundaries, `ttm:agent` picks the singer (the second agent is right-aligned), `ttm:role="x-bg"` marks background vocals, and `<transliteration>` metadata becomes romanization.
- **LRC**, line-synced (`[mm:ss.xx]text`) or word-synced (`<mm:ss.xx>word`), with `[offset:±ms]`. Prefix a line's text with `v2:` to right-align it.
- **JSON**:

```js
{
  lines: [
    {
      start: 12.0, end: 13.6,          // seconds; default to the first/last syllable
      align: 'end',                    // optional: right-align (second singer)
      syllables: [                     // or `words`; omit for line-synced lyrics and give `text`
        { text: "Can't ", start: 12.0, end: 12.4 },   // trailing space ends a word
        { text: 'a', start: 12.8, end: 13.0 },        // no space: same word ("away")
        { text: 'way', start: 13.0, end: 13.6 },
      ],
      background: [{ text: 'away', start: 13.0, end: 13.6 }],   // optional background vocals
    },
    {
      start: 20, end: 22,
      syllables: [{ text: '달', roman: 'dal', start: 20, end: 20.5 }, /* … */],   // romanization per syllable
    },
  ],
}
```

CJK ideographs and kana count as one word per character, so lines can wrap between them. Hangul keeps its spaces like Latin.

## Fonts

The default stack is SF Pro, then PingFang, Apple SD Gothic Neo and Hiragino on Apple devices, falling back to Noto Sans and Noto Sans CJK elsewhere:

```
-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro", "PingFang TC", "PingFang SC", "PingFang HK",
"Apple SD Gothic Neo", "Hiragino Sans", "Noto Sans", "Noto Sans TC", "Noto Sans SC", "Noto Sans KR", "Noto Sans JP",
"Noto Sans CJK TC", "Noto Sans CJK SC", "Noto Sans CJK KR", "Noto Sans CJK JP", sans-serif
```

`-apple-system` and `BlinkMacSystemFont` resolve to SF Pro only on Apple platforms, so Windows, Linux and Android fall through to Noto rather than Segoe UI or Roboto. The component doesn't download fonts: load Noto Sans yourself (for example from Google Fonts) on platforms that lack it.

To use another font, set `--am-lyrics-font-family` (or the `fontFamily` prop / `font-family` attribute). SF Pro can't be bundled as a web font, so the result is pixel-identical to the iPhone only where the system provides SF Pro: macOS, iOS and iPadOS.

## Styling

| CSS custom property | Default | |
| --- | --- | --- |
| `--am-lyrics-font-family` | see above | |
| `--am-lyrics-font-size` | `34px` | Everything scales with this (Apple's lyric size is 34 pt) |
| `--am-lyrics-font-weight` | `640` | Matches SF Pro's stems in the recording |
| `--am-lyrics-color` | `#fff` | |
| `--am-lyrics-blend-mode` | `plus-lighter` | Lyrics add light to what's behind them, as on iOS. Use `normal` on light backgrounds |
| `--am-lyrics-anchor` | `2.2em` | Distance from the top to the active line |
| `--am-lyrics-fade-top` / `--am-lyrics-fade-bottom` | `1.87em` / `4.7em` | Edge fades |
| `--am-lyrics-padding-inline` | `0.95em` | |
| `--am-lyrics-letter-spacing` | `0.0074em` | |
| `--am-lyrics-hangul-baseline-shift` | `-0.018em` | |

The component is transparent. Put it over your own background (album art, gradient); the additive blend needs something behind it to light up.

## What it reproduces

All values are measured from the recordings unless marked otherwise.

- **Type and layout.** SF Pro 34 pt at weight 640 with +0.25 pt letter-spacing, 41.19 pt rows and 24.6 pt between lines. Lines wrap at 85 % of the text column and sit 32.3 pt from the edges. The second singer's lines are right-aligned. Romanization is SF Pro Semibold 20 pt, 28 pt below the main baseline, with each word laid out as a column.
- **Color.** Text is composited additively (`plus-lighter`). Unsung text is 0.337 × white, sung text white, and inactive lines 0.165 × white.
- **Word fill.** A 30 pt linear ramp trails a leading edge that sweeps each syllable at constant speed. Past the word's end it keeps moving at the same speed, so the last word of a line is still mid-sweep when the line ends, as on the phone.
- **Lift.** Sung words rise 2 pt, following the sweep with τ = 0.415 s smoothing. Romanization stays put.
- **Inactive lines.** Scaled to 98 % about their text edge. Blur σ is 1.8, 2.7 and 3.7 pt at distance 1, 2 and 3, capped at 4.2 pt; lines already sung use 3 pt.
- **Transitions.** They fire when the active line ends, not when the next one starts. The highlight switches off in one frame. Blur changes linearly over 0.12 s; opacity and scale ease over 0.5 s. Each line moves on its own damped spring, starting 50 ms after the line above. The spring's response is 0.75 × the time until the next line starts, clamped to 0.48–0.72 s, so short gaps get snappier springs (damping 0.90 down to 0.83). The fits match the recordings to under 0.7 px RMS.
- **Interlude dots.** Shown for gaps of 4 s or more (the threshold is an assumption; the recordings only show the intro). The three dots breathe between 10.9 and 14.5 pt on a 4.3 s cycle and fill one after another. They swell, shrink to 65 % and fade before handing over to the next line 0.42 s before it starts. Position and size match within 1 device px, brightness within 0.05.
- **Interaction.** Pressing a line shows a rounded highlight; releasing seeks to that line. Scrolling by wheel or touch clears all blur, and auto-follow resumes after 3 s idle (the idle time is an estimate).

Background vocals are implemented but don't appear in the recordings, so their size and timing are not measured. Apple's emphasis effect for long held words also doesn't appear, so it isn't implemented.

### How it was checked

A test page renders the component at 402×874 CSS px with device scale 3, the phone's exact geometry, and steps a deterministic clock at 60 fps. Screenshots were compared with the recorded frames at their exact timestamps:

- Latin line edges agree within 1–2 device px (under 1 pt), including right-aligned lines.
- Romanized Korean columns agree within 2–6 device px. The remainder comes from Hangul glyph bearings that differ between iOS's and macOS's copies of Apple SD Gothic Neo.
- Brightness of each line agrees within ±8 %.
- Spring trajectories agree up to Apple's own ±15 ms jitter in when a transition starts.

## Performance

The work is arranged so the main thread sleeps while lyrics play:

- Nothing ever triggers layout or paint per frame. Lines move with `transform`, dim with `opacity` and blur with `filter`; the GPU compositor applies all three.
- The word sweep is a mask that moves right while the text inside moves left by the same amount. Only transforms change, so nothing is repainted.
- While a line is sung, its fills and lifts run as Web Animations on the compositor, as do the interlude dots. Every animation of a line spans the same interval, because animations that start or end one by one make Chrome wake the main thread.
- Between line changes the renderer schedules a single timer for the next hand-over instead of running `requestAnimationFrame`. Springs run on the main thread only for the ~0.7 s of a transition.
- Paused, nothing runs. Off-screen lines are `display: none`.

Measured in headless Chrome (Performance.getMetrics):

| State | Style recalcs | Layouts | Paints | Main-thread busy |
| --- | --- | --- | --- | --- |
| Singing a line | under 1/s | 0 | 0 | about 0.4 % |
| Interlude dots | 0/s | 0 | 0 | about 0 % |
| Paused | 0 | 0 | 0 | 0 % |
| Line transition (~0.7 s) | 60/s | a few | a few | about 7 % during the transition |

Pass `{ compositor: false }` to the renderer to drive everything from `requestAnimationFrame` instead.

## Accessibility

The animated lines are `aria-hidden`. A visually hidden ordered list carries the full lyrics, with `aria-current` on the active line. With `prefers-reduced-motion`, lines move on a short critically damped spring with no stagger, and words don't lift.

## Layout of the source

```
src/core/constants.ts   every measured value, with how it was measured
src/core/renderer.ts    engine: layout, springs, state transitions, fills, dots, input
src/core/spring.ts      closed-form damped spring and tweens
src/core/parse.ts       LRC / enhanced LRC / TTML / JSON
src/core/styles.ts      CSS (prefixed aml-, works with or without shadow DOM)
src/element.ts          <am-lyrics>
src/bindings/           React component, Svelte action and component
demo/                   demo page with original sample lyrics
test/                   unit tests (node:test)
```

## Development

```bash
npm install
npm run build          # dist/: ESM, IIFE, type declarations, Svelte component
npm test               # parser and spring unit tests
npm run smoke          # import every entry point without a DOM (SSR safety)
npm run lint:package   # publint + "are the types wrong"
npx http-server -c-1 -p 5173 .   # then open http://localhost:5173/demo/
```

## Releasing

Releases go through a release pull request, the way [release-plz](https://release-plz.dev) does it for Rust crates. Every push to `main` runs CI ([`.github/workflows/release.yml`](.github/workflows/release.yml)). When it passes, [release-please](https://github.com/googleapis/release-please) reads the [Conventional Commit](https://www.conventionalcommits.org) messages since the last release:

| Commit | Release |
| --- | --- |
| `fix: …`, `perf: …` | patch (1.0.**1**) |
| `feat: …` | minor (1.**1**.0) |
| `feat!: …` or a `BREAKING CHANGE:` footer | major (**2**.0.0) |
| `docs:`, `chore:`, `test:`, `ci:`, `refactor:`, `style:` | none |

If anything releasable landed, it opens a pull request titled `chore(main): release x.y.z`, or updates the one already open. That pull request bumps the version in `package.json`, `package-lock.json` and `.release-please-manifest.json` and adds the release notes to `CHANGELOG.md`; edit them there if you like. Nothing is published until you merge it. The merge runs CI on `main` again, and this time release-please tags the commit and creates the GitHub release, and the workflow publishes that commit to npm with provenance.

To release a specific version instead, put a `Release-As: 2.0.0` footer in a commit message on `main`. The settings are in [`release-please-config.json`](release-please-config.json).

GitHub doesn't run workflows for pull requests opened with the default `GITHUB_TOKEN`, so the release pull request shows no CI checks. Its content is only the version bump and changelog, and `main` is checked again after the merge, before anything is published. If branch protection requires the checks, add a `RELEASE_PLEASE_TOKEN` repository secret (a fine-grained personal access token with read and write access to contents and pull requests on this repository) and the workflow uses it instead. With the default token, also turn on "Allow GitHub Actions to create and approve pull requests" under Settings → Actions → General, or release-please can't open the pull request.

npm authentication uses trusted publishing (OIDC), so no token is stored once it's set up. On npmjs.com, open the package's settings and add a trusted publisher: GitHub Actions, user `Nat1anWasTaken`, repository `synced-lyrics`, workflow `release.yml`. Until then, an `NPM_TOKEN` repository secret (an npm granular access token with publish rights) is used instead. Delete it once trusted publishing works.
