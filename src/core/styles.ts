import {
  ANCHOR_EM,
  DOT_DIAMETER_MAX_EM,
  FADE_BOTTOM_EM,
  FADE_TOP_EM,
  FILL_RAMP_EM,
  FONT_WEIGHT,
  HIGHLIGHT_ALPHA,
  HIGHLIGHT_OUTSET_EM,
  HIGHLIGHT_RADIUS_EM,
  LETTER_SPACING_EM,
  MAX_WIDTH_RATIO,
  PADDING_INLINE_EM,
  ROMAN_LETTER_SPACING_EM,
  ROMAN_ROW_HEIGHT_EM,
  ROMAN_SIZE_EM,
  ROMAN_WEIGHT,
  ROMAN_MAIN_GAP_EM,
  ROMAN_ROMAN_GAP_EM,
  ROW_HEIGHT_EM,
  TRANSLATION_GAP_EM,
  TRANSLATION_LETTER_SPACING_EM,
  TRANSLATION_ROW_HEIGHT_EM,
  TRANSLATION_SIZE_EM,
  TRANSLATION_WEIGHT,
  UNSUNG_ALPHA,
  HANGUL_BASELINE_SHIFT_EM,
} from './constants.js';

/**
 * SF Pro / PingFang / Apple SD Gothic Neo / Hiragino on Apple platforms,
 * Noto Sans (+ CJK) everywhere else. `-apple-system` and
 * `BlinkMacSystemFont` resolve to SF Pro only on Apple devices, so other
 * platforms fall through to Noto rather than Segoe UI or Roboto.
 */
export const DEFAULT_FONT_FAMILY = [
  '-apple-system',
  'BlinkMacSystemFont',
  '"SF Pro Display"',
  '"SF Pro"',
  '"PingFang TC"',
  '"PingFang SC"',
  '"PingFang HK"',
  '"Apple SD Gothic Neo"',
  '"Hiragino Sans"',
  '"Noto Sans"',
  '"Noto Sans TC"',
  '"Noto Sans SC"',
  '"Noto Sans KR"',
  '"Noto Sans JP"',
  '"Noto Sans CJK TC"',
  '"Noto Sans CJK SC"',
  '"Noto Sans CJK KR"',
  '"Noto Sans CJK JP"',
  'sans-serif',
].join(', ');

const n = (v: number) => +v.toFixed(5);

/**
 * Size of the iPhone's lyrics view the constants were measured in (pt):
 * 402 wide, 711 tall (from under the 163 pt header to the bottom edge).
 */
export const REFERENCE_WIDTH = 402;
export const REFERENCE_HEIGHT = 874 - 163;
/** Apple's lyric font size on the phone (pt). */
export const REFERENCE_FONT_SIZE = 34;
/**
 * The height that holds one phone's worth of lyric type when the view is
 * bound by its height rather than its width (desktop and tablet panes).
 *
 * The phone's view is always bound by its width, so this never changes it.
 * Taller-than-wide views fall back on the phone's proportions only below
 * 632 / 402 = 1.57 : 1 (the phone is 1.77 : 1). Fitted to Apple Music's
 * full-screen lyrics at 1920 × 1080, whose 1061 × 1080 pane sets the lyrics
 * at about 58 px (`REFERENCE_HEIGHT` would give 51.6 px there).
 */
export const FIT_HEIGHT = 632;
/**
 * Styles for the renderer. Everything is prefixed `aml-` so it also works without shadow DOM.
 *
 * Sizing: every length is in em of the lyric font size, and by default the
 * font size follows the view. It is 34 px × min(width / 402, height / 632):
 * exactly the phone at 402 × 711 (and any phone-shaped view scales with its
 * width), and about 58 px in a 1061 × 1080 desktop pane. It is clamped to
 * 16–128 px. Set `--am-lyrics-font-size` to pin it.
 *
 * The active line sits 2.2 em below the top, as on the phone. Where it goes
 * depends on the layout around the lyrics, not on the view's shape, so wide
 * layouts set it themselves: `--am-lyrics-anchor: 29%` is Apple Music's
 * full-screen layout (`ANCHOR_WIDE` in constants).
 */
export const STYLES = /* css */ `
.aml-root { container-type: size; }
.aml-viewport {
  --aml-fluid-size: ${REFERENCE_FONT_SIZE}px;
  --aml-pad: var(--am-lyrics-padding-inline, ${n(PADDING_INLINE_EM)}em);
  --aml-row: ${n(ROW_HEIGHT_EM)}em;
  --aml-roman-row: ${n(ROMAN_ROW_HEIGHT_EM)}em;
  --aml-fw: ${n(FILL_RAMP_EM)}em;
  --aml-au: ${UNSUNG_ALPHA};
  --aml-hangul-shift: var(--am-lyrics-hangul-baseline-shift, ${n(HANGUL_BASELINE_SHIFT_EM)}em);
  /* Percentage caps keep short views readable; at the phone's size they don't apply (10.5 %, 8.9 %, 22.5 %). */
  --aml-anchor: var(--am-lyrics-anchor, min(${n(ANCHOR_EM)}em, 25%));
  --aml-fade-top: var(--am-lyrics-fade-top, min(${n(FADE_TOP_EM)}em, 15%));
  --aml-fade-bottom: var(--am-lyrics-fade-bottom, min(${n(FADE_BOTTOM_EM)}em, 30%));
  position: relative;
  overflow: hidden;
  width: 100%;
  height: 100%;
  contain: strict;
  font-family: var(--am-lyrics-font-family, ${DEFAULT_FONT_FAMILY});
  font-size: var(--am-lyrics-font-size, var(--aml-fluid-size));
  font-weight: var(--am-lyrics-font-weight, ${FONT_WEIGHT});
  font-synthesis: none;
  font-kerning: normal;
  letter-spacing: var(--am-lyrics-letter-spacing, ${n(LETTER_SPACING_EM)}em);
  color: var(--am-lyrics-color, #fff);
  mix-blend-mode: var(--am-lyrics-blend-mode, plus-lighter);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  -webkit-user-select: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  touch-action: pan-x;
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 var(--aml-fade-top), #000 calc(100% - var(--aml-fade-bottom)), transparent 100%);
  mask-image: linear-gradient(to bottom, transparent 0, #000 var(--aml-fade-top), #000 calc(100% - var(--aml-fade-bottom)), transparent 100%);
}
@supports (width: 1cqw) {
  .aml-viewport {
    --aml-fluid-size: clamp(
      var(--am-lyrics-min-font-size, 16px),
      min(calc(100cqw * ${REFERENCE_FONT_SIZE} / ${REFERENCE_WIDTH}), calc(100cqh * ${REFERENCE_FONT_SIZE} / ${FIT_HEIGHT})),
      var(--am-lyrics-max-font-size, 128px)
    );
  }
}
/* Its box tracks the font size (width: 1em) and the anchor (height), so a resize observer notices either changing. */
.aml-probe {
  position: absolute;
  left: 0;
  top: 0;
  width: 1em;
  height: var(--aml-anchor);
  visibility: hidden;
  pointer-events: none;
}
.aml-line {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  box-sizing: border-box;
  padding: 0 var(--aml-pad);
  transform-origin: var(--aml-pad) 50%;
  will-change: transform, translate, scale, opacity, filter;
  contain: layout style;
  cursor: default;
}
.aml-line.aml-end { transform-origin: calc(100% - var(--aml-pad)) 50%; }
.aml-line.aml-hidden { display: none; }
.aml-rows {
  position: relative;
  max-width: min(${MAX_WIDTH_RATIO * 100}%, var(--am-lyrics-max-line-width, 100%));
  line-height: 0;
  white-space: normal;
  overflow-wrap: break-word;
  text-align: left;
}
.aml-end .aml-rows { margin-left: auto; text-align: right; }
.aml-w {
  display: inline-block;
  vertical-align: top;
  white-space: pre;
  line-height: var(--aml-row);
  height: var(--aml-row);
}
.aml-sp { line-height: 0; }
.aml-m, .aml-t {
  display: inline-block;
  vertical-align: top;
  line-height: inherit;
}
.aml-hangul > .aml-m:not(.aml-roman) { position: relative; top: var(--aml-hangul-shift); }
/* A word with romanization: main text over the roman text, 71.1 pt per row. */
.aml-w.aml-r {
  height: var(--aml-roman-row);
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
}
.aml-end .aml-w.aml-r { align-items: flex-end; }
.aml-m { --aml-gap: 0px; margin-right: var(--aml-gap); }
.aml-r > .aml-main { --aml-gap: ${n(ROMAN_MAIN_GAP_EM)}em; }
.aml-r > .aml-roman { --aml-gap: ${n(ROMAN_ROMAN_GAP_EM / ROMAN_SIZE_EM)}em; }
.aml-end.aml-romanized .aml-rows { margin-right: ${n(-ROMAN_ROMAN_GAP_EM)}em; }
.aml-r > .aml-main { display: block; height: var(--aml-row); line-height: var(--aml-row); }
.aml-r > .aml-roman {
  display: block;
  font-size: ${n(ROMAN_SIZE_EM)}em;
  font-weight: var(--am-lyrics-roman-font-weight, ${ROMAN_WEIGHT});
  letter-spacing: ${n(ROMAN_LETTER_SPACING_EM)}em;
  line-height: var(--aml-roman-lh, 1.2em);
  margin-top: var(--aml-roman-dy, 0px);
}
/* Translation: one block under the main rows, in the romanization's type, wrapping like the line. */
.aml-tr {
  position: relative;
  max-width: min(${MAX_WIDTH_RATIO * 100}%, var(--am-lyrics-max-line-width, 100%));
  margin-top: ${n(TRANSLATION_GAP_EM)}em;
  white-space: normal;
  overflow-wrap: break-word;
  text-align: left;
}
/* The type is set on the text, so the row's max-width resolves at the line's size, like .aml-rows. */
.aml-tr-t {
  font-size: ${n(TRANSLATION_SIZE_EM)}em;
  font-weight: var(--am-lyrics-translation-font-weight, ${TRANSLATION_WEIGHT});
  letter-spacing: ${n(TRANSLATION_LETTER_SPACING_EM)}em;
  line-height: ${n(TRANSLATION_ROW_HEIGHT_EM / TRANSLATION_SIZE_EM)}em;
}
.aml-end .aml-tr { margin-left: auto; text-align: right; }
.aml-no-tr .aml-tr { display: none; }
/* In the active line the translation starts at the unsung words' level; the renderer brightens it as the line starts. */
.aml-fill .aml-tr-t { opacity: var(--aml-au); will-change: opacity; }
.aml-bg {
  position: relative;
  max-width: min(${MAX_WIDTH_RATIO * 100}%, var(--am-lyrics-max-line-width, 100%));
  font-size: 0.6em;
  line-height: 0;
  white-space: normal;
}
.aml-end .aml-bg { margin-left: auto; text-align: right; }
.aml-collapsed .aml-bg { display: none; }

/* Word fill: the mask carrier moves right by p while the text moves back by
   p, so only transforms change per frame and nothing repaints. A mask hides
   everything outside its box, and the row is shorter than the font's ascent
   plus descent (41.19 pt rows for 34 pt text), so the box also reaches
   --aml-fv above and below the row: otherwise descenders (g, y, p) and
   accents are cut flat. Negative margins keep the layout unchanged. */
.aml-fill .aml-m {
  --aml-fv: 0.35em;
  margin-left: calc(-1 * (var(--w) + var(--aml-fw)));
  margin-right: calc(var(--aml-gap) - var(--aml-fw));
  margin-top: calc(-1 * var(--aml-fv));
  margin-bottom: calc(-1 * var(--aml-fv));
  padding-left: calc(var(--w) + var(--aml-fw));
  padding-right: var(--aml-fw);
  padding-top: var(--aml-fv);
  padding-bottom: var(--aml-fv);
  -webkit-mask-image: linear-gradient(90deg, #000 var(--w), rgba(0, 0, 0, var(--aml-au)) calc(var(--w) + var(--aml-fw)));
  mask-image: linear-gradient(90deg, #000 var(--w), rgba(0, 0, 0, var(--aml-au)) calc(var(--w) + var(--aml-fw)));
  will-change: transform;
}
.aml-fill .aml-r > .aml-roman { margin-top: calc(var(--aml-roman-dy, 0px) - var(--aml-fv)); }
.aml-fill .aml-t { will-change: transform; }

.aml-dots { position: relative; height: 100%; }
/* Dots are drawn with a radial gradient whose half-coverage edge sits exactly
   on the diameter (border-radius circles come out ~0.6 px wider in Chrome). */
.aml-dot {
  position: absolute;
  left: 0;
  top: 0;
  width: calc(${n(DOT_DIAMETER_MAX_EM)}em + 0.6px);
  height: calc(${n(DOT_DIAMETER_MAX_EM)}em + 0.6px);
  margin: calc(${n(-DOT_DIAMETER_MAX_EM / 2)}em - 0.3px) 0 0 calc(${n(-DOT_DIAMETER_MAX_EM / 2)}em - 0.3px);
  background: radial-gradient(closest-side, currentColor calc(100% - 0.6px), transparent 100%);
  will-change: transform, translate, scale, opacity;
}
.aml-highlight {
  position: absolute;
  /* Just outside the text inset, but never past the view's edges. */
  left: max(0px, calc(var(--aml-pad) - ${n(HIGHLIGHT_OUTSET_EM)}em));
  right: max(0px, calc(var(--aml-pad) - ${n(HIGHLIGHT_OUTSET_EM)}em));
  top: 0;
  border-radius: ${n(HIGHLIGHT_RADIUS_EM)}em;
  background: rgba(255, 255, 255, ${HIGHLIGHT_ALPHA});
  opacity: 0;
  pointer-events: none;
  will-change: transform, opacity;
}
.aml-line.aml-meas { transform: none !important; translate: none !important; scale: none !important; filter: none !important; display: block !important; }
.aml-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) {
  .aml-viewport { --aml-reduced: 1; }
}
`;

export const ANCHOR_DEFAULT_EM = ANCHOR_EM;
