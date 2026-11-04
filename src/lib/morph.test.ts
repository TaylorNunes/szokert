import { describe, expect, it } from 'vitest';
import fixture from '../../scripts/fixtures/morph_source.json';
import { fold } from './fold';
import { Analyser, tagSlot, type Analysis, type MorphSource } from './morph';

/** The tiny dictionary shared with the Android tests (scripts/fixtures/morph_source.json). */
const FIXTURE = fixture as unknown as {
  tags: string[];
  lemmas: [string, string, number, number][];
  forms: [string, number, number][];
};

function analyser(): Analyser {
  const byFolded = new Map<string, [string, number, number][]>();
  for (const row of FIXTURE.forms) byFolded.set(fold(row[0]), [...(byFolded.get(fold(row[0])) ?? []), row]);
  const src: MorphSource = {
    tags: FIXTURE.tags.map((t) => (t ? t.split(' ') : [])),
    info: (id) => FIXTURE.lemmas[id] && { pos: FIXTURE.lemmas[id][1], rank: FIXTURE.lemmas[id][2], noPart: FIXTURE.lemmas[id][3] === 1 },
    forms: async (folded) => byFolded.get(folded) ?? [],
  };
  return new Analyser(src);
}

/** "magyar + óra + -m": each analysis as text. */
const pieces = (a: Analysis) => a.pieces.map((p) => (p.kind === 'suffix' ? `-${p.text}` : p.kind === 'prefix' ? `${p.text}-` : p.kind === 'unknown' ? `?${p.text}` : p.base ?? p.text)).join(' + ');
async function analyses(word: string): Promise<string[]> {
  return (await analyser().analyse(word)).map(pieces);
}

describe('word analyser', () => {
  it('splits compounds, with a table form as the last word', async () => {
    expect((await analyses('magyarórám'))[0]).toBe('magyar + órám');
    expect(await analyses('magyarórám')).toContain('magyar + óra + -m');
    expect((await analyses('magyarórámon'))[0]).toBe('magyar + órám + -on');
    expect((await analyses('almafát'))[0]).toBe('alma + fa + -t');
  });

  it('takes long chains of derivations and endings apart', async () => {
    expect(await analyses('bizonytalanságainkról')).toContain('bizonytalan + -ság + -aink + -ról');
    expect((await analyses('kutyátlanság'))[0]).toBe('kutya + -tlan + -ság');
  });

  it('undoes -val/-vá assimilation and final vowel lengthening', async () => {
    expect((await analyses('házzal'))[0]).toBe('ház + -zal');
    expect((await analyses('busszal'))[0]).toBe('busz + -szal');
    expect((await analyses('ággyal'))[0]).toBe('ágy + -gyal');
    expect((await analyses('almát'))[0]).toBe('alma + -t');
    expect((await analyses('unokámmal'))[0]).toBe('unoka + -m + -mal');
  });

  it('chooses each suffix by vowel harmony and the sound before it', async () => {
    const [kutya] = await analyser().analyse('kutyátlanság');
    expect(kutya.pieces.map((p) => p.text)).toEqual(['kutya', 'tlan', 'ság']);
    // -at only after a consonant, -t after a vowel.
    expect(await analyses('almát')).not.toContain('alma + -at');
  });

  it('takes preverbs off verbs and nouns made from verbs, not off other words', async () => {
    expect(await analyses('megláttam')).toContain('meg- + lát + -tam');
    expect(await analyses('elkapta')).toContain('el- + kap + -ta');
    expect((await analyses('megemlékezést'))[0]).toBe('meg- + emlékezés + -t');
    expect((await analyses('felszarvazott'))[0]).toBe('fel- + szarv + -az + -ott');
    expect(await analyses('beszél')).toEqual([]);
  });

  it('reads leg- + comparative as a superlative', async () => {
    expect((await analyses('legszebb'))[0]).toBe('leg- + szebb');
  });

  it('knows -ik verbs and words that drop a vowel', async () => {
    expect((await analyses('öltöző'))[0]).toBe('öltözik + -ő');
    expect((await analyses('figyelmes'))[0]).toBe('figyelem + -es');
  });

  it('keeps names, abbreviations, pronouns and short adverbs out of compounds', async () => {
    expect(await analyses('nyugat')).toEqual([]); // ny "W" + ugat
    expect(await analyses('teker')).toEqual([]); // te + kér
    expect(await analyses('hagyma')).toEqual([]); // hagy + ma
    expect(await analyses('szandál')).toEqual([]); // Szanda + -l: names take few suffixes
  });

  it('treats accents as typed, or as a hint when only some are typed', async () => {
    expect((await analyses('korszak'))[0]).toBe('kor + szak');
    expect((await analyses('magyarorám'))[0]).toBe('magyar + órám');
    expect(await analyses('almat')).toContain('alma + -t');
  });

  it('reads an unknown word with a Hungarian ending as a name', async () => {
    expect(await analyses('Vegasban')).toEqual(['?vegas + -ban']);
    expect(await analyses('yorkban')).toEqual(['?york + -ban']);
  });

  it('leaves dictionary forms and nonsense alone', async () => {
    expect(await analyses('kutya')).toEqual([]);
    expect(await analyses('ház')).toEqual([]);
    expect(await analyses('x')).toEqual([]);
    expect(await analyses('')).toEqual([]);
  });

  it('splits a table form into the entry and its endings when asked', async () => {
    const split = await analyser().analyse('órám', { lemmaId: 1, maxWords: 1, strictAccents: true });
    expect(split.map(pieces)).toEqual(['óra + -m']);
    expect(await analyser().analyse('lovak', { lemmaId: 21, maxWords: 1, strictAccents: true })).toEqual([]);
  });

  it('places table forms in the order of suffixes', () => {
    expect(tagSlot([])).toBe(0);
    expect(tagSlot(['inessive', 'singular'])).toBe(5);
    expect(tagSlot(['first-person', 'possessive', 'possessed-single', 'singular'])).toBe(3);
    expect(tagSlot(['comparative'])).toBe(2);
    expect(tagSlot(['first-person', 'indefinite', 'indicative', 'past', 'singular'])).toBe(9);
  });
});
