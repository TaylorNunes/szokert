import { describe, expect, it } from 'vitest';
import wordKeyCases from '../../scripts/fixtures/word_key_cases.json';
import { deinflect, normalizeEnglish, textWordKeys, wordKey } from './english';

describe('textWordKeys', () => {
  it.each(wordKeyCases as [string, string[]][])('%s → %j, like the Python build', (text, expected) => {
    expect(textWordKeys(text)).toEqual(expected);
  });

  it('drops stop words and reduces plurals', () => {
    expect(wordKey('the')).toBe('');
    expect(wordKey('boxes')).toBe('box');
    expect(wordKey('glass')).toBe('glass');
  });
});

describe('normalizeEnglish', () => {
  it.each([
    ['To See', 'see'],
    ['  the   House ', 'house'],
    ['an apple', 'apple'],
    ['good morning!', 'good morning'],
    ['"beautiful"', 'beautiful'],
    ['toast', 'toast'],
  ])('%s → %s', (q, expected) => {
    expect(normalizeEnglish(q)).toBe(expected);
  });
});

describe('deinflect', () => {
  it.each([
    ['houses', 'house'],
    ['cities', 'city'],
    ['watches', 'watch'],
    ['watched', 'watch'],
    ['liked', 'like'],
    ['stopped', 'stop'],
    ['running', 'run'],
    ['making', 'make'],
    ['studied', 'study'],
    ['knives', 'knife'],
    ['bigger', 'big'],
    ['happiest', 'happy'],
    ['went', 'go'],
    ['children', 'child'],
    ["dog's", 'dog'],
    ['running shoes', 'running shoe'],
  ])('%s → %s', (word, base) => {
    expect(deinflect(word)).toContain(base);
  });

  it('never returns the word itself or one-letter stems', () => {
    for (const w of ['is', 'house', 'sing', 'bed']) {
      const out = deinflect(w);
      expect(out).not.toContain(w);
      expect(out.every((x) => x.length >= 2)).toBe(true);
    }
  });
});
