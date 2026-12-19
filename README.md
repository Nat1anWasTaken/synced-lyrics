# synced-lyrics

Apple Music style time-synced lyrics as a framework-agnostic web component (`<am-lyrics>`), and the flowing album-art background that goes behind them (`<am-lyrics-background>`), with React and Svelte bindings. Alongside them, the Now Playing screen's transport buttons (`<am-icon-button>`), progress bar (`<am-progress>`), artwork (`<am-cover>`) and song name (`<am-song-info>`).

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
| `no-translation` | Hide lines' translations (shown by default when the lyrics have them) |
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

Props: `lyrics`, `media`, `currentTime`, `playing`, `autoplay`, `playbackRate`, `interludeMinGap`, `timeOffset`, `seekOnClick`, `showTranslation`, `fontFamily`, `fontSize`, `className`, `style`, `onLineClick`, `onActiveChange`. The ref is the `<am-lyrics>` element.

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

## Now Playing controls

More elements recreate the rest of the phone's Now Playing screen. They're registered by `import 'synced-lyrics'`, or one at a time:

```js
import 'synced-lyrics/icon-button'; // <am-icon-button>
import 'synced-lyrics/progress';    // <am-progress>
import 'synced-lyrics/cover';       // <am-cover>
import 'synced-lyrics/song-info';   // <am-song-info>
```

```html
<am-cover src="/art.jpg" alt="Album name" style="--am-cover-size: 72px"></am-cover>
<am-song-info song="Song name" artist="Artist" style="width: 169px"></am-song-info>
<am-progress id="bar" style="width: 338px"></am-progress>
<am-icon-button icon="backward"></am-icon-button>
<am-icon-button id="toggle" icon="pause"></am-icon-button>
<am-icon-button icon="forward"></am-icon-button>
```

```js
const audio = document.querySelector('audio');
bar.media = audio;                       // follows the <audio>/<video>, seeks it when scrubbed
toggle.addEventListener('click', () => {
  if (audio.paused) audio.play(); else audio.pause();
  toggle.icon = audio.paused ? 'play' : 'pause'; // the glyph swap animates itself
});
```

Like the lyrics, they're all transparent and white, added with `plus-lighter`, so they light up whatever is behind them. Their default sizes are the phone's sizes in pt, taken as CSS px.

### Responsive controls: `--am-unit`

Every control's lengths are the phone's pt multiplied by `--am-unit` (default `1px`). Set it once on a container and the buttons, progress bar, song name and artwork inside all scale together. It's registered as a `<length>`, so container query units resolve where you set it:

```css
.player { container-type: size; }

/* Phone-shaped screens: the phone's layout, scaled to fit, never smaller than the phone. */
.player .screen { --am-unit: clamp(1px, min(100cqw / 402, 100cqh / 874), 2px); }

/* Desktop and landscape tablets: a column of the phone's large layout, as wide as its 338 pt progress bar. */
@container (min-width: 720px) and (min-aspect-ratio: 1) {
  .player .screen {
    --col: min(31.875cqw, 100cqh * 0.86 / 1.516);
    --am-unit: calc(var(--col) / 338);   /* 1.81 px at 1920 × 1080, as Apple Music draws it */
  }
}
```

Write your own layout's lengths in the same unit (`calc(32 * var(--am-unit))` is 32 pt) so they scale too. The demo (`npm run dev`, then open `/demo/`) has phone, tablet and desktop presets that use this, with every measurement in its CSS.

### Hiding the controls when idle: `watchIdle`

In Apple Music's full-screen player the controls get out of the way while you listen. `watchIdle(element)` sets an `idle` attribute on the player when the pointer hasn't moved for 3 s, as soon as the pointer leaves it, or when the window loses focus or is hidden. Moving the pointer, pressing a key or tapping clears it. It never goes idle while a button or the progress bar is held, or while a control has keyboard focus. Your CSS decides what hides and what moves:

```js
import { watchIdle } from 'synced-lyrics';
const idle = watchIdle(player, { timeout: 3000 }); // idle.idle, idle.wake(), idle.stop()
```

```css
/* Fade each control on its own element: opacity or a transform on a wrapper would isolate the plus-lighter blend. */
.player am-progress, .player .transport am-icon-button { transition: opacity 0.35s ease 0.1s, visibility 0s; }
.player[idle] am-progress, .player[idle] .transport am-icon-button {
  opacity: 0; visibility: hidden; pointer-events: none;
  transition: opacity 0.35s ease, visibility 0s 0.35s;
}
/* Slide what remains to the middle of the column; --idle-shift is half the height the controls took. */
.player am-cover, .player am-song-info { transition: translate 0.7s cubic-bezier(0.4, 0, 0.2, 1); }
.player[idle] am-cover, .player[idle] am-song-info { translate: 0 var(--idle-shift); }
/* Let the song name run over the faded buttons to the column's end; the buttons keep their place, so it just grows. */
.player am-song-info { transition: translate 0.7s cubic-bezier(0.4, 0, 0.2, 1), margin-right 0.7s cubic-bezier(0.4, 0, 0.2, 1); }
.player[idle] .song am-song-info { margin-right: calc(-1 * var(--idle-widen)); }
.player[idle] { cursor: none; }
```

The demo's desktop preset does this, and measures `--idle-shift` and `--idle-widen` (from where the song name ends to the progress bar's end) with a `ResizeObserver`.

### `<am-icon-button>`

A transport button. Pressing it shows the lyric highlight as a circle around the glyph while the glyph sinks; releasing lets the circle widen and fade and the glyph spring back. When `icon` changes, for example in a `click` handler, the old glyph shrinks away and the new one springs in with a slight overshoot. If the icon changes while the button is held, the swap waits for the release, as it does on the phone.

| Attribute | Meaning |
| --- | --- |
| `icon` | `play`, `pause`, `forward` (or `next`), `backward` (or `previous`), `favorite`, `favorite-filled`, `more`, or a name registered with `defineIcon` |
| `label` | Accessible name (defaults from the icon: "Play", "Pause", "Next", "Previous") |
| `disabled` | Not pressable; dimmed |

It fires ordinary `click` events and works with Enter and Space. Custom glyphs take SVG path data in pt, centred on the origin, within the 61.6 pt drawing area: `defineIcon('shuffle', 'M…')`, or `defineIcon('heart', { d: 'M…', stroke: 2 })` for an outline.

| Custom property | Default |
| --- | --- |
| `--am-icon-button-size` | 61.6 × `--am-unit` (the highlight's diameter; the glyphs scale with it) |
| `--am-icon-button-glyph-size` | the button size (the glyph's 61.6 pt drawing area; set it to `61.6px` to keep the phone's glyph size in a smaller button) |
| `--am-icon-button-color` | `#fff` |
| `--am-icon-button-blend-mode` | `plus-lighter` |
| `--am-icon-button-disabled-opacity` | `0.35` |

### `<am-progress>`

The playback position bar, with the elapsed and remaining times under it ("0:25", "−3:32"). It fills its width (338 px is the phone's).

Drive it with `media` (an `<audio>`/`<video>`), or with the `duration`, `current-time`, `playing` and `playback-rate` attributes or their properties. While playing, the elapsed part is one linear compositor animation to the end of the track, and the times update once a second.

Scrubbing works as it does on the phone. Press, and the bar thickens and brightens. Drag, and the position moves 1 : 1 with the pointer from wherever it was. A tap alone doesn't seek, unless you add `seek-on-tap`. Dragging past either end stretches the bar with resistance. On release it seeks. With the keyboard it's a `role="slider"`: the arrow keys step ±5 s, Page Up/Down ±10 %, and Home/End jump to either end.

| Event | Detail |
| --- | --- |
| `scrubstart` | `{ time }` when pressed |
| `scrub` | `{ time }` while dragging |
| `scrubend` | `{ time }` when released |
| `seek` | `{ time }`; cancelable. Unless cancelled, a bound `media` element is seeked. Cancel it to seek your own player. |

| Custom property | Default |
| --- | --- |
| `--am-progress-scale` | `1` (1 = the phone's size at `--am-unit`; scales thickness, text and spacing) |
| `--am-progress-color` | `#fff` |
| `--am-progress-blend-mode` | `plus-lighter` |
| `--am-progress-font-family` | SF Pro, then Noto Sans |
| `--am-progress-font-weight` | `600` |

Parts: `bar`, `track`, `fill`, `labels`.

### `<am-cover>`

Album artwork with Apple's continuous ("squircle") corners at any size. Attributes `src`, `srcset`, `sizes`, `alt`, `loading` (default `lazy`), `crossorigin` and `referrerpolicy` pass through to the image. Size it with `--am-cover-size` (default 72 × `--am-unit`) or `width`. `--am-cover-placeholder` is shown until the image loads, and the image is `::part(image)`.

### `<am-song-info>`

The song name and artist. `variant="compact"` (the default) is the header beside the small artwork over the lyrics: the title is 17 pt semibold and the artist 15 pt, with baselines 18.5 pt apart. `variant="large"` is the layout under the full-size artwork: both lines are 20 pt, with baselines 24 pt apart. The title is white and the artist is white added at 0.43. A line that doesn't fit fades out over the end of the column instead of ending in "…", as on the phone.

The element is as wide as you make it; the fade ends at its right edge. On the phone that's 168.9 pt after a 71.4 pt cover with a 13.2 pt gap. Vertically it runs from the top of the title's capitals to the artist's baseline, so place it by its capitals (21 pt below the cover's top in the compact header). Set the text with the `song` and `artist` attributes or properties.

| Custom property | Default |
| --- | --- |
| `--am-song-info-scale` | `1` (1 = the phone's size at `--am-unit`) |
| `--am-song-info-color` | `#fff` |
| `--am-song-info-blend-mode` | `plus-lighter` |
| `--am-song-info-font-family` | SF Pro, then Noto Sans |
| `--am-song-info-title-weight` / `--am-song-info-artist-weight` | `600` / `400` |
| `--am-song-info-artist-opacity` | `0.43` |

Parts: `title`, `artist`. The title is exposed to assistive tech as a heading.

On the phone, favourite (☆) and more (⋯) sit on the song name's vertical centre. The star is centred 20.25 pt after the end of the text column, and the dots 48.15 pt after the star. They are `<am-icon-button>`s with `icon="favorite"` (or `favorite-filled` once favourited) and `icon="more"`, kept at the phone's glyph size in a smaller button:

```html
<div style="display: flex; align-items: center">
  <am-song-info song="…" artist="…" style="width: 169px"></am-song-info>
  <am-icon-button icon="favorite" style="--am-icon-button-size: 40px; --am-icon-button-glyph-size: 61.6px; margin: -20px 0 -20px 0.25px"></am-icon-button>
  <am-icon-button icon="more" style="--am-icon-button-size: 40px; --am-icon-button-glyph-size: 61.6px; margin: -20px 0 -20px 8.15px"></am-icon-button>
</div>
```

### React

```tsx
import { AmCover, AmIconButton, AmProgress, AmSongInfo } from 'synced-lyrics/react';

<AmCover src={art} alt={album} size={72} />
<AmSongInfo song={title} artist={artist} style={{ width: 169 }} />
<AmProgress media={audioRef.current} style={{ width: 338 }} onSeek={(d) => console.log(d.time)} />
<AmIconButton icon={playing ? 'pause' : 'play'} onClick={toggle} />
```

In Svelte (and anywhere else) use the elements directly: `<am-icon-button icon={playing ? 'pause' : 'play'} on:click={toggle} />`.

## Lyrics formats

Pass a string (auto-detected) or the JSON model.

- **TTML** as served by Apple Music: `<p>` per line, `<span>` per syllable, whitespace between spans marks word boundaries, `ttm:agent` picks the singer (the second agent is right-aligned), `ttm:role="x-bg"` marks background vocals, `<transliteration>` metadata becomes romanization, and the first `<translation>` in the metadata (or a `ttm:role="x-translation"` span in the line) becomes the line's translation.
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
      translation: '逃不掉',            // optional: shown in smaller type under the line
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

$$\text{font size} = \operatorname{clamp}\left(16\,\text{px},\ 34\,\text{px} \times \min\left(\frac{\text{width}}{402},\ \frac{\text{height}}{632}\right),\ 128\,\text{px}\right)$$

402 × 711 is the iPhone's lyrics view that every constant was measured in (402 pt wide, from under the 163 pt header to the bottom of the 874 pt screen). That view is bound by its width, so:

- at 402 × 711 the component is the phone, at exactly 34 px, and any box at least 1.57 times as tall as it is wide is the phone scaled to its width;
- a wider box (a desktop or tablet pane) is limited by its height. 632 is fitted to Apple Music's full-screen lyrics at 1920 × 1080, where the 1061 × 1080 lyrics pane sets the text at about 58 px.

The anchor (where the active line sits) and the edge fades are capped at 25 %, 15 % and 30 % of the height, so short boxes such as a 200 px player bar keep a clear band for the active line. At the phone's proportions they're 10.5 %, 8.9 % and 22.5 %, so the caps don't apply there.

Where the active line belongs depends on the layout around the lyrics, which the component can't see: a phone-style pane squeezed between a header and the controls has the same shape as a desktop pane. So the anchor stays at the phone's 2.2 em unless you move it. In a full-screen layout like Apple Music's on desktop (artwork and controls on the left, the lyrics filling the height on the right), set `--am-lyrics-anchor: 29%`. That's where Apple puts the active line's top there (`constants.ANCHOR_WIDE`).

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
| `--am-lyrics-anchor` | `min(2.2em, 25%)` | Distance from the top to the active line; `29%` for a desktop full-screen layout (see [Sizing](#sizing)) |
| `--am-lyrics-fade-top` / `--am-lyrics-fade-bottom` | `min(1.87em, 15%)` / `min(4.7em, 30%)` | Edge fades |
| `--am-lyrics-padding-inline` | `0.95em` | |
| `--am-lyrics-letter-spacing` | `0.0074em` | |
| `--am-lyrics-hangul-baseline-shift` | `-0.018em` | |
| `--am-lyrics-translation-font-weight` | `600` | |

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

Background vocals are implemented and fill as they're sung, but don't appear in the recordings, so their size and timing are not measured.

Translations aren't in the recordings either, so their look is an estimate in the same visual language, not a measurement. A line's translation sits under its main text (and romanization) and above its background vocals, in the romanization's type (SF Pro Semibold 20 pt), 6 pt below the last row, wrapping at 25 pt. It moves, scales and blurs with its line. It has no timing of its own: in the active line it waits at the unsung level (0.337 × white), brightens to 0.6 × white over the first 0.5 s of the line (ease-out cubic; shorter lines brighten faster), and drops back with the sung words when the line hands over. Turning translations on or off springs the lines to their new places around the active line, which stays put, while the translations that appear fade in over 0.35 s. Apple's emphasis effect for long held words also doesn't appear, so it isn't implemented.

### Controls

Measured from a recording of the Now Playing screen (588 × 1280 px, so 1 pt = 1.46 px). Every edge is a sub-pixel fit.

- **Glyphs.** The pause bars are 11.96 × 39.69 pt, 5.72 pt apart, with 3.08 pt corners. Play is an equilateral triangle 39.96 pt tall with 3.35 pt corners. It sits 3.5 pt right of centre and 0.34 pt lower than the pause bars, as on the phone. Forward and backward are two overlapping 21.7 × 25.56 pt triangles with 2.15 pt corners, placed 107.9 pt either side of play/pause.
- **Press.** The highlight is the lyric highlight: white at +0.066, added so that every channel rises by the same amount. It's drawn as a circle that narrows from 61.6 to 55.2 pt (ease-in-out, 0.1425 s) and stays up at least 0.1 s. On release it widens back while fading out linearly over 0.34 s. The glyph sinks toward 75 % on a spring (ω 12.25, ζ 0.6).
- **Glyph swap.** The old glyph shrinks to 20 % and fades out over 0.08 s. The new one springs in from 20 % on the same spring, fading in over 0.18 s. It overshoots by 6–9 % and settles in about 0.5 s.
- **Progress bar.** A 6.93 pt capsule, inset 32 pt from the screen edges. The track is +0.162 white and the elapsed part +0.43, both added. The times are 12 pt semibold with tabular figures at +0.28, baseline 25.3 pt below the bar's centre line.
- **Song name.** Compact: SF Pro 17 pt semibold over 15 pt regular, baselines 18.5 pt apart. Large: 20 pt semibold over 20 pt regular, baselines 24 pt apart. The title is white and the artist is +0.43 white, added. Text that doesn't fit fades out linearly over the last 12.3 pt (compact) or 22.6 pt (large) of the column, which ends 285.5 pt from the left edge of the screen. It never scrolled in the recording, so there's no marquee.
- **Favourite and more.** The star is a 1.96 pt outline. Its centre line is a five-pointed star with points 11.48 pt and notches 4.23 pt from the centre, and the points are rounded at 0.36 pt. More is three 4.14 pt dots 7.31 pt apart. Both shapes were fit by re-rendering candidates the way the phone and the recorder do and minimising the pixel error, down to the video's noise floor. Their press highlight isn't in the recording, so they reuse the transport buttons'.
- **Artwork corners.** Rendered corner shapes were compared with the recording's edge: CSS `border-radius: 19%` with `corner-shape: superellipse(1.5)` comes closest (RMS 0.13 px). Browsers without `corner-shape` get a 14.3 % circular radius (RMS 0.21 px).

The recording contains no scrubbing, so the scrub state's thickness (12 pt), brightness, spring and stretch follow Apple Music's behaviour, but their numbers are estimates, marked as such in `constants.ts`. The press highlight on forward/backward is assumed to match play/pause.

### How it was checked

A test page renders the component at 402×874 CSS px with device scale 3, the phone's exact geometry, and steps a deterministic clock at 60 fps. Screenshots were compared with the recorded frames at their exact timestamps:

- Latin line edges agree within 1–2 device px (under 1 pt), including right-aligned lines.
- Romanized Korean columns agree within 2–6 device px. The remainder comes from Hangul glyph bearings that differ between iOS's and macOS's copies of Apple SD Gothic Neo.
- Brightness of each line agrees within ±8 %.
- Spring trajectories agree up to Apple's own ±15 ms jitter in when a transition starts.

The controls were checked the same way. The test page puts them where they are on the phone, renders at device scale 3, and downsamples to the recording's 588 × 1280 px. It replays a press-and-hold and a quick tap at the recorded times, freezing the compositor animations at each recorded frame's timestamp. The same measuring code then runs on both:

- Glyph edges, tips and rounded corners agree within 0.2 px of the recording (0.15 pt), and the progress bar's thickness within 0.03 pt.
- Fitting the same model to the rendered favourite and more glyphs gives the recording's shapes back within 0.05 pt.
- The song name's title-to-artist baseline gap is within 0.6 pt and its fade ends at the same column, with a matching ramp. The artist's brightness is within 7 %. The test machine has no SF Pro, so glyph widths differ by the fallback font's.
- Frame by frame through a press and glyph swap, the highlight's brightness agrees within 0.008 (RMS, on a 0–1 scale) and the glyph's size within 1.3 % (press-and-hold) or 3 % (quick tap: in the recording, the tap's highlight lags its glyph by about a frame).

## Performance

Every animation the component shows is drawn by the GPU compositor, so it runs at the display's refresh rate (120 Hz, 144 Hz and up) however busy the page's main thread is. The main thread only wakes when a line changes.

- **Line motion.** Each line's spring, scale, opacity and blur are worked out in closed form (`src/core/spring.ts`). At a line change, each one is sampled from now until it settles and turned into a Web Animation on the line's `translate`, `scale`, `opacity` and `filter`. The samples are reduced to the fewest points whose straight-line interpolation stays within 0.01 px (scale 2 × 10⁻⁵, opacity 1/2048) of the curve, and they travel as a CSS `linear()` easing function rather than as keyframes, which makes the animations several times cheaper to create. Browsers without `linear()` get the same points as keyframes.
- **Word fill, lift and dots.** The word sweep is a mask that moves right while the text inside moves left by the same amount, so only transforms change and nothing repaints. While a line is sung, its fills, lifts, its translation's brightening and the interlude dots are compositor animations timed to media time, pinned to the document timeline at the instant the clock was read. A hidden translation gets no animation (in a `display: none` subtree it couldn't run on the compositor). While paused they become plain styles, written exactly as the per-frame path writes them.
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

The controls work the same way. Each input (press, release, icon change, seek, play/pause) turns its closed-form curves into compositor animations of `scale`, `translate` or `opacity`, so nothing runs per frame. Under 6× CPU throttling in headless Chrome, a press costs a median of 3.4 ms of main-thread time and a release with a glyph swap 5.5 ms. While playing, the progress bar is one two-keyframe animation to the end of the track, and the only work is redrawing the times once a second. No `requestAnimationFrame` callbacks ran while playing.

On a machine without GPU compositing, additive blending costs more. Set `--am-*-blend-mode: normal` if that matters more than the exact look.

## Accessibility

The animated lines are `aria-hidden`. A visually hidden ordered list carries the full lyrics, with `aria-current` on the active line. With `prefers-reduced-motion`, lines move on a short critically damped spring with no stagger, and words don't lift.

`<am-icon-button>` is a real `<button>` with an accessible name. `<am-progress>` is a `role="slider"` with the position as its value text ("0:25 of 3:57"). With `prefers-reduced-motion`, both change state without the springs, keeping only the highlight.

## Layout of the source

```
src/core/constants.ts   every measured value, with how it was measured
src/core/renderer.ts    engine: layout, springs, state transitions, fills, dots, input
src/core/spring.ts      closed-form damped spring and tweens
src/core/sample.ts      turns closed-form curves into compositor animations
src/core/parse.ts       LRC / enhanced LRC / TTML / JSON
src/core/styles.ts      CSS (prefixed aml-, works with or without shadow DOM)
src/core/motion.ts      closed-form curves → compositor animations for the controls
src/core/icons.ts       glyph outlines built from the measured geometry
src/element.ts          <am-lyrics>
src/icon-button.ts      <am-icon-button>
src/progress.ts         <am-progress>
src/cover.ts            <am-cover>
src/song-info.ts        <am-song-info>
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
npm test               # parser, spring, background and controls unit tests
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
