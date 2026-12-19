import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLyrics, parseLRC, parseTime } from '../src/core/parse.js';

test('parseTime handles clock values', () => {
  assert.equal(parseTime('1:02.5'), 62.5);
  assert.equal(parseTime('00:01:02.250'), 62.25);
  assert.equal(parseTime('62.5s'), 62.5);
  assert.equal(parseTime('1500ms'), 1.5);
  assert.equal(parseTime(''), undefined);
});

test('line-synced LRC: each line lasts until the next', () => {
  const { lines } = parseLRC('[00:01.00]first line\n[00:04.50]second line\n[00:09.00]');
  assert.equal(lines.length, 2);
  assert.equal(lines[0].start, 1);
  assert.equal(lines[0].end, 4.5);
  assert.equal(lines[0].text, 'first line');
  assert.equal(lines[1].end, 9);
});

test('enhanced LRC: word timings, syllables and duet marker', () => {
  const { lines } = parseLRC("[00:12.00]v2: <00:12.00>Can't <00:12.40>run <00:12.80>a<00:13.00>way<00:13.60>");
  const l = lines[0];
  assert.equal(l.align, 'end');
  assert.deepEqual(
    l.syllables.map((s) => [s.text, s.start, s.end]),
    [["Can't ", 12, 12.4], ['run ', 12.4, 12.8], ['a', 12.8, 13], ['way', 13, 13.6]],
  );
  assert.equal(l.start, 12);
  assert.equal(l.end, 13.6);
});

test('LRC offset tag shifts every time', () => {
  const { lines } = parseLRC('[offset:+500]\n[00:01.00]hi');
  assert.equal(lines[0].start, 1.5);
});

test('JSON model: words alias, defaults and sorting', () => {
  const { lines } = normalizeLyrics({
    lines: [
      { words: [{ text: 'b', start: 5, end: 6 }] },
      { start: 1, text: 'a' },
    ],
  });
  assert.equal(lines[0].text, 'a');
  assert.equal(lines[0].end, 5); // line-synced: until the next line
  assert.equal(lines[1].start, 5);
  assert.equal(lines[1].end, 6);
});

test('strings are auto-detected', () => {
  assert.equal(normalizeLyrics('[00:01.00]x').lines.length, 1);
  assert.equal(normalizeLyrics('{"lines":[{"start":1,"text":"x"}]}').lines.length, 1);
});

test('JSON model: translations are kept, trimmed, and blank ones dropped', () => {
  const { lines } = normalizeLyrics({
    lines: [
      { start: 1, text: 'a', translation: '  一  ' },
      { start: 2, text: 'b', translation: '   ' },
      { start: 3, text: 'c' },
    ],
  });
  assert.equal(lines[0].translation, '一');
  assert.equal(lines[1].translation, undefined);
  assert.equal(lines[2].translation, undefined);
});
