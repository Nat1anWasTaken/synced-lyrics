/**
 * Every number in this file was measured from two 60 fps screen recordings of
 * Apple Music on an iPhone (1206×2622 px, 3× scale, 402×874 pt), frame by frame.
 *
 * Lengths are in `em` of the lyric font size. Apple's lyric font is 34 pt, so
 * 1 em = 34 pt on the phone. The component scales everything with its font
 * size, which by default follows its box and is 34 px in the phone's 402 × 711
 * lyrics view (see `STYLES` in styles.ts). Times are in seconds.
 */

/* ------------------------------------------------------------------ type */

/** SF Pro at 34 pt. Measured stems and widths match CSS weight 640. */
export const FONT_WEIGHT = 640;
/**
 * +0.25 pt of letter-spacing on top of SF's own size-specific tracking
 * (word extents fit within ~1 device px when rendered at 34 px).
 */
export const LETTER_SPACING_EM = 0.25 / 34;
/** Pitch between wrapped rows of the same lyric line: 41.19 pt. */
export const ROW_HEIGHT_EM = 41.19 / 34;
/** Space between two lyric lines (bottom of one to top of the next): 24.6 pt. */
export const LINE_GAP_EM = 24.6 / 34;
/** Text inset from the left and right edges: 32.3 pt. */
export const PADDING_INLINE_EM = 32.3 / 34;
/** Lines wrap at 85 % of the inset width (bracketed by 276.6–300.1 pt on a 337 pt column). */
export const MAX_WIDTH_RATIO = 0.85;
/**
 * The active line's top edge sits 74.8 pt below the top of the lyrics view.
 * (Screen y 237 pt; the view starts under the header at 163 pt.)
 */
export const ANCHOR_EM = 74.8 / 34;
/**
 * In Apple Music's full-screen layout (artwork and controls on the left,
 * lyrics filling the height on the right; measured at 1920 × 1080) the
 * active line's top sits 315 px down the 1080 px pane: 29 % of its height.
 * Not applied by default: set `--am-lyrics-anchor: 29%` in such a layout.
 */
export const ANCHOR_WIDE = 0.29;
/** Lines fade in over the top 63.6 pt of the view and fade out over the bottom 160 pt. */
export const FADE_TOP_EM = 63.6 / 34;
export const FADE_BOTTOM_EM = 160 / 34;

/* ------------------------------------------------------- romanization */

/** Romanization row: SF Pro Semibold 20 pt, +0.27 pt letter-spacing. */
export const ROMAN_SIZE_EM = 20 / 34;
export const ROMAN_WEIGHT = 600;
export const ROMAN_LETTER_SPACING_EM = 0.27 / 20; // em of the roman font
/**
 * Words with romanization are columns. The next column starts after
 * whichever is longer: main text + 5.9 pt, or romanization + 12.7 pt
 * (fit to 7 column positions, RMS 1 pt).
 */
export const ROMAN_MAIN_GAP_EM = 5.9 / 34;
export const ROMAN_ROMAN_GAP_EM = 12.7 / 34;
/** Roman baseline sits 28.04 pt below the main (Latin) baseline. */
export const ROMAN_BASELINE_GAP_EM = 28.04 / 34;
/** A row of main text plus its romanization is 71.1 pt tall. */
export const ROMAN_ROW_HEIGHT_EM = 71.1 / 34;
/**
 * Hangul from Apple SD Gothic Neo sits 0.62 pt lower in a browser than on
 * iOS relative to the SF baseline; words containing Hangul are nudged up.
 */
export const HANGUL_BASELINE_SHIFT_EM = -0.62 / 34;

/* --------------------------------------------------------- translation */

/**
 * A line's translation sits under its main text (and romanization), above
 * any background vocals, in the romanization row's type: SF Pro Semibold
 * 20 pt. The translation isn't in the recordings the rest of this file was
 * measured from, so these numbers are estimates in the same visual
 * language, not measurements: wrapped rows 25 pt apart, and 6 pt between
 * the main text's last row and the translation's first.
 */
export const TRANSLATION_SIZE_EM = 20 / 34;
export const TRANSLATION_WEIGHT = 600;
export const TRANSLATION_LETTER_SPACING_EM = 0.27 / 20; // em of the translation font
export const TRANSLATION_ROW_HEIGHT_EM = 25 / 34;
export const TRANSLATION_GAP_EM = 6 / 34;
/**
 * The translation has no timing of its own. It waits at the unsung level
 * (`UNSUNG_ALPHA`, like the words above it) and brightens to this level as
 * the line starts, easing out (cubic) over `TRANSLATION_FADE` s or the
 * line's length, whichever is shorter. When the line hands over it drops
 * back at once, together with the sung words. (Estimates, as above.)
 */
export const TRANSLATION_ACTIVE_ALPHA = 0.6;
export const TRANSLATION_FADE = 0.5;
/** Turning translations on fades them in (ease-out cubic) while the lines spring apart. */
export const TRANSLATION_SHOW_DURATION = 0.35;

/* ---------------------------------------------------------- appearance */

/**
 * All text is white composited with `plus-lighter` (additive): regressing
 * text pixels against the background gives slope ≈ 1.
 */
/** Unsung part of the active line: +0.337 × white. */
export const UNSUNG_ALPHA = 0.337;
/**
 * Inactive lines: 0.165 × white, i.e. 0.49 of the unsung level
 * (mean of 11 fits, 0.445–0.533). Constant for every distance from the active line.
 */
export const INACTIVE_OPACITY = 0.49;
/** Inactive lines are drawn at 98 % size, anchored at their text edge. */
export const INACTIVE_SCALE = 0.98;
/**
 * Gaussian blur σ of inactive lines (CSS `blur()` takes σ).
 * Upcoming lines: 1.80, 2.73, 3.70, 3.9–4.2 pt for distance 1, 2, 3, ≥4.
 * Lines already sung: 3.0 pt at distance 1.
 */
export function blurSigmaEm(distance: number): number {
  if (distance === 0) return 0;
  if (distance > 0) return Math.min(0.0265 + 0.0284 * distance, BLUR_MAX_EM);
  return Math.min(0.0882 + 0.0284 * (-distance - 1), BLUR_MAX_EM);
}
export const BLUR_MAX_EM = 12.5 / 3 / 34;

/* ---------------------------------------------------------- word fill */

/**
 * Sung text is revealed by a linear alpha ramp (unsung → white) that is
 * 30 pt wide and trails the leading edge. The leading edge sweeps each
 * syllable at constant speed from its start to its end time, then keeps
 * going at the same speed until the ramp has left the word. The final
 * word therefore isn't fully white when the line ends, as in the recording.
 */
export const FILL_RAMP_EM = 30 / 34;

/**
 * Sung words float up 2 pt. The lift follows the leading edge's progress
 * through the word with exponential smoothing, τ = 0.415 s
 * (fit RMS 0.16 device px over six words). Romanization does not lift.
 */
export const LIFT_EM = 2 / 34;
export const LIFT_TAU = 0.415;

/* ---------------------------------------------------------- scrolling */

/**
 * A transition fires when the active line ends, not when the next line
 * begins. The next line moves to the active slot and waits there, unsung.
 *
 * Lines move on damped springs whose speed depends on the lead time
 * Δ = (next line start − transition time):
 *   response r = clamp(0.75 Δ, 0.48 s, 0.72 s), ω = 2π / r,
 *   ζ = 0.90 − 0.4345 (r − 0.48)
 * (fits: Δ 0.42 → ω 13.0, ζ 0.90; Δ 0.87 → ω 9.7, ζ 0.83; RMS < 0.7 px).
 */
export const SPRING_RESPONSE_MIN = 0.48;
export const SPRING_RESPONSE_MAX = 0.72;
export const SPRING_RESPONSE_PER_LEAD = 0.75;
export function springFor(lead: number): { omega: number; zeta: number } {
  const r = Math.min(Math.max(SPRING_RESPONSE_PER_LEAD * lead, SPRING_RESPONSE_MIN), SPRING_RESPONSE_MAX);
  return { omega: (2 * Math.PI) / r, zeta: 0.9 - 0.4345 * (r - SPRING_RESPONSE_MIN) };
}
/** Each line starts moving 50 ms after the line above it, beginning with the line that just ended. */
export const STAGGER = 0.05;
/** Blur changes linearly over 0.12 s at the transition. */
export const BLUR_DURATION = 0.12;
/** Opacity and scale ease out (cubic) over 0.5 s at the transition. */
export const STATE_DURATION = 0.5;

/* ---------------------------------------------------------- interlude */

/** Gaps at least this long show the three breathing dots. */
export const INTERLUDE_MIN_GAP = 4;
/** The dots hand over to the next line 0.42 s before it starts. */
export const INTERLUDE_LEAD = 0.42;
/** The dots row is 45 pt tall, followed by 20.17 pt of space. */
export const DOTS_ROW_EM = 45 / 34;
export const DOTS_GAP_EM = 20.17 / 34;
/** Centre of the middle dot: 25.5 pt right of the text inset, 22.4 pt below the row top. */
export const DOTS_CENTER_X_EM = 25.5 / 34;
export const DOTS_CENTER_Y_EM = 22.4 / 34;
/** Dot diameter breathes 10.9 ↔ 14.53 pt; centre spacing 18.48 ↔ 23.13 pt. */
export const DOT_DIAMETER_MIN_EM = 10.9 / 34;
export const DOT_DIAMETER_MAX_EM = 14.53 / 34;
export const DOT_SPACING_MIN_EM = 18.48 / 34;
export const DOT_SPACING_MAX_EM = 23.13 / 34;
/** One breath (small → large → small) takes 4.3 s, starting small. */
export const DOT_BREATH_PERIOD = 4.3;
/** Unfilled dots are 0.1 × white; each fills linearly to white over a third of the fill window. */
export const DOT_DIM_ALPHA = 0.1;
/** The fill window starts 1.12 s in (at most 8 % of the gap) and ends 1.86 s before the hand-over. */
export const DOT_FILL_DELAY = 1.12;
export const DOT_FILL_DELAY_MAX_RATIO = 0.08;
export const DOT_FILL_END_BEFORE = 1.86;
/**
 * Exit: swell to full size over [-1.28, -0.48] s, hold, then shrink to 65 %
 * over the last 0.28 s (size = 1 − 0.35 u^1.45) while fading out over the
 * last 0.15 s plus 0.02 s past the hand-over.
 */
export const DOT_SWELL_START = 1.28;
export const DOT_SWELL_END = 0.48;
export const DOT_EXIT_START = 0.28;
export const DOT_EXIT_SCALE = 0.65;
export const DOT_EXIT_POWER = 1.45;
export const DOT_FADE_START = 0.15;
export const DOT_FADE_END_AFTER = 0.02;

/* -------------------------------------------------------- interaction */

/**
 * Pressed line: rounded rectangle 23.7 pt from the view's sides, 12 pt above/below the line, radius 15 pt.
 * Its sides sit 8.6 pt outside the text inset (32.3 pt), so they follow
 * `--am-lyrics-padding-inline` and the text never starts outside it.
 */
export const HIGHLIGHT_OUTSET_EM = (32.3 - 23.7) / 34;
export const HIGHLIGHT_PAD_Y_EM = 12 / 34;
export const HIGHLIGHT_RADIUS_EM = 15 / 34;
export const HIGHLIGHT_ALPHA = 0.07;
export const HIGHLIGHT_FADE = 0.25;
/**
 * The pressed line sinks to 96 % on the icon glyph's spring (ω 12.25, ζ 0.6)
 * under the highlight and springs back on release, holding at least 0.1 s so
 * a quick tap still shows it. The size is chosen by eye, not measured.
 */
export const LINE_PRESSED_SCALE = 0.96;
export const LINE_PRESS_OMEGA = 12.25;
export const LINE_PRESS_ZETA = 0.6;
export const LINE_PRESS_MIN_HOLD = 0.1;
/** After the user scrolls by hand, auto-follow resumes after this idle time. */
export const MANUAL_SCROLL_IDLE = 3;

/* ===================================================================== */
/*                         Now Playing controls                          */
/* ===================================================================== */
/**
 * Measured from a 60 fps screen recording of Apple Music's Now Playing
 * screen on an iPhone (402 × 874 pt, recorded at 588 × 1280 px, so
 * 1 pt = 1.4627 px). Lengths here are in pt, times in seconds. Glyph and bar
 * edges are sub-pixel fits (half-coverage crossings of lines fitted to each
 * edge), so the numbers are better than the recording's pixel size.
 */

/* ------------------------------------------------------- icon button */

/**
 * The pressed highlight is the lyric highlight (white added with
 * `plus-lighter`: every channel rises by the same 17 levels, +0.066 × white)
 * drawn as a circle centred on the glyph.
 *
 * It appears at 61.6 pt and narrows to 55.2 pt; on release it widens back
 * to 61.6 pt while fading out linearly over 0.34 s. Both moves are an
 * ease-in-out (sine) over 0.1425 s (fit RMS 0.05 pt). It fades in with an
 * ease-in (cubic) over 0.07 s, and stays at least 0.1 s, so a quick tap
 * still shows it.
 */
export const BUTTON_SIZE = 61.6;
export const BUTTON_HIGHLIGHT_ALPHA = 0.066;
export const BUTTON_DISC_PRESSED = 55.2;
export const BUTTON_DISC_DURATION = 0.1425;
export const BUTTON_DISC_FADE_IN = 0.07;
export const BUTTON_DISC_FADE_OUT = 0.34;
export const BUTTON_DISC_MIN_HOLD = 0.1;

/**
 * The glyph sinks to 75 % on a spring (ω 12.25, ζ 0.6) while pressed, and
 * springs back on release. The same spring (fit to 70 frames, RMS 0.3 %)
 * brings a replacing glyph in: it starts at 20 % and transparent, fades in
 * linearly over 0.18 s and overshoots by 6–9 % before settling, while the
 * outgoing glyph shrinks to 20 % and fades out over 0.08 s.
 */
export const GLYPH_PRESSED_SCALE = 0.75;
export const GLYPH_OMEGA = 12.25;
export const GLYPH_ZETA = 0.6;
export const GLYPH_IN_DELAY = 0.02;
export const GLYPH_IN_SCALE = 0.2;
export const GLYPH_IN_FADE = 0.18;
export const GLYPH_OUT_SCALE = 0.2;
export const GLYPH_OUT_DURATION = 0.08;

/**
 * Glyph outlines (pt, origin at the button's centre, y down). Corners are
 * circular arcs whose radius was fit to how far each rounded corner falls
 * short of its sharp vertex.
 *
 * Pause: two 11.96 × 39.69 bars 5.72 apart, corner radius 3.08.
 * Play: an equilateral triangle, vertical edge at x = −13.74, tip at
 *   x = +20.75 (so it sits 3.5 pt right of centre, as on the phone), 39.96 tall,
 *   0.34 pt lower than the pause bars, corner radius 3.35.
 * Forward / backward: two 21.7 × 25.56 triangles, the second starting
 *   19.66 to the right of the first (they overlap by 2.07), corner radius 2.15.
 *   The buttons sit 107.9 pt either side of play/pause.
 */
export const PAUSE_BAR_WIDTH = 11.96;
export const PAUSE_BAR_HEIGHT = 39.69;
export const PAUSE_GAP = 5.72;
export const PAUSE_RADIUS = 3.08;
export const PLAY_LEFT = -13.74;
export const PLAY_TIP = 20.75;
export const PLAY_HEIGHT = 39.96;
export const PLAY_RADIUS = 3.35;
export const PLAY_DY = 0.34;
export const SKIP_TRIANGLE_WIDTH = 21.7;
export const SKIP_TRIANGLE_HEIGHT = 25.56;
export const SKIP_STEP = 19.66;
export const SKIP_RADIUS = 2.15;
export const SKIP_BUTTON_OFFSET = 107.9;

/**
 * Favourite (☆) and more (⋯), beside the song name. Fit to the recording
 * by rendering candidates the way the phone and the recorder do (3×, then
 * downscaled) and minimising the pixel error; both layouts give the same
 * shapes to 0.04 pt.
 *
 * Star: a 1.96 pt white outline whose centre line is a five-pointed star
 * with points 11.48 pt and notches 4.23 pt from its centre, the points rounded
 * at 0.36 pt (fit RMS 6 levels, the video's noise floor).
 * Dots: three 4.14 pt dots 7.31 pt apart (RMS 3.7 levels).
 * Both sit on the vertical centre of the song name (cap top to artist
 * baseline), the star 20.25 pt after the end of the text column and the
 * dots 48.15 pt after the star (centres 305.75 and 353.9 pt from the left of
 * the 402 pt screen). Their press highlight isn't in the recording; they use
 * the transport buttons'.
 */
export const FAVORITE_OUTER = 11.48;
export const FAVORITE_INNER = 4.23;
export const FAVORITE_TIP_RADIUS = 0.36;
export const FAVORITE_STROKE = 1.96;
export const MORE_DOT = 4.14;
export const MORE_STEP = 7.31;
export const SONG_BUTTON_OFFSET = 20.25;
export const SONG_BUTTON_SPACING = 48.15;

/* ------------------------------------------------------- progress bar */

/**
 * A 6.93 pt capsule, inset 32 pt from the screen edges (338.1 pt long on
 * the phone). Both parts are white added with `plus-lighter`: the track
 * +0.162 (about the level of inactive lyrics), the elapsed part +0.43
 * (means over 4,300 samples on varied backgrounds).
 * The elapsed part ends in a straight edge and moves at constant speed.
 */
export const PROGRESS_THICKNESS = 6.93;
export const PROGRESS_TRACK_ALPHA = 0.162;
export const PROGRESS_FILL_ALPHA = 0.43;
/**
 * Times under the bar: SF Pro 12 pt semibold with tabular figures,
 * +0.28 white (plus-lighter), baseline 25.3 pt below the bar's centre line;
 * elapsed time flush with the bar's start, remaining time ("−3:32", with a
 * minus sign) flush with its end.
 */
export const PROGRESS_LABEL_SIZE = 12;
export const PROGRESS_LABEL_WEIGHT = 600;
export const PROGRESS_LABEL_ALPHA = 0.28;
export const PROGRESS_LABEL_BASELINE = 25.3;
/**
 * Scrubbing. The recording has no scrubbing in it, so these follow Apple
 * Music's behaviour but the numbers are estimates, not measurements:
 * the bar thickens and brightens while held, the position follows the
 * finger 1 : 1 from wherever it was (a tap alone doesn't seek), and the bar
 * stretches with resistance past either end.
 */
export const SCRUB_THICKNESS = 12;
export const SCRUB_TRACK_ALPHA = 0.25;
export const SCRUB_FILL_ALPHA = 0.9;
export const SCRUB_LABEL_ALPHA = 0.6;
export const SCRUB_OMEGA = (2 * Math.PI) / 0.35;
export const SCRUB_ZETA = 0.85;
/** Past an end, the bar stretches by d × this (d = drag distance past the end, pt), at most `SCRUB_STRETCH_MAX` pt. */
export const SCRUB_STRETCH_RESISTANCE = 0.15;
export const SCRUB_STRETCH_MAX = 12;

/* -------------------------------------------------------------- cover */

/**
 * Artwork corners: Apple's continuous ("squircle") corner, scaling with the
 * cover. Rendered candidates were compared with the recording's corner edge
 * (rows and columns, 1.5–10 px from the corner): the closest is CSS
 * `border-radius: 19%` with `corner-shape: superellipse(1.5)` (RMS 0.13 px
 * on the recording). Where `corner-shape` isn't supported, the closest
 * circular radius is 14.3 % (RMS 0.21 px).
 */
export const COVER_CORNER_EXTENT = 0.19;
export const COVER_CORNER_SUPERELLIPSE = 1.5;
export const COVER_CORNER_RADIUS = 0.143;

/* --------------------------------------------------------- song info */

/**
 * Song name and artist, measured in the same recording in its two layouts.
 *
 * Compact (beside the 71.4 pt artwork over the lyrics): the title is SF Pro
 * 17 pt semibold (x-height 9.08 pt, ascenders 12.6 pt) and the artist 15 pt
 * regular, with baselines 18.5 pt apart.
 * Large (under the full-size artwork): both 20 pt, title semibold and
 * artist regular, with baselines 24.0 pt apart.
 *
 * The title is opaque white. The artist is white added with `plus-lighter`
 * at 0.43, the level of the progress bar's elapsed part: its glyph cores
 * rise by the same amount in every channel (74 frames), and rendering at
 * 0.43 reproduces their brightness.
 * Text that doesn't fit is cut at the column's end, with no ellipsis, and
 * fades out linearly over the last 12.3 pt (compact) or 22.6 pt (large) of
 * the column. In both layouts the column ends 285.5 pt from the left edge of the
 * screen, before the favourite button; the text starts 116.6 pt in (compact,
 * 13.2 pt after the artwork) or 32.8 pt in (large). The text didn't scroll in 20 s of
 * recording, so there is no marquee.
 */
export const SONG_INFO = {
  compact: { titleSize: 17, artistSize: 15, baselineGap: 18.5, fade: 12.3 },
  large: { titleSize: 20, artistSize: 20, baselineGap: 24, fade: 22.6 },
} as const;
export const SONG_TITLE_WEIGHT = 600;
export const SONG_ARTIST_WEIGHT = 400;
export const SONG_ARTIST_ALPHA = 0.43;
