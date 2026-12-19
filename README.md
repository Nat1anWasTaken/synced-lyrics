# synced-lyrics

Apple Music style time-synced lyrics as a framework-agnostic web component (`<am-lyrics>`), and the flowing album-art background that goes behind them (`<am-lyrics-background>`), with React and Svelte bindings.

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

The element fills whatever box you give it (it's 200 px tall if nothing sets its height) and adapts to that box's size; see [Sizing](#sizing).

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

## Sizing

The component works at any size and keeps adapting while its box is resized. Every length (padding, row pitch, line gap, anchor, fades, dots, blur, lift, fill ramp) is in `em` of the lyric font size. By default the font size follows the component's own box, through container query units:

$$\text{font size} = \operatorname{clamp}\left(16\,\text{px},\ 34\,\text{px} \times \min\left(\frac{\text{width}}{402},\ \frac{\text{height}}{711}\right),\ 128\,\text{px}\right)$$

402 × 711 is the iPhone's lyrics view that every constant was measured in (402 pt wide, from under the 163 pt header to the bottom of the 874 pt screen). So:

- at 402 × 711 the component is the phone, at exactly 34 px;
- at other sizes with the same aspect ratio, it is the phone scaled uniformly (804 × 1422 is the phone at 2×);
- a box wider than the phone's aspect ratio is limited by its height, so it shows as many lines as the phone; a taller box is limited by its width, so lines wrap as on the phone.

The anchor (where the active line sits) and the edge fades are capped at 25 %, 15 % and 30 % of the height, so short boxes such as a 200 px player bar keep a clear band for the active line. At the phone's proportions they're 10.5 %, 8.9 % and 22.5 %, so the caps don't apply there.

To pin the size, set `--am-lyrics-font-size` (or the `fontSize` prop): `34px` gives the phone's measurements in any box. The component re-measures on its own whenever its size, font size or anchor changes. Browsers without container query units (before Chrome 105, Safari 16 and Firefox 110) use 34 px.

## Styling

| CSS custom property | Default | |
| --- | --- | --- |
| `--am-lyrics-font-family` | see above | |
| `--am-lyrics-font-size` | follows the box (see [Sizing](#sizing)) | Set it to pin the size; everything scales with it (Apple's lyric size is 34 pt) |
| `--am-lyrics-min-font-size` / `--am-lyrics-max-font-size` | `16px` / `128px` | Bounds of the size that follows the box |
| `--am-lyrics-max-line-width` | none | Wrap lines narrower than 85 % of the column, e.g. `14em` on wide screens |
| `--am-lyrics-font-weight` | `640` | Matches SF Pro's stems in the recording |
| `--am-lyrics-color` | `#fff` | |
| `--am-lyrics-blend-mode` | `plus-lighter` | Lyrics add light to what's behind them, as on iOS. Use `normal` on light backgrounds |
| `--am-lyrics-anchor` | `min(2.2em, 25%)` | Distance from the top to the active line |
| `--am-lyrics-fade-top` / `--am-lyrics-fade-bottom` | `min(1.87em, 15%)` / `min(4.7em, 30%)` | Edge fades |
| `--am-lyrics-padding-inline` | `0.95em` | |
| `--am-lyrics-letter-spacing` | `0.0074em` | |
| `--am-lyrics-hangul-baseline-shift` | `-0.018em` | |

The component is transparent. Put it over a background: [`<am-lyrics-background>`](#background) makes Apple Music's flowing one from the album art, or use your own (gradient, image). The additive blend needs something behind it to light up.

## Background

`<am-lyrics-background>` turns an image, usually the album art, into Apple Music's flowing background: the artwork blurred far past recognition, slowly turning and drifting, and dimmed so white lyrics added on top stay readable. Give it an image and it does the rest: it decodes and shrinks the image, crossfades when the image changes, animates, pauses when off screen and stops when nothing moves.

```js
import 'synced-lyrics/background'; // registers <am-lyrics-background>
```

```html
<am-lyrics-background src="/cover.jpg" style="position: absolute; inset: 0">
  <am-lyrics src="/song.ttml" autoplay></am-lyrics>
</am-lyrics-background>
```

Children are shown on top of the background, and `<am-lyrics>` placed inside blends into it (`plus-lighter`), as on the phone. The element can also stand on its own behind other content.

```js
const bg = document.querySelector('am-lyrics-background');
bg.src = '/next-cover.jpg';          // crossfades once decoded
bg.image = fileInput.files[0];       // or a Blob/File, <img>, canvas, ImageBitmap, VideoFrame, ImageData
bg.image = null;                     // fade out
bg.pause(); bg.play();
bg.addEventListener('load', () => {}); // the image is on screen
bg.addEventListener('error', (e) => console.error(e.detail.error));
```

| Attribute | Default | |
| --- | --- | --- |
| `src` | | Image URL. Cross-origin images need CORS headers, as for any WebGL texture |
| `speed` | `1` | Animation speed; `0` holds still |
| `brightness` | `0.65` | Multiplies the colour. Measured against the recording: the phone dims the artwork to about 65 % |
| `saturation` | `1.1` | |
| `blur` | `0.08` | Gaussian σ as a fraction of the longer side |
| `transition` | `1` | Crossfade between images, seconds |
| `resolution` | `1` | Canvas pixels per CSS pixel. There is no detail finer than the blur, so 1 looks the same as `devicePixelRatio` for a fraction of the work |
| `crossorigin` | `anonymous` | `use-credentials` to send cookies with the image request |
| `paused` | | Hold the current frame |

Properties: `src`, `image`, `playing`, `renderer`. Methods: `play()`, `pause()`. Events: `load`, `error`.

With `prefers-reduced-motion`, the background holds still (images still crossfade). Pass `respectReducedMotion: false` to the renderer to keep it moving.

### React and Svelte

```tsx
import { AmLyrics, AmLyricsBackground } from 'synced-lyrics/react';

<AmLyricsBackground src={coverUrl} style={{ position: 'absolute', inset: 0 }}>
  <AmLyrics lyrics={ttml} media={audio} />
</AmLyricsBackground>
```

Props: `src`, `image`, `speed`, `brightness`, `saturation`, `blur`, `transition`, `resolution`, `crossOrigin`, `playing`, `className`, `style`, `children`, `onLoad`, `onError`. The ref is the element.

```svelte
<script>
  import AmLyricsBackground from 'synced-lyrics/svelte/AmLyricsBackground.svelte';
  import { amLyricsBackground } from 'synced-lyrics/svelte';
</script>

<AmLyricsBackground src={coverUrl} style="position: absolute; inset: 0">
  <AmLyrics lyrics={ttml} media={audio} />
</AmLyricsBackground>

<!-- or, drawing into an element of your own: -->
<div style="position: absolute; inset: 0" use:amLyricsBackground={{ image: coverUrl }}></div>
```

Without a framework, `new BackgroundRenderer(container, options)` draws into any positioned element; `setImage(source)` returns a promise that settles when the image is on screen.

### How it's drawn

Each frame is three WebGL2 passes:

1. **Scene.** Four copies of the artwork, layered and soft-edged, each turning and orbiting at its own slow rate, with a gentle low-frequency warp so they flow instead of turning rigidly. This is drawn into a tiny target, 63 texels along the longer side, because the result is about to be blurred: the artwork is shrunk to 256 px once, when it arrives, and sampled through its mipmaps.
2. **Blur.** A separable Gaussian of σ = 5 texels (8 % of the longer side), 8 bilinear fetches per direction, in half-float so it never rounds. The target has a 3σ margin on each side, so the edges blur over real content rather than a clamped border.
3. **Present.** The only pass that touches every canvas pixel: a cubic B-spline upscale (four bilinear fetches, C² smooth, so a 63-texel image stretched over a 4K screen shows no grid or creases), the brightness and saturation, and one step of triangular dither so dark gradients don't band.

Blending happens on the sRGB-encoded colours, as CSS does. In linear light the gold of a cover swallowed its black areas; perceptual blending keeps the deep shadows the phone shows. With the recording's artwork, the rendered background comes close to the phone's brightness distribution (5th/50th/95th percentile 28/46/62 against 35/49/66, in 8-bit levels, in a band of the screen without text) and its rate of change (0.7 levels per second at the edges, against 0.8).

### Performance

The frames are drawn **in a worker**, into an `OffscreenCanvas`, on the worker's own `requestAnimationFrame`. The page's main thread does nothing per frame, so the background keeps the display's refresh rate (120 Hz, 144 Hz and up) however busy the page is: in a trace with the main thread blocked for one second, the worker kept drawing while a main-thread renderer froze for the whole second. The image is fetched and decoded in the worker as well; an `<img>` or canvas is copied into an `ImageBitmap` and handed over. The worker is inlined in the bundle and started from a blob URL, so it needs no bundler set-up. Where a worker can't draw (no `OffscreenCanvas` WebGL2, or a Content Security Policy without `worker-src blob:`), the same engine runs on the main thread; without WebGL2 at all, a static CSS-blurred image is shown.

Per frame the GPU draws the 63-texel scene (one texture fetch per copy), two blur passes over it, and one full-screen pass of four fetches from a texture small enough to stay in cache. The frame loop allocates nothing. It runs only while something changes: paused with no crossfade, scrolled off screen, or in a hidden tab, no frames are drawn at all. A lost WebGL context is restored, with its images, by itself.

Measured in headless Chrome with software rendering (SwiftShader on 4 CPU cores, so far slower than any GPU; the frame time is almost all the present pass, rasterized on the CPU):

| Canvas | Main thread per frame | Whole frame, software GPU |
| --- | --- | --- |
| 402 × 874 | 0.10 ms | 11 ms |
| 1920 × 1080 | 0.09 ms | 52 ms |
| 3840 × 2160 | 0.10 ms | 198 ms |

No real GPU was available to measure on. On one, the present pass is a few million fetches from a cached texture and one write per pixel, which should take well under a millisecond even at 4K. If it doesn't, `resolution` below 1 draws fewer pixels and lets the compositor scale them up, at no visible cost to an image this smooth.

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

Background vocals are implemented and fill as they're sung, but don't appear in the recordings, so their size and timing are not measured. Apple's emphasis effect for long held words also doesn't appear, so it isn't implemented.

### How it was checked

A test page renders the component at 402×874 CSS px with device scale 3, the phone's exact geometry, and steps a deterministic clock at 60 fps. Screenshots were compared with the recorded frames at their exact timestamps:

- Latin line edges agree within 1–2 device px (under 1 pt), including right-aligned lines.
- Romanized Korean columns agree within 2–6 device px. The remainder comes from Hangul glyph bearings that differ between iOS's and macOS's copies of Apple SD Gothic Neo.
- Brightness of each line agrees within ±8 %.
- Spring trajectories agree up to Apple's own ±15 ms jitter in when a transition starts.

## Performance

Every animation the component shows is drawn by the GPU compositor, so it runs at the display's refresh rate (120 Hz, 144 Hz and up) however busy the page's main thread is. The main thread only wakes when a line changes.

- **Line motion.** Each line's spring, scale, opacity and blur are worked out in closed form (`src/core/spring.ts`). At a line change, each one is sampled from now until it settles and turned into a Web Animation on the line's `translate`, `scale`, `opacity` and `filter`. The samples are reduced to the fewest points whose straight-line interpolation stays within 0.01 px (scale 2 × 10⁻⁵, opacity 1/2048) of the curve, and they travel as a CSS `linear()` easing function rather than as keyframes, which makes the animations several times cheaper to create. Browsers without `linear()` get the same points as keyframes.
- **Word fill, lift and dots.** The word sweep is a mask that moves right while the text inside moves left by the same amount, so only transforms change and nothing repaints. While a line is sung, its fills, lifts and the interlude dots are compositor animations timed to media time, pinned to the document timeline at the instant the clock was read. While paused they become plain styles, written exactly as the per-frame path writes them.
- **Spreading the work.** Lines further down start moving 50 ms after the line above. Each line's spring is handed to the compositor just before it starts, and a line's fill just before it's sung, so a line change is split over several short tasks instead of one long one.
- **Resizing.** Line heights and syllable positions are measured lazily: after a resize or font-size change, only the lines within about a screen of the view are laid out. The rest keep their old size scaled to the new font until they come near. Measuring happens in the resize observer callback, before paint, so the lyrics keep up with their box in the same frame.
- Paused and between line changes, nothing runs. Off-screen lines are `display: none`.

Compositor output was checked against the closed-form model every frame while playing, reading the animated values at the document timeline's time: line positions agree within 0.015 px, scale within 2 × 10⁻⁵, opacity within 0.0005, the fill edge within 0.002 px, the lift within 0.003 px, and the dots within 0.005 px. Paused frames are pixel-identical to the per-frame path (screenshots at 3× compared byte for byte).

Measured in headless Chrome (software rendering, a slow cloud CPU), against the previous release:

| | Before | Now |
| --- | --- | --- |
| Main-thread frames while lines move (per line change) | ~1.5 s of `requestAnimationFrame` | none |
| Longest task at a line change (after the first) | 14–16 ms | 6–7 ms |
| Line changes over the 8.3 ms (120 Hz) budget, 10 s of playback | 3 | 1 (the first, while the JIT warms up) |
| Resizing a 112-line song, main thread per frame | 24.7 ms | 12 ms (with the font size changing too) |

Chrome doesn't run `filter: blur()` animations on the compositor, so the 0.12 s blur change at a line change still ticks on the main thread, driven by the browser with no script running.

Pass `{ compositor: false }` to the renderer to drive everything from `requestAnimationFrame` instead. Line motion also runs per frame while the reader scrolls by hand, and with a custom `now` clock.

## Accessibility

The animated lines are `aria-hidden`. A visually hidden ordered list carries the full lyrics, with `aria-current` on the active line. With `prefers-reduced-motion`, lines move on a short critically damped spring with no stagger, and words don't lift.

## Layout of the source

```
src/core/constants.ts   every measured value, with how it was measured
src/core/renderer.ts    engine: layout, springs, state transitions, fills, dots, input
src/core/spring.ts      closed-form damped spring and tweens
src/core/sample.ts      turns closed-form curves into compositor animations
src/core/parse.ts       LRC / enhanced LRC / TTML / JSON
src/core/styles.ts      CSS (prefixed aml-, works with or without shadow DOM)
src/element.ts          <am-lyrics>
src/background/         background: engine (WebGL2), shaders, worker, image loading, motion
src/background-element.ts  <am-lyrics-background>
src/bindings/           React components, Svelte actions and components
demo/                   demo page with original sample lyrics and generated covers
test/                   unit tests (node:test)
```

## Development

```bash
npm install
npm run build          # dist/: ESM, IIFE, type declarations, Svelte components
npm test               # parser, spring and background unit tests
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
