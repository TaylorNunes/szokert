/**
 * scripts/fixtures/core_cases.json: inputs and expected outputs of the pure functions, checked here
 * and by the Android port (android/core: CoreCasesTest), so the two stay in step.
 * After changing one of these functions: UPDATE_FIXTURES=1 npx vitest run scripts/core_cases.test.ts
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { deinflect, normalizeEnglish } from '../src/lib/english';
import { commonness, frequencyBonus } from '../src/lib/frequency';
import { emphasisRuns, labelName } from '../src/lib/glossary';
import { ankiTsv, type SavedWord } from '../src/lib/saved.svelte';
import { cleanQuery, partialKey, rankPartial } from '../src/lib/search';
import { article, comparative, ing, IRREGULAR_VERBS, past, pastParticiple, plural, superlative, thirdPerson } from '../src/lib/inflect';
import { glossHead, renderEnglish } from '../src/lib/render';
import { candidates, type Step } from '../src/lib/stemmer';
import { describe, isBaseForm } from '../src/lib/tags';
import type { HeadRow, Lemma } from '../src/lib/types';

const ROOT = join(import.meta.dirname, '..');
const FILE = join(ROOT, 'scripts/fixtures/core_cases.json');

const STEMMER = ['könyveimben', 'házzal', 'busszal', 'házzá', 'almát', 'kefében', 'megláttam', 'tudod-e', 'barátaimmal',
  'szépségét', 'otthontalan', 'városbeli', 'kanálnyi', 'Kovácsék', 'Péteré', 'budapesti', 'szemüveges', 'elmentünk',
  'visszajöttek', 'meggyszörp', 'asszonnyal', 'hosszabbá', 'ab', 'a', 'ő'];
const ENGLISH = ['went', 'children', 'running', 'stopped', 'cities', 'knives', 'wives', 'bigger', 'happiest', 'quickly',
  "dog's", 'running shoes', 'houses', 'boxes', 'tried', 'baked', 'making', 'larger', 'ox', 'glass', 'hopping', 'is'];
const NORMALIZE = ['To See', '  the   House ', 'a book', 'an apple', '"hello!"', '...', 'TO', 'to', 'theatre', 'Café'];
const CLEAN = ['  ház  ', '?ház!', '„alma"', 'Látom   a\tházat', ' ház ', '﻿ház', '-ság', '', '...',
  'x — y', 'ház.\n', 'é-é'];
const PARTIAL_KEYS = ['h', 'ha', 'ház', ' -h ', 'é', 'éé', '12', 'a1', 'Ő'];
const RANKS = [0, 1, 2, 10, 999, 1000, 1001, 4999, 5000, 5001, 12345, 1234567];
const EMPHASIS = ['Plain text.', 'The verb *lát* "to see".', '*a* and *b*', '**', 'x *y'];
const LABELS = ['not-comparable', 'transitive', 'object-second-person'];

const VERBS = [...IRREGULAR_VERBS.map(([v]) => v), 'see', 'stop', 'die', 'lie', 'make', 'try', 'play', 'watch', 'visit',
  'prefer', 'fix', 'agree', 'rain', 'kiss', 'buzz', 'echo', 'dye', 'tie', 'open', 'travel', 'occur', 'snow', 'be'];
const NOUNS = ['house', 'box', 'city', 'day', 'knife', 'child', 'person', 'fireman', 'human', 'post office', 'church',
  'bus', 'potato', 'roof', 'sheep', 'woman', 'policewoman'];
const ADJECTIVES = ['big', 'nice', 'tall', 'happy', 'beautiful', 'good', 'little', 'new', 'free', 'easy', 'hot',
  'simple', 'clever', 'bad', 'far', 'many'];
const ARTICLES = ['house', 'apple', 'hour', 'honest', 'university', 'use', 'umbrella', 'one', 'egg', 'european'];
const GLOSSES: [string, 'verb' | 'noun' | 'adj'][] = [
  ['to see (to perceive with the eyes)', 'verb'], ['to look (at something -t/-ot/-at/-et/-öt or -ra/-re)', 'verb'],
  ['to ask (for), to make a request', 'verb'], ['to wait for someone or something (with -ra/-re)', 'verb'],
  ['to think something, to have some opinion', 'verb'], ['to give or shift (something) to or near someone', 'verb'],
  ['to be one’s turn', 'verb'], ['to look for; to seek; to search for', 'verb'], ['to say, tell (someone: -nak/-nek)', 'verb'],
  ['to give up (something)', 'verb'], ['to (be) x', 'verb'], ['to  see ', 'verb'], ['to re-enter', 'verb'],
  ['must, need to, have to', 'verb'], ['house, building (closed structure)', 'noun'], ['an important person', 'noun'],
  ["alternative form of gyermek (“(ones') child”)", 'noun'], ['obsolete form of könny', 'noun'],
  ['Kér (one of the seven tribes)', 'noun'], ['big, great', 'adj'], ['to see', 'noun'], ['good thing or person', 'noun'],
  ['B (an academic grade)', 'noun'], ['water (liquid H₂O)', 'noun'], ['the bulk, majority', 'noun'], ['big, great', 'verb'],
  ['little, small', 'adj'], ['far-reaching', 'adj'], ['ice cream', 'adj'], ['crème brûlée', 'noun'],
];

const lemma = (w: string, pos: string, ...senses: [string, string[]?][]): Lemma => ({
  w,
  pos,
  s: senses.map(([g, t]) => (t ? { g, t } : { g })),
});
/** Rendered against every tag set. */
const RENDER_LEMMAS: Lemma[] = [
  lemma('lát', 'verb', ['to see (to perceive with the eyes)', ['transitive']], ['seeing']),
  lemma('néz', 'verb', ['to look (at something -t/-ot/-at/-et/-öt or -ra/-re)', ['ambitransitive']]),
  lemma('keres', 'verb', ['to look for; to seek; to search for', ['transitive']]),
  lemma('van', 'verb', ['to be', ['copulative']], ['there to be, to exist']),
  lemma('kell', 'verb', ['must, need to, have to', ['auxiliary']], ['to be needed']),
  lemma('megy', 'verb', ['to go, travel (whether on foot or by any vehicle)', ['intransitive']]),
  lemma('fekszik', 'verb', ['to lie (to be in a horizontal position)', ['intransitive']]),
  lemma('felad', 'verb', ['to give up (something)', ['transitive']]),
  lemma('ír', 'verb', ['to write', ['obsolete']], ['to write (letters)']),
  lemma('ház', 'noun', ['house, building (closed structure with walls and a roof)']),
  lemma('ember', 'noun', ['person'], ['human (a human being, whether man, woman or child)']),
  lemma('gyerek', 'noun', ["alternative form of gyermek (“(ones') child”)", ['alternative']]),
  lemma('víz', 'noun', ['water (liquid H₂O)', ['countable', 'uncountable']]),
  lemma('zene', 'noun', ['music', ['uncountable']]),
  lemma('nagy', 'adj', ['big, great']),
  lemma('jó', 'adj', ['good (good for something (can be used for) -ra/-re)']),
  lemma('szép', 'adj', ['beautiful']),
  lemma('kicsi', 'adj', ['little, small']),
];
const caseStep = (piece: string, tag: string): Step => ({ piece, part: { label: tag, hint: '' }, tag });
const RENDER_STEPS: { lemma: number; tags: string; form: string; steps: Step[] }[] = [
  { lemma: 9, tags: 'first-person possessed-single possessive singular', form: 'házam', steps: [caseStep('ban', 'inessive')] },
  { lemma: 9, tags: 'first-person possessed-many possessive singular', form: 'házaim', steps: [caseStep('ra', 'sublative')] },
  { lemma: 9, tags: '', form: 'ház', steps: [caseStep('ért', 'causal-final')] },
  { lemma: 13, tags: '', form: 'zene', steps: [caseStep('vé', 'translative')] },
  { lemma: 9, tags: 'inessive singular', form: 'házban', steps: [caseStep('ra', 'sublative')] },
  { lemma: 9, tags: '', form: 'ház', steps: [{ piece: 'ság', part: { label: '-ság/-ség' } }] },
  { lemma: 0, tags: 'definite first-person indicative past singular', form: 'láttam', steps: [{ piece: 'meg', part: { label: 'meg-' }, prefix: true }] },
  { lemma: 14, tags: '', form: 'nagy', steps: [caseStep('on', 'superessive')] },
];

const head = (w: string, id: number, rank = 0): HeadRow => [w, id, 'noun', rank, ''];
const PARTIAL = [
  { query: 'ház', starts: [head('háztartás', 2, 3000), head('házas', 1, 900), head('házikó', 6), head('ház', 9, 245)],
    ends: [head('bérház', 3, 2000), head('tűzoltóház', 4), head('családi ház', 5, 400)], exclude: [] },
  { query: 'kar', starts: [head('karó', 1), head('kárpit', 2), head('Karcag', 3), head('karácsony', 4, 2000)],
    ends: [head('akar', 5, 50), head('kár', 6, 3000)], exclude: [5] },
  { query: 'kár', starts: [head('karó', 1), head('kárpit', 2)], ends: [head('akar', 3), head('lekár', 4)], exclude: [] },
  { query: 'ha', starts: [head('haha', 1), head('hab', 2), head('hä', 3), head('Hab', 4)], ends: [head('haha', 1)], exclude: [] },
  { query: 'os', starts: [head('ós', 1), head('oszt', 2), head('ősz', 3), head('öszvér', 4), head('osztály', 5)], ends: [], exclude: [] },
];

const SAVED: SavedWord[] = [
  { lemmaId: 1, word: 'ház', pos: 'noun', meaning: 'house; home', example: ['Látom a házat.', 'I see the house.'], fr: 245, added: 1 },
  { lemmaId: 2, word: 'kar\tóra', pos: 'noun', meaning: 'arm\nclock', lookedUp: 'karórát', fr: 4999, added: 2 },
  { lemmaId: 3, word: 'ritka', pos: 'adj', meaning: 'rare', added: 3 },
];

const parts = (ps: { label: string; hint?: string }[]) => ps.map((p) => [p.label, p.hint ?? null]);

function compute(describeInputs: string[]) {
  return {
    stemmer: STEMMER.map((input) => ({
      input,
      candidates: candidates(input).slice(0, 80).map((c) => ({
        stem: c.stem,
        steps: c.steps.map((s) => [s.piece, s.part.label, s.part.hint ?? null, !!s.prefix, s.tag ?? null]),
      })),
    })),
    deinflect: ENGLISH.map((input) => ({ input, output: deinflect(input) })),
    normalizeEnglish: NORMALIZE.map((input) => ({ input, output: normalizeEnglish(input) })),
    cleanQuery: CLEAN.map((input) => ({ input, output: cleanQuery(input) })),
    partialKey: PARTIAL_KEYS.map((input) => ({ input, output: partialKey(input) })),
    frequency: RANKS.map((rank) => ({ rank, bonus: frequencyBonus(rank), commonness: commonness(rank) })),
    describe: describeInputs.map((tags) => {
      const list = tags ? tags.split(' ') : [];
      return { tags, parts: parts(describe(list)), base: isBaseForm(list) };
    }),
    emphasisRuns: EMPHASIS.map((input) => ({ input, output: emphasisRuns(input) })),
    labelName: LABELS.map((input) => ({ input, output: labelName(input) })),
    rankPartial: PARTIAL.map((c) => ({
      ...c,
      output: rankPartial(c.query, c.starts, c.ends, new Set(c.exclude)).map((m) => [m.lemmaId, m.start, m.end]),
    })),
    ankiTsv: { saved: SAVED, output: ankiTsv(SAVED) },
    inflectVerbs: VERBS.map((input) => ({ input, output: [thirdPerson(input), past(input), pastParticiple(input), ing(input)] })),
    plural: NOUNS.map((input) => ({ input, output: plural(input) })),
    compare: ADJECTIVES.map((input) => ({ input, output: [comparative(input), superlative(input)] })),
    article: ARTICLES.map((input) => ({ input, output: article(input) })),
    glossHead: GLOSSES.map(([gloss, kind]) => ({ gloss, kind, output: glossHead(gloss, kind) })),
    // Aligned with `describe`: outputs[i] renders describe[i].tags.
    render: RENDER_LEMMAS.map((l) => ({
      lemma: l,
      outputs: describeInputs.map((tags) => renderEnglish(l, tags ? tags.split(' ') : [], l.w)),
    })),
    renderSteps: RENDER_STEPS.map((c) => ({
      ...c,
      output: renderEnglish(RENDER_LEMMAS[c.lemma], c.tags ? c.tags.split(' ') : [], c.form, c.steps),
    })),
  };
}

it('core_cases.json matches the TypeScript functions', () => {
  if (process.env.UPDATE_FIXTURES) {
    // Tag sets come from the built data when present, so every real combination is covered.
    const tagsFile = (() => {
      const m = join(ROOT, 'public/data/manifest.json');
      if (!existsSync(m)) return null;
      return join(ROOT, 'public/data', JSON.parse(readFileSync(m, 'utf8')).version, 'tags.json');
    })();
    const inputs: string[] = tagsFile ? JSON.parse(readFileSync(tagsFile, 'utf8')) : ['accusative singular'];
    writeFileSync(FILE, JSON.stringify(compute(inputs), null, 1) + '\n');
  }
  const committed = JSON.parse(readFileSync(FILE, 'utf8'));
  expect(compute(committed.describe.map((d: { tags: string }) => d.tags))).toEqual(committed);
});
