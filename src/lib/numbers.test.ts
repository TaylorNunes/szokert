import { describe, expect, it } from 'vitest';
import { englishNumber, englishOrdinal, hungarianNumber, hungarianOrdinal, numberParts, parseNumber } from './numbers';

describe('numbers', () => {
  it.each([
    [0, 'nulla'],
    [5, 'öt'],
    [12, 'tizenkettő'],
    [22, 'huszonkettő'],
    [100, 'száz'],
    [200, 'kétszáz'],
    [1000, 'ezer'],
    [1160, 'ezerszázhatvan'],
    [1999, 'ezerkilencszázkilencvenkilenc'],
    [2000, 'kétezer'],
    [2016, 'kétezer-tizenhat'],
    [22000, 'huszonkétezer'],
    [1_000_000, 'egymillió'],
    [3_500_000, 'hárommillió-ötszázezer'],
  ])('writes %i as %s', (n, hu) => {
    expect(hungarianNumber(n)).toBe(hu);
  });

  it.each([
    [1, 'első'],
    [2, 'második'],
    [3, 'harmadik'],
    [11, 'tizenegyedik'],
    [22, 'huszonkettedik'],
    [100, 'századik'],
    [1000, 'ezredik'],
    [1160, 'ezerszázhatvanadik'],
  ])('writes the %i. as %s', (n, hu) => {
    expect(hungarianOrdinal(n)).toBe(hu);
  });

  it('writes English', () => {
    expect(englishNumber(1160)).toBe('one thousand one hundred sixty');
    expect(englishNumber(21)).toBe('twenty-one');
    expect(englishOrdinal(1160)).toBe('one thousand one hundred sixtieth');
    expect(englishOrdinal(12)).toBe('twelfth');
    expect(englishOrdinal(3)).toBe('third');
  });

  it('splits by place value', () => {
    expect(numberParts(1981).map((p) => [p.text, p.value])).toEqual([['ezer', 1000], ['kilencszáz', 900], ['nyolcvanegy', 81]]);
  });

  it('reads digits, ordinals and endings', () => {
    expect(parseNumber('1160')).toMatchObject({ value: 1160, fromDigits: true, ordinal: false, hungarian: 'ezerszázhatvan' });
    expect(parseNumber('1 160')?.value).toBe(1160);
    expect(parseNumber('1.160')?.value).toBe(1160);
    expect(parseNumber('5.')).toMatchObject({ value: 5, ordinal: true, hungarianOrdinal: 'ötödik' });
    expect(parseNumber('1160-ban')).toMatchObject({ value: 1160, ending: 'ban', lastWords: ['hatvan', 'ezerszázhatvan'] });
    expect(parseNumber('1000000000000')).toBeNull();
  });

  it('reads number words with or without accents, hyphens and endings', () => {
    expect(parseNumber('ezerszazhatvan')?.value).toBe(1160);
    expect(parseNumber('ezerszázhatvanban')).toMatchObject({ value: 1160, ending: 'ban' });
    expect(parseNumber('ezerszázhatvanadik')).toMatchObject({ value: 1160, ordinal: true });
    expect(parseNumber('kétezer-tizenhat')?.value).toBe(2016);
    expect(parseNumber('huszonkettedik')).toMatchObject({ value: 22, ordinal: true });
  });

  it('leaves single number words and other words alone', () => {
    for (const w of ['hat', 'száz', 'első', 'hathat', 'tizen', 'százalék', 'ház']) expect(parseNumber(w)).toBeNull();
  });
});
