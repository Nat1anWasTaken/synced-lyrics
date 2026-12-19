/** A timed piece of a lyric line. Times are in seconds. */
export interface LyricSyllable {
  /**
   * The syllable's text. Whitespace at the end (e.g. `"run "`) ends a word;
   * syllables with no whitespace between them form one word (`"a"`, `"way"`).
   */
  text: string;
  start: number;
  end: number;
  /** Optional romanization shown under the syllable (e.g. `"dal"` for `"달"`). */
  roman?: string;
}

export type LineAlign = 'start' | 'end';

export interface LyricLine {
  /** When the line begins. Defaults to its first syllable's start. */
  start: number;
  /** When the line ends. Defaults to its last syllable's end. */
  end: number;
  /**
   * Word- or syllable-timed content. Leave it empty for line-synced lyrics;
   * `text` is then shown and the whole line lights up when it starts.
   */
  syllables: LyricSyllable[];
  /** Plain text for line-synced lyrics. Ignored when `syllables` is non-empty. */
  text?: string;
  /** `'end'` right-aligns the line, as Apple Music does for a second singer in a duet. */
  align?: LineAlign;
  /** Singer id from the source (TTML `ttm:agent`), kept for callers. */
  agent?: string;
  /** Background vocals, shown smaller under the main text while the line is active. */
  background?: LyricSyllable[];
  /**
   * A translation of the whole line, shown in smaller type under it (and
   * above any background vocals). It has no timing of its own: it brightens
   * when the line starts and dims with it when the line ends.
   */
  translation?: string;
}

export interface Lyrics {
  lines: LyricLine[];
}

/** Everything `setLyrics` accepts. */
export type LyricsInput =
  | string // LRC, enhanced LRC or TTML
  | Lyrics
  | LyricLineInput[]
  | { lines: LyricLineInput[] };

export interface LyricLineInput {
  start?: number;
  end?: number;
  text?: string;
  syllables?: LyricSyllable[];
  /** Alias of `syllables`. */
  words?: LyricSyllable[];
  align?: LineAlign;
  agent?: string;
  background?: LyricSyllable[];
  translation?: string;
}
