import type { LyricLine, LyricLineInput, Lyrics, LyricsInput, LyricSyllable } from './types.js';

/** Turn any supported input into normalized, time-sorted lyrics. */
export function normalizeLyrics(input: LyricsInput | null | undefined): Lyrics {
  if (input == null) return { lines: [] };
  if (typeof input === 'string') {
    const s = input.trim();
    if (s.startsWith('<')) return parseTTML(s);
    if (s.startsWith('{') || s.startsWith('[{') || s === '[]') return normalizeLyrics(JSON.parse(s));
    return parseLRC(s);
  }
  const raw: LyricLineInput[] = Array.isArray(input) ? input : input.lines;
  const lines: LyricLine[] = [];
  for (const l of raw) {
    const syllables = (l.syllables ?? l.words ?? [])
      .filter((s) => s && typeof s.text === 'string')
      .map((s) => ({ text: s.text, start: +s.start, end: +s.end, roman: s.roman }));
    const start = l.start ?? syllables[0]?.start;
    const end = l.end ?? syllables[syllables.length - 1]?.end ?? start;
    if (start == null || !Number.isFinite(start)) continue;
    lines.push({
      start,
      end: Math.max(end ?? start, start),
      syllables,
      text: l.text ?? syllables.map((s) => s.text).join(''),
      align: l.align,
      agent: l.agent,
      background: l.background?.map((s) => ({ ...s })),
      translation: l.translation?.trim() || undefined,
    });
  }
  lines.sort((a, b) => a.start - b.start);
  // Line-synced lines without an explicit end last until the next line.
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.syllables.length === 0 && l.end <= l.start) l.end = lines[i + 1]?.start ?? l.start + 5;
  }
  return { lines };
}

/* ------------------------------------------------------------------ time */

/** Parse `1:02.5`, `00:01:02.500`, `62.5`, `62.5s`, `62500ms`. */
export function parseTime(v: string | null | undefined): number | undefined {
  if (v == null) return undefined;
  const s = v.trim();
  if (!s) return undefined;
  if (s.endsWith('ms')) return parseFloat(s) / 1000;
  if (s.endsWith('s') && !s.includes(':')) return parseFloat(s);
  const parts = s.split(':').map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return undefined;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

/* ------------------------------------------------------------------- LRC */

const LRC_TIME = /\[(\d+):(\d+(?:[.:]\d+)?)\]/g;
const LRC_WORD = /<(\d+):(\d+(?:[.:]\d+)?)>/g;

function lrcSeconds(m: string, s: string): number {
  return parseInt(m, 10) * 60 + parseFloat(s.replace(':', '.'));
}

/**
 * LRC with optional word timing ("enhanced LRC"):
 *   [00:12.00]<00:12.00>Can't <00:12.40>run <00:12.80>a<00:13.00>way<00:13.60>
 * `v2:` at the start of a line's text right-aligns it (duet).
 */
export function parseLRC(text: string): Lyrics {
  let offset = 0;
  const lines: LyricLineInput[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const off = /^\[offset:\s*([+-]?\d+)\]/i.exec(rawLine.trim());
    if (off) {
      offset = parseInt(off[1], 10) / 1000;
      continue;
    }
    const stamps: number[] = [];
    LRC_TIME.lastIndex = 0;
    let m: RegExpExecArray | null;
    let lastIndex = 0;
    while ((m = LRC_TIME.exec(rawLine)) && m.index === lastIndex) {
      stamps.push(lrcSeconds(m[1], m[2]));
      lastIndex = LRC_TIME.lastIndex;
    }
    if (!stamps.length) continue;
    let body = rawLine.slice(lastIndex);
    let align: 'start' | 'end' | undefined;
    const duet = /^\s*(v1|v2|v3)\s*:\s*/i.exec(body);
    if (duet) {
      align = duet[1].toLowerCase() === 'v2' ? 'end' : 'start';
      body = body.slice(duet[0].length);
    }
    const syllables: LyricSyllable[] = [];
    LRC_WORD.lastIndex = 0;
    const marks: { t: number; at: number; len: number }[] = [];
    while ((m = LRC_WORD.exec(body))) marks.push({ t: lrcSeconds(m[1], m[2]), at: m.index, len: m[0].length });
    if (marks.length) {
      for (let i = 0; i < marks.length; i++) {
        const from = marks[i].at + marks[i].len;
        const to = i + 1 < marks.length ? marks[i + 1].at : body.length;
        const word = body.slice(from, to);
        if (!word) continue;
        const end = i + 1 < marks.length ? marks[i + 1].t : marks[i].t + 0.5;
        syllables.push({ text: word, start: marks[i].t, end });
      }
    }
    const plain = body.replace(LRC_WORD, '').trim();
    if (!plain && !syllables.length) {
      // An empty timed line marks the end of the previous line.
      for (const t of stamps) lines.push({ start: t + offset, text: '' });
      continue;
    }
    for (const t of stamps) {
      lines.push({
        start: t + offset,
        text: plain,
        syllables: syllables.map((s) => ({ ...s, start: s.start + offset, end: s.end + offset })),
        align,
      });
    }
  }
  lines.sort((a, b) => a.start! - b.start!);
  const out: LyricLineInput[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.text && !l.syllables?.length) continue;
    const next = lines[i + 1]?.start;
    const lastWord = l.syllables?.[l.syllables.length - 1];
    l.end = lastWord ? lastWord.end : next ?? l.start! + 5;
    if (lastWord && next != null && lastWord.end > next && l.syllables!.length === 1) l.end = next;
    out.push(l);
  }
  return normalizeLyrics(out);
}

/* ------------------------------------------------------------------ TTML */

const TTM = 'http://www.w3.org/ns/ttml#metadata';

/**
 * TTML as served by Apple Music: `<p>` per line, `<span>` per syllable,
 * whitespace between spans marks word boundaries, `ttm:agent` picks the
 * singer and `ttm:role="x-bg"` marks background vocals. Transliterations
 * in `<transliterations>` metadata become romanization, and the first
 * language in `<translations>` metadata (or a `ttm:role="x-translation"`
 * span inside the line) becomes the line's translation.
 */
export function parseTTML(xml: string): Lyrics {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('am-lyrics: invalid TTML');

  const agentOrder: string[] = [];
  const agentSide = (agent: string | null): 'start' | 'end' => {
    if (!agent) return 'start';
    if (!agentOrder.includes(agent)) agentOrder.push(agent);
    return agentOrder.indexOf(agent) % 2 === 1 ? 'end' : 'start';
  };

  // Romanization keyed by line id.
  const roman = new Map<string, string[]>();
  for (const tr of Array.from(doc.getElementsByTagName('transliteration'))) {
    for (const t of Array.from(tr.getElementsByTagName('text'))) {
      const key = t.getAttribute('for');
      if (!key) continue;
      const spans = Array.from(t.getElementsByTagName('span'));
      roman.set(key, spans.length ? spans.map((s) => (s.textContent ?? '').trim()) : [(t.textContent ?? '').trim()]);
    }
  }

  // Translations keyed by line id, from the first <translation> (language) that has any text.
  // A line it leaves out has none (or its inline one): other languages don't fill gaps.
  // Background-vocal parts (x-bg spans) are left out; only the main line is translated.
  const translated = new Map<string, string>();
  for (const tr of Array.from(doc.getElementsByTagName('translation'))) {
    for (const t of Array.from(tr.getElementsByTagName('text'))) {
      const key = t.getAttribute('for');
      const text = mainText(t);
      if (key && text && !translated.has(key)) translated.set(key, text);
    }
    if (translated.size) break;
  }

  const getAttr = (el: Element, name: string) =>
    el.getAttribute(name) ?? el.getAttributeNS(TTM, name.replace(/^ttm:/, '')) ?? null;

  const collect = (el: Element, out: LyricSyllable[], bg: LyricSyllable[], inBg: boolean) => {
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === 3) {
        const ws = node.textContent ?? '';
        const target = inBg ? bg : out;
        if (/\s/.test(ws) && target.length) target[target.length - 1].text += ' ';
        continue;
      }
      if (node.nodeType !== 1) continue;
      const span = node as Element;
      const role = getAttr(span, 'ttm:role');
      if (role === 'x-bg') {
        collect(span, out, bg, true);
        continue;
      }
      if (role === 'x-translation') {
        if (!inBg && inline.translation == null) inline.translation = mainText(span);
        continue;
      }
      if (role === 'x-roman') continue;
      const begin = parseTime(span.getAttribute('begin'));
      const end = parseTime(span.getAttribute('end'));
      const hasSpanChild = Array.from(span.children).some((c) => c.localName === 'span');
      if (hasSpanChild || begin == null || end == null) {
        collect(span, out, bg, inBg);
        continue;
      }
      let text = span.textContent ?? '';
      if (inBg) text = text.replace(/^\(/, '').replace(/\)$/, '');
      (inBg ? bg : out).push({ text, start: begin, end });
    }
  };

  const inline: { translation?: string } = {};
  const lines: LyricLineInput[] = [];
  for (const p of Array.from(doc.getElementsByTagName('p'))) {
    inline.translation = undefined;
    const begin = parseTime(p.getAttribute('begin'));
    const end = parseTime(p.getAttribute('end'));
    const syllables: LyricSyllable[] = [];
    const background: LyricSyllable[] = [];
    collect(p, syllables, background, false);
    for (const list of [syllables, background]) {
      if (list.length) list[list.length - 1].text = list[list.length - 1].text.replace(/\s+$/, '');
    }
    const key = p.getAttribute('itunes:key') ?? p.getAttribute('key');
    const r = key ? roman.get(key) : undefined;
    if (r && r.length === syllables.length) syllables.forEach((s, i) => (s.roman = r[i]));
    const agent = getAttr(p, 'ttm:agent');
    lines.push({
      start: begin ?? syllables[0]?.start,
      end: end ?? syllables[syllables.length - 1]?.end,
      // Line-synced: the line's own text, without inline translation or romanization spans.
      text: syllables.length ? undefined : textWithout(p, ['x-translation', 'x-roman']),
      syllables,
      background: background.length ? background : undefined,
      agent: agent ?? undefined,
      align: agentSide(agent),
      translation: (key ? translated.get(key) : undefined) ?? inline.translation,
    });
  }
  return normalizeLyrics(lines);
}

/** Text of an element without its background-vocal (`ttm:role="x-bg"`) spans, whitespace collapsed. */
const mainText = (el: Element): string => textWithout(el, ['x-bg']);

/** Text of an element without the spans of the given `ttm:role`s, whitespace collapsed once at the end. */
function textWithout(el: Element, roles: string[]): string {
  const collect = (e: Element): string => {
    let out = '';
    for (const node of Array.from(e.childNodes)) {
      if (node.nodeType === 3) out += node.textContent ?? '';
      else if (node.nodeType === 1) {
        const c = node as Element;
        const role = c.getAttribute('ttm:role') ?? c.getAttributeNS(TTM, 'role');
        if (!role || !roles.includes(role)) out += collect(c);
      }
    }
    return out;
  };
  return collect(el).replace(/\s+/g, ' ').trim();
}
