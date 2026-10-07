import { describe, expect, it } from 'vitest';
import { glossHead, renderEnglish } from './render';
import type { Step } from './stemmer';
import type { Lemma } from './types';

const lemma = (w: string, pos: string, ...senses: [string, string[]?][]): Lemma => ({
  w,
  pos,
  s: senses.map(([g, t]) => (t ? { g, t } : { g })),
});

const lat = lemma('lát', 'verb', ['to see (to perceive with the eyes)', ['transitive']], ['seeing']);
const nez = lemma('néz', 'verb', ['to look (at something -t/-ot/-at/-et/-öt or -ra/-re)', ['ambitransitive']]);
const keres = lemma('keres', 'verb', ['to look for; to seek; to search for', ['transitive']]);
const van = lemma('van', 'verb', ['to be', ['copulative']], ['there to be, to exist']);
const kell = lemma('kell', 'verb', ['must, need to, have to', ['auxiliary']], ['to be needed']);
const megy = lemma('megy', 'verb', ['to go, travel (whether on foot or by any vehicle)', ['intransitive']]);
const fekszik = lemma('fekszik', 'verb', ['to lie (to be in a horizontal position)', ['intransitive']]);
const haz = lemma('ház', 'noun', ['house, building (closed structure with walls and a roof)']);
const ember = lemma('ember', 'noun', ['person'], ['human (a human being, whether man, woman or child)']);
const gyerek = lemma('gyerek', 'noun', ["alternative form of gyermek (“(ones') child”)", ['alternative']]);
const viz = lemma('víz', 'noun', ['water (liquid H₂O)', ['countable', 'uncountable']]);
const nagy = lemma('nagy', 'adj', ['big, great']);
const jo = lemma('jó', 'adj', ['good (good for something (can be used for) -ra/-re)']);
const szep = lemma('szép', 'adj', ['beautiful']);

const t = (tags: string) => (tags ? tags.split(' ') : []);
const caseStep = (piece: string, tag: string): Step => ({ piece, part: { label: tag, hint: '' }, tag });

describe('glossHead', () => {
  it.each([
    ['to see (to perceive with the eyes)', 'verb', 'see'],
    ['to look (at something -t/-ot/-at/-et/-öt or -ra/-re)', 'verb', 'look at'],
    ['to ask (for), to make a request', 'verb', 'ask for'],
    ['to wait for someone or something (with -ra/-re)', 'verb', 'wait for'],
    ['to think something, to have some opinion', 'verb', 'think'],
    ['to give or shift (something) to or near someone', 'verb', 'give'],
    ['to be one’s turn', 'verb', null],
    ['house, building (closed structure)', 'noun', 'house'],
    ['an important person', 'noun', null],
    ["alternative form of gyermek (“(ones') child”)", 'noun', 'child'],
    ['Kér (one of the seven Hungarian tribes)', 'noun', null],
    ['big, great', 'adj', 'big'],
    ['to see', 'noun', null],
  ] as const)('%s (%s) → %s', (gloss, kind, expected) => {
    expect(glossHead(gloss, kind)).toBe(expected);
  });
});

describe('verbs', () => {
  it.each([
    [lat, 'first-person indicative object-second-person past singular', 'I saw you'],
    [lat, 'first-person indicative object-second-person present singular', 'I see you'],
    [lat, 'definite first-person indicative present singular', 'I see it'],
    [lat, 'first-person indefinite indicative present singular', 'I see'],
    [lat, 'definite indicative past singular third-person', 'he/she saw it'],
    [lat, 'indefinite indicative present singular third-person', 'he/she sees'],
    [lat, 'conditional first-person indefinite present singular', 'I would see'],
    [lat, 'first-person indefinite indicative potential present singular', 'I can see'],
    [lat, 'first-person indefinite indicative past potential singular', 'I could see'],
    [lat, 'indefinite present second-person singular subjunctive', 'see!'],
    [lat, 'definite present second-person singular subjunctive', 'see it!'],
    [lat, 'first-person indefinite present singular subjunctive', 'let me see'],
    [lat, 'definite first-person plural present subjunctive', "let's see it"],
    [lat, 'indefinite present singular subjunctive third-person', 'let him/her see'],
    [lat, 'infinitive', 'to see'],
    [lat, 'first-person infinitive personal singular', 'for me to see'],
    [lat, 'participle present', 'seeing'],
    [lat, 'participle past', 'seen'],
    [lat, 'adverbial participle', 'seeing'],
    [lat, 'noun-from-verb', 'seeing'],
    [lat, 'future participle', 'to be seen'],
    [lat, 'participle potential present', 'that can be seen'],
    [lat, 'participle potential privative', 'that cannot be seen'],
    [nez, 'definite first-person indicative present singular', 'I look at it'],
    [nez, 'first-person indefinite indicative present singular', 'I look at something'],
    [keres, 'definite first-person indicative past singular', 'I looked for it'],
    [van, 'first-person indefinite indicative present singular', 'I am'],
    [van, 'indefinite indicative past plural third-person', 'they were'],
    [van, 'first-person future indefinite indicative singular', 'I will be'],
    [kell, 'conditional indefinite present singular third-person', 'he/she would be needed'],
    [megy, 'indefinite indicative past singular third-person', 'he/she went'],
    [megy, 'future participle', null],
    [fekszik, 'indefinite indicative present singular third-person', 'he/she lies'],
    [fekszik, 'indefinite indicative past singular third-person', null],
    [lat, '', null],
    [lat, 'intransitive passive', null],
  ] as const)('%#: %s', (l, tags, expected) => {
    expect(renderEnglish(l, t(tags), l.w)).toBe(expected);
  });
});

describe('nouns', () => {
  it.each([
    [haz, 'accusative singular', 'ház', 'the house (object)'],
    [haz, 'inessive singular', 'ház', 'in the house'],
    [haz, 'inessive plural', 'ház', 'in the houses'],
    [haz, 'instrumental singular', 'ház', 'with the house'],
    [haz, 'singular translative', 'ház', 'becoming a house'],
    [haz, 'first-person possessed-single possessive singular', 'házam', 'my house'],
    [haz, 'first-person possessed-many possessive singular', 'házaim', 'my houses'],
    [haz, 'first-person plural possessed-single possessive', 'házunk', 'our house'],
    [haz, 'nominative plural', 'házak', 'houses'],
    [haz, 'plural', 'házak', 'houses'],
    [haz, 'plural', 'házaké', null],
    [haz, 'singular', 'házé', null],
    [haz, 'nominative singular', 'ház', null],
    [haz, 'essive-modal singular', 'házul', null],
    [ember, 'nominative plural', 'emberek', 'people'],
    [gyerek, 'nominative plural', 'gyerekek', 'children'],
    [viz, 'inessive singular', 'víz', 'in the water'],
  ] as const)('%#: %s %s', (l, tags, form, expected) => {
    expect(renderEnglish(l, t(tags), form)).toBe(expected);
  });

  it('adds a case ending found by the suffix stripper', () => {
    expect(renderEnglish(haz, t('first-person possessed-single possessive singular'), 'házam', [caseStep('ban', 'inessive')])).toBe('in my house');
    expect(renderEnglish(haz, [], 'ház', [caseStep('ban', 'inessive')])).toBe('in the house');
  });

  it('gives up on prefixes, derivations, two cases and verbs with steps', () => {
    const prefix: Step = { piece: 'meg', part: { label: 'meg-' }, prefix: true };
    const derivation: Step = { piece: 'ság', part: { label: '-ság/-ség' } };
    expect(renderEnglish(lat, t('definite first-person indicative past singular'), 'láttam', [prefix])).toBeNull();
    expect(renderEnglish(haz, [], 'ház', [derivation])).toBeNull();
    expect(renderEnglish(haz, t('inessive singular'), 'házban', [caseStep('ra', 'sublative')])).toBeNull();
    expect(renderEnglish(haz, [], 'ház', [caseStep('ban', 'inessive'), caseStep('ra', 'sublative')])).toBeNull();
  });
});

describe('adjectives', () => {
  it.each([
    [nagy, 'comparative', 'bigger'],
    [nagy, 'superlative', 'the biggest'],
    [jo, 'comparative', 'better'],
    [jo, 'superlative', 'the best'],
    [szep, 'comparative', 'more beautiful'],
    [szep, 'archaic superlative', 'the most beautiful'],
    [nagy, 'singular superessive', null],
    [nagy, 'plural', null],
  ] as const)('%#: %s', (l, tags, expected) => {
    expect(renderEnglish(l, t(tags), l.w)).toBe(expected);
  });
});
