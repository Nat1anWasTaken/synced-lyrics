import {
  ANCHOR_EM,
  DOT_DIAMETER_MAX_EM,
  FADE_BOTTOM_EM,
  FADE_TOP_EM,
  FILL_RAMP_EM,
  FONT_WEIGHT,
  HIGHLIGHT_ALPHA,
  HIGHLIGHT_INSET_EM,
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

/** Styles for the renderer. Everything is prefixed `aml-` so it also works without shadow DOM. */
export const STYLES = /* css */ `
.aml-viewport {
  --aml-pad: var(--am-lyrics-padding-inline, ${n(PADDING_INLINE_EM)}em);
  --aml-row: ${n(ROW_HEIGHT_EM)}em;
  --aml-roman-row: ${n(ROMAN_ROW_HEIGHT_EM)}em;
  --aml-fw: ${n(FILL_RAMP_EM)}em;
  --aml-au: ${UNSUNG_ALPHA};
  --aml-hangul-shift: var(--am-lyrics-hangul-baseline-shift, ${n(HANGUL_BASELINE_SHIFT_EM)}em);
  --aml-anchor: var(--am-lyrics-anchor, ${n(ANCHOR_EM)}em);
  --aml-fade-top: var(--am-lyrics-fade-top, ${n(FADE_TOP_EM)}em);
  --aml-fade-bottom: var(--am-lyrics-fade-bottom, ${n(FADE_BOTTOM_EM)}em);
  position: relative;
  overflow: hidden;
  width: 100%;
  height: 100%;
  contain: strict;
  font-family: var(--am-lyrics-font-family, ${DEFAULT_FONT_FAMILY});
  font-size: var(--am-lyrics-font-size, 34px);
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
.aml-line {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  box-sizing: border-box;
  padding: 0 var(--aml-pad);
  transform-origin: var(--aml-pad) 50%;
  will-change: transform, opacity, filter;
  contain: layout style;
  cursor: default;
}
.aml-line.aml-end { transform-origin: calc(100% - var(--aml-pad)) 50%; }
.aml-line.aml-hidden { display: none; }
.aml-rows {
  position: relative;
  max-width: ${MAX_WIDTH_RATIO * 100}%;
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
.aml-bg {
  position: relative;
  max-width: ${MAX_WIDTH_RATIO * 100}%;
  font-size: 0.6em;
  line-height: 0;
  white-space: normal;
}
.aml-end .aml-bg { margin-left: auto; text-align: right; }
.aml-collapsed .aml-bg { display: none; }

/* Word fill: the mask carrier moves right by p while the text moves back by
   p, so only transforms change per frame and nothing repaints. */
.aml-fill .aml-m {
  margin-left: calc(-1 * (var(--w) + var(--aml-fw)));
  margin-right: calc(var(--aml-gap) - var(--aml-fw));
  padding-left: calc(var(--w) + var(--aml-fw));
  padding-right: var(--aml-fw);
  -webkit-mask-image: linear-gradient(90deg, #000 var(--w), rgba(0, 0, 0, var(--aml-au)) calc(var(--w) + var(--aml-fw)));
  mask-image: linear-gradient(90deg, #000 var(--w), rgba(0, 0, 0, var(--aml-au)) calc(var(--w) + var(--aml-fw)));
  will-change: transform;
}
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
  will-change: transform, opacity;
}
.aml-highlight {
  position: absolute;
  left: ${n(HIGHLIGHT_INSET_EM)}em;
  right: ${n(HIGHLIGHT_INSET_EM)}em;
  top: 0;
  border-radius: ${n(HIGHLIGHT_RADIUS_EM)}em;
  background: rgba(255, 255, 255, ${HIGHLIGHT_ALPHA});
  opacity: 0;
  pointer-events: none;
  will-change: transform, opacity;
}
.aml-measuring .aml-line { transform: none !important; filter: none !important; display: block !important; }
.aml-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) {
  .aml-viewport { --aml-reduced: 1; }
}
`;

export const ANCHOR_DEFAULT_EM = ANCHOR_EM;
