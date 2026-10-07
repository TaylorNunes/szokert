/**
 * A short English rendering of an inflected form, built from its tags and the lemma's first
 * suitable gloss: láttalak → "I saw you", házamban → "in my house", nagyobb → "bigger".
 * Returns null whenever the result would be a guess. Render.kt in android/core is a line-for-line port.
 */
import { article, comparative, ing, past, pastParticiple, plural, superlative, thirdPerson } from './inflect';
import type { Step } from './stemmer';
import { CASES, has, personIndex } from './tags';
import type { Lemma, Sense } from './types';

type Kind = 'verb' | 'noun' | 'adj';

/** Forms these tags appear on are too unusual to render (passives, -é possessor forms, suffix entries…). */
const BLOCKED = new Set([
  'passive', 'impersonal', 'predicative', 'diminutive', 'demonstrative', 'morpheme', 'in-compounds',
  'clitic', 'misspelling', 'formal', 'informal', 'second-person-semantically', 'not-comparable',
]);
/** Senses with these labels are skipped when choosing the gloss. */
const SKIPPED_SENSES = new Set(['obsolete', 'archaic', 'rare', 'dialectal', 'proscribed', 'nonstandard', 'slang']);

const SUBJECTS = ['I', 'you', 'he/she', 'we', 'you all', 'they'];
const OBJECTS = ['me', 'you', 'him/her', 'us', 'you all', 'them'];
const POSSESSORS = ['my', 'your', 'his/her', 'our', 'your', 'their'];
const BE_PRESENT = ['am', 'are', 'is', 'are', 'are', 'are'];
const BE_PAST = ['was', 'were', 'was', 'were', 'were', 'were'];
const IMPERATIVE = ['let me #', '#!', 'let him/her #', "let's #", '#! (you all)', 'let them #'];

/** A head ending in one of these takes "something" when the form has no definite object. */
const PREPOSITIONS = new Set(['at', 'for', 'to', 'on', 'about', 'with', 'after', 'into', 'of', 'from', 'in']);
/** Phrasal-verb particles: the object goes before them (give it up). */
const PARTICLES = new Set(['up', 'down', 'out', 'off', 'away', 'back']);
const OBJECT_WORDS = [' someone or something', ' something or someone', ' someone', ' somebody', ' something'];
/** "(at something …", "(for)": a preposition that belongs to the verb. */
const PREPOSITION_NOTE = /^\((at|for|to|on|about|with|after|into|of|from)( something| someone| somebody|\))/;
const VALID_HEAD = /^[a-z]+(?:[ -][a-z]+)*$/;
const MAX_WORDS: Record<Kind, number> = { verb: 4, noun: 3, adj: 1 };
const DELIMITERS = [',', ';', '(', ':', ' or '];

/** {definite} is "the house" / "my houses"; {indefinite} is "a house" / "houses". */
const CASE_PHRASES: Record<string, string> = {
  accusative: '{definite} (object)',
  dative: 'to/for {definite}',
  instrumental: 'with {definite}',
  'causal-final': 'for {definite}',
  translative: 'becoming {indefinite}',
  terminative: 'as far as {definite}',
  'essive-formal': 'as {indefinite}',
  inessive: 'in {definite}',
  superessive: 'on {definite}',
  adessive: 'at {definite}',
  illative: 'into {definite}',
  sublative: 'onto {definite}',
  allative: 'to {definite}',
  elative: 'out of {definite}',
  delative: 'about {definite}',
  ablative: 'from {definite}',
};
const CASE_TAGS = new Set(CASES.map(([tag]) => tag).filter((t) => t !== 'nominative'));

/** The gloss behind "alternative form of gyermek (“(ones') child”)", or the gloss itself. */
function resolveFormOf(gloss: string): string | null {
  if (!gloss.includes('form of')) return gloss;
  const quoted = gloss.match(/“([^”]+)”/);
  return quoted ? quoted[1].replace(/^\([^)]*\) */, '') : null;
}

/** The word or phrase a gloss is rendered from: "to look (at something…)" → "look at", "house, building" → "house". */
export function glossHead(gloss: string, kind: Kind): string | null {
  const g = resolveFormOf(gloss);
  if (g === null || g.startsWith('to ') !== (kind === 'verb')) return null;
  let end = g.length;
  for (const d of DELIMITERS) {
    const i = g.indexOf(d);
    if (i >= 0 && i < end) end = i;
  }
  let head = g.slice(0, end).trim();
  if (kind === 'verb') {
    head = head.slice(3);
    for (let changed = true; changed; ) {
      changed = false;
      for (const w of OBJECT_WORDS) {
        if (head.endsWith(w)) {
          head = head.slice(0, -w.length);
          changed = true;
        }
      }
    }
    const note = g.slice(end).match(PREPOSITION_NOTE);
    if (note && !head.includes(' ')) head += ' ' + note[1];
  } else if (/^(a|an|the) /.test(head)) {
    // "an important person": a description rather than a noun, usually an adjective used as one (nagy).
    return null;
  }
  return VALID_HEAD.test(head) && head.split(' ').length <= MAX_WORDS[kind] ? head : null;
}

/** The first sense of the right kind (verbs: "to …"), and its head; null if that head isn't usable. */
function headOf(lemma: Lemma, kind: Kind): { head: string; sense: Sense } | null {
  for (const sense of lemma.s) {
    if (sense.t?.some((t) => SKIPPED_SENSES.has(t))) continue;
    const g = resolveFormOf(sense.g);
    if (g === null || g.startsWith('to ') !== (kind === 'verb')) continue;
    const head = glossHead(sense.g, kind);
    return head ? { head, sense } : null;
  }
  return null;
}

/** Applies an inflection to the first word of a verb phrase: "look at" → "looked at". */
function inflectFirst(head: string, inflect: (verb: string) => string | null): string | null {
  const i = head.indexOf(' ');
  const first = i < 0 ? head : head.slice(0, i);
  const done = inflect(first);
  return done === null ? null : done + head.slice(first.length);
}

function withObject(phrase: string | null, object: string): string | null {
  if (phrase === null || !object) return phrase;
  const words = phrase.split(' ');
  if (words.length > 1 && PARTICLES.has(words[words.length - 1])) {
    return [...words.slice(0, -1), object, words[words.length - 1]].join(' ');
  }
  return phrase + ' ' + object;
}

function isBe(head: string): boolean {
  return head === 'be' || head.startsWith('be ');
}

function transitive(sense: Sense): boolean {
  const t = sense.t ?? [];
  return !t.includes('intransitive') || t.includes('transitive') || t.includes('ambitransitive');
}

function renderVerb(head: string, sense: Sense, tags: string[]): string | null {
  const person = personIndex(tags);
  const potential = has(tags, 'potential');
  const be = isBe(head);
  const mood = ['indicative', 'conditional', 'subjunctive'].find((m) => tags.includes(m));
  const tense = ['present', 'past', 'future'].find((t) => tags.includes(t));

  if (mood && tense) {
    if (person < 0) return null;
    let object = '';
    if (!be) {
      if (has(tags, 'object-second-person')) object = 'you';
      else if (has(tags, 'definite')) object = 'it';
      else if (PREPOSITIONS.has(head.slice(head.lastIndexOf(' ') + 1))) object = 'something';
    }
    const base = withObject(head, object);
    const subject = SUBJECTS[person] + ' ';
    const pp = withObject(inflectFirst(head, pastParticiple), object);
    const key = `${mood} ${tense}`;
    if (potential) {
      if (key === 'indicative present') return subject + 'can ' + base;
      if (key === 'indicative past' || key === 'conditional present') return subject + 'could ' + base;
      if (key === 'conditional past') return pp && subject + 'could have ' + pp;
      return null;
    }
    switch (key) {
      case 'indicative present': {
        const verb = be ? BE_PRESENT[person] + head.slice(2) : withObject(person === 2 ? inflectFirst(head, thirdPerson) : head, object);
        return verb && subject + verb;
      }
      case 'indicative past': {
        const verb = be ? BE_PAST[person] + head.slice(2) : withObject(inflectFirst(head, past), object);
        return verb && subject + verb;
      }
      case 'indicative future':
        return subject + 'will ' + base;
      case 'conditional present':
        return subject + 'would ' + base;
      case 'conditional past':
        return pp && subject + 'would have ' + pp;
      case 'subjunctive present':
        return base && IMPERATIVE[person].replace('#', base);
      default:
        return null;
    }
  }

  if (has(tags, 'infinitive')) {
    const verb = potential ? 'be able to ' + head : head;
    return person >= 0 ? `for ${OBJECTS[person]} to ${verb}` : `to ${verb}`;
  }

  const pp = inflectFirst(head, pastParticiple);
  const passive = (phrase: string) => (pp && !be && transitive(sense) ? phrase + pp : null);
  if (has(tags, 'noun-from-verb')) return inflectFirst(head, ing);
  if (has(tags, 'causative')) return be ? null : 'make someone ' + head;
  if (has(tags, 'adverbial', 'participle')) return potential ? null : inflectFirst(head, ing);
  if (has(tags, 'privative')) return passive('that cannot be ');
  if (has(tags, 'participle')) {
    if (has(tags, 'present')) return potential ? passive('that can be ') : inflectFirst(head, ing);
    if (has(tags, 'past')) return potential ? null : pp;
    if (has(tags, 'future')) return passive('to be ');
  }
  return null;
}

function renderNoun(head: string, sense: Sense, tags: string[], form: string, stepCase?: string): string | null {
  const possessive = has(tags, 'possessive');
  const person = personIndex(tags);
  if (possessive && person < 0) return null;
  const many = possessive ? has(tags, 'possessed-many') : has(tags, 'plural');
  const cases = tags.filter((t) => CASE_TAGS.has(t));
  if (stepCase) cases.push(stepCase);
  if (cases.length > 1) return null;
  const t = sense.t ?? [];
  const uncountable = t.includes('uncountable') && !t.includes('countable');
  if (many && uncountable) return null;
  const word = many ? plural(head) : head;

  if (!cases.length) {
    if (possessive) return `${POSSESSORS[person]} ${word}`;
    // The nominative singular is the dictionary form; bare "singular" and házaké are -é possessor forms.
    if (!many || form.endsWith('é') || form.endsWith('éi')) return null;
    return word;
  }
  const phrase = CASE_PHRASES[cases[0]];
  if (!phrase) return null;
  const definite = `${possessive ? POSSESSORS[person] : 'the'} ${word}`;
  const indefinite = possessive ? definite : many || uncountable ? word : `${article(word)} ${word}`;
  return phrase.replace('{definite}', definite).replace('{indefinite}', indefinite);
}

function renderAdjective(head: string, tags: string[]): string | null {
  const grammar = tags.filter((t) => !SKIPPED_SENSES.has(t));
  if (grammar.length !== 1) return null;
  if (grammar[0] === 'comparative') return comparative(head);
  if (grammar[0] === 'superlative') return 'the ' + superlative(head);
  return null;
}

/**
 * English for one analysis of a search hit. `steps` are the suffix-stripper's steps; only a single
 * case ending on a noun is supported (házam + -ban → "in my house").
 */
export function renderEnglish(lemma: Lemma, tags: string[], form: string, steps: Step[] = []): string | null {
  if (steps.length > 1 || steps.some((s) => !s.tag)) return null;
  if (tags.some((t) => BLOCKED.has(t))) return null;
  const kind = lemma.pos === 'verb' || lemma.pos === 'noun' || lemma.pos === 'adj' ? lemma.pos : null;
  if (!kind || (steps.length && kind !== 'noun')) return null;
  const h = headOf(lemma, kind);
  if (!h) return null;
  if (kind === 'verb') return renderVerb(h.head, h.sense, tags);
  if (kind === 'noun') return renderNoun(h.head, h.sense, tags, form, steps[0]?.tag);
  return renderAdjective(h.head, tags);
}
