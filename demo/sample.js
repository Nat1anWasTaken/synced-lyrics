// Original sample lyrics for the demo (written for this project).
//
// `line(start, end, "We fol|ded our names")` spreads syllable timings over
// [start, end] by character count; `|` splits a word into syllables.

export function line(start, end, spec, extra = {}) {
  const words = spec.split(' ');
  const syl = words.flatMap((w, wi) =>
    w.split('|').map((s, si, arr) => ({ text: s + (si === arr.length - 1 && wi < words.length - 1 ? ' ' : ''), weight: Math.max(1, s.length) })),
  );
  const total = syl.reduce((a, s) => a + s.weight, 0);
  let t = start;
  const syllables = syl.map((s) => {
    const d = ((end - start) * s.weight) / total;
    const out = { text: s.text, start: +t.toFixed(3), end: +(t + d).toFixed(3) };
    t += d;
    return out;
  });
  return { start, end, syllables, ...extra };
}

/** Korean (or any script) with romanization: [["우리는", "u ri neun"], ...], one roman syllable per character. */
export function roman(start, end, pairs, extra = {}) {
  const chars = pairs.flatMap(([word, rom], wi) => {
    const r = rom.split(' ');
    return [...word].map((ch, ci, arr) => ({
      text: ch + (ci === arr.length - 1 && wi < pairs.length - 1 ? ' ' : ''),
      roman: r[ci] ?? '',
    }));
  });
  const d = (end - start) / chars.length;
  return {
    start,
    end,
    syllables: chars.map((c, i) => ({ ...c, start: +(start + i * d).toFixed(3), end: +(start + (i + 1) * d).toFixed(3) })),
    ...extra,
  };
}

export const SAMPLE = {
  lines: [
    line(6.2, 9.4, 'We fol|ded our names in|to pa|per lan|terns', { translation: '我們把名字折進紙燈籠裡' }),
    line(9.6, 12.4, 'and let the ri|ver car|ry them a|way', { translation: '讓河水把它們帶走' }),
    line(12.7, 15.9, 'I watched the light go un|der the bridge', { align: 'end', translation: '我看著燈光沒入橋下' }),
    line(16.0, 18.6, 'and won|dered where the qui|et goes', { align: 'end', translation: '想著寂靜會去向何方' }),
    roman(19.0, 22.2, [['우리는', 'u ri neun'], ['아직', 'a jik'], ['여기', 'yeo gi'], ['있어', 'it eo']], { translation: 'We are still here' }),
    roman(22.4, 25.2, [['조용한', 'jo yong han'], ['밤에', 'bam e']], { translation: 'On a quiet night' }),
    line(25.6, 28.8, 'Hold on, hold on', {
      background: line(27.2, 28.6, 'hold on').syllables,
      translation: '撐住，再撐一下',
    }),
    line(29.0, 33.6, 'the night is long but we are lon|ger', { translation: '夜很長，但我們更長久' }),
    // A long gap: the three dots breathe here.
    line(40.5, 43.2, 'Morn|ing finds us on the shore', { translation: '清晨在岸邊找到了我們' }),
    { start: 43.6, end: 46.4, syllables: [...'我們還在這裡'].map((ch, i) => ({ text: ch, start: 43.6 + i * 0.4, end: 44.0 + i * 0.4 })), translation: 'We are still here' },
    line(46.8, 50.2, 'count|ing all the lights that made it home'),
    line(50.6, 53.0, 'made it home', { align: 'end' }),
  ],
};
