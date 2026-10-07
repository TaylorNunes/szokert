import { describe, expect, it } from 'vitest';
import { article, comparative, ing, past, pastParticiple, plural, superlative, syllables, thirdPerson } from './inflect';

describe('verbs', () => {
  it.each([
    // base, he/she, past, past participle, -ing
    ['see', 'sees', 'saw', 'seen', 'seeing'],
    ['stop', 'stops', 'stopped', 'stopped', 'stopping'],
    ['die', 'dies', 'died', 'died', 'dying'],
    ['make', 'makes', 'made', 'made', 'making'],
    ['try', 'tries', 'tried', 'tried', 'trying'],
    ['play', 'plays', 'played', 'played', 'playing'],
    ['go', 'goes', 'went', 'gone', 'going'],
    ['have', 'has', 'had', 'had', 'having'],
    ['watch', 'watches', 'watched', 'watched', 'watching'],
    ['visit', 'visits', 'visited', 'visited', 'visiting'],
    ['prefer', 'prefers', 'preferred', 'preferred', 'preferring'],
    ['fix', 'fixes', 'fixed', 'fixed', 'fixing'],
    ['agree', 'agrees', 'agreed', 'agreed', 'agreeing'],
    ['rain', 'rains', 'rained', 'rained', 'raining'],
  ])('%s', (verb, s, ed, en, ingForm) => {
    expect([thirdPerson(verb), past(verb), pastParticiple(verb), ing(verb)]).toEqual([s, ed, en, ingForm]);
  });

  it('leaves the past of "lie" unrendered (lay or lied)', () => {
    expect(past('lie')).toBeNull();
    expect(pastParticiple('lie')).toBeNull();
    expect(ing('lie')).toBe('lying');
  });
});

describe('plural', () => {
  it.each([
    ['house', 'houses'], ['box', 'boxes'], ['city', 'cities'], ['day', 'days'], ['knife', 'knives'],
    ['child', 'children'], ['person', 'people'], ['fireman', 'firemen'], ['human', 'humans'],
    ['post office', 'post offices'],
  ])('%s → %s', (noun, expected) => {
    expect(plural(noun)).toBe(expected);
  });
});

describe('comparison', () => {
  it.each([
    ['big', 'bigger', 'biggest'], ['nice', 'nicer', 'nicest'], ['tall', 'taller', 'tallest'],
    ['happy', 'happier', 'happiest'], ['beautiful', 'more beautiful', 'most beautiful'],
    ['good', 'better', 'best'], ['little', 'smaller', 'smallest'], ['new', 'newer', 'newest'],
  ])('%s', (adjective, er, est) => {
    expect([comparative(adjective), superlative(adjective)]).toEqual([er, est]);
  });
});

describe('helpers', () => {
  it.each([['big', 1], ['nice', 1], ['happy', 2], ['visit', 2], ['beautiful', 3]])('syllables(%s) = %i', (w, n) => {
    expect(syllables(w as string)).toBe(n);
  });
  it.each([['house', 'a'], ['apple', 'an'], ['hour', 'an'], ['university', 'a'], ['umbrella', 'an']])('%s takes %s', (w, a) => {
    expect(article(w)).toBe(a);
  });
});
