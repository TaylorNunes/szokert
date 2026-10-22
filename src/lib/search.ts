import { getLemma, getTags, lookupEnglish, lookupFolded, lookupPrefix, lookupWords } from './data';
import { deinflect, normalizeEnglish, textWordKeys } from './english';
import { fold, hasAccents } from './fold';
import { frequencyBonus } from './frequency';
import { renderEnglish } from './render';
import { candidates, type Step } from './stemmer';
import { describe, isBaseForm, type Part } from './tags';
import type { FormRow, HeadRow, Lemma, WordRow } from './types';

export interface Analysis {
  /** The form as found in the dictionary. */
  form: string;
  parts: Part[];
  /** What the form means in English, e.g. "I saw you"; absent when it can't be worked out. */
  english?: string;
}

export interface Result {
  lemmaId: number;
  lemma: Lemma;
  analyses: Analysis[];
  /** Matched with the accents exactly as typed. */
  exact: boolean;
  /** Found through the suffix stripper (or English de-inflection) rather than directly. */
  guessed: boolean;
  /** For English lookups: index of the sense whose gloss matched. */
  sense?: number;
}

export interface SearchResponse {
  query: string;
  results: Result[];
  /** Words of a multi-word query, so each can be looked up. */
  tokens: string[];
}

const MAX_RESULTS = 12;
const MAX_STEM_CANDIDATES = 80;
const TOKEN_RE = /[\p{L}]+(?:-[\p{L}]+)*/gu;

interface Hit {
  row: FormRow;
  steps: Step[];
}

export function cleanQuery(q: string): string {
  return q.normalize('NFC').trim().replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '').replace(/\s+/g, ' ');
}

async function hitsFor(word: string, accentsTyped: boolean, steps: Step[] = []): Promise<Hit[]> {
  const lower = word.toLowerCase();
  const rows = await lookupFolded(fold(word));
  const exact = rows.filter((r) => r[0].toLowerCase() === lower);
  const chosen = accentsTyped && exact.length ? exact : rows;
  return chosen.map((row) => ({ row, steps }));
}

async function stemmedHits(word: string, accentsTyped: boolean): Promise<Hit[]> {
  let bestLevel = Infinity;
  const hits: Hit[] = [];
  for (const c of candidates(word).slice(0, MAX_STEM_CANDIDATES)) {
    if (c.steps.length > bestLevel) break;
    const found = await hitsFor(c.stem, accentsTyped, c.steps);
    if (found.length) {
      hits.push(...found);
      bestLevel = c.steps.length;
    }
  }
  return hits;
}

export async function search(raw: string): Promise<SearchResponse> {
  const query = cleanQuery(raw);
  const tokens = query.includes(' ') ? [...new Set(query.match(TOKEN_RE) ?? [])] : [];
  if (!query) return { query, results: [], tokens };

  const accentsTyped = hasAccents(query);
  let hits = await hitsFor(query, accentsTyped);
  let guessed = false;
  if (!hits.length && !tokens.length) {
    hits = await stemmedHits(query, accentsTyped);
    guessed = hits.length > 0;
  }

  const tagSets = await getTags();
  const lower = query.toLowerCase();

  // Group rows by lemma; rank before fetching lemma records.
  const byLemma = new Map<number, { hits: Hit[]; exact: boolean; head: boolean; steps: number }>();
  for (const h of hits) {
    const [form, lemmaId, tagIdx] = h.row;
    const g = byLemma.get(lemmaId) ?? { hits: [], exact: false, head: false, steps: h.steps.length };
    g.hits.push(h);
    if (form.toLowerCase() === lower) g.exact = true;
    if (tagIdx === 0) g.head = true;
    g.steps = Math.min(g.steps, h.steps.length);
    byLemma.set(lemmaId, g);
  }
  const preRanked = [...byLemma.entries()]
    .sort(([, a], [, b]) => a.steps - b.steps || Number(b.exact) - Number(a.exact) || Number(b.head) - Number(a.head))
    .slice(0, MAX_RESULTS * 2);

  const results: (Result & { score: number })[] = [];
  await Promise.all(
    preRanked.map(async ([lemmaId, g]) => {
      const lemma = await getLemma(lemmaId);
      if (!lemma) return;
      const analyses: Analysis[] = [];
      const seen = new Set<string>();
      for (const { row, steps } of g.hits) {
        const [form, , tagIdx] = row;
        const tags = tagSets[tagIdx] ?? [];
        const prefix = steps.filter((s) => s.prefix).map((s) => s.part);
        const suffix = steps.filter((s) => !s.prefix).map((s) => s.part);
        // For the dictionary form itself keep only usage labels (rare, dialectal…), which have no hint.
        const own = isBaseForm(tags) ? describe(tags).filter((p) => !p.hint) : describe(tags);
        const parts = [...prefix, ...own, ...suffix];
        if (!parts.length && form === lemma.w) continue;
        const key = form + '|' + parts.map((p) => p.label).join('+');
        if (seen.has(key)) continue;
        seen.add(key);
        const english = renderEnglish(lemma, tags, form, steps);
        analyses.push(english ? { form, parts, english } : { form, parts });
      }
      let score = 0;
      if (g.exact) score += 100;
      if (g.head) score += 10;
      score -= g.steps * 30;
      score += Math.min(lemma.s.length, 6) + (lemma.t ? 3 : 0) + (lemma.ex ? 2 : 0) + frequencyBonus(lemma.fr);
      if (lemma.pos === 'name') score -= 6;
      if (lemma.pos === 'character') score -= 15;
      if (['suffix', 'prefix', 'infix'].includes(lemma.pos) && !query.startsWith('-')) score -= 8;
      if (lemma.s.every((s) => /\b(form|spelling|misspelling) of\b/.test(s.g))) score -= 4;
      results.push({ lemmaId, lemma, analyses, exact: g.exact, guessed, score });
    }),
  );
  results.sort((a, b) => b.score - a.score || a.lemmaId - b.lemmaId);

  return { query, results: results.slice(0, MAX_RESULTS), tokens };
}

// ----------------------------------------------------------------------------- English → Hungarian

export interface EnglishResponse {
  /** The English term that matched (after de-inflection), or the normalised query. */
  term: string;
  results: Result[];
  /** The query itself was in the index (not reached by de-inflection). */
  exact: boolean;
  /** The best match has the term leading its gloss ("house" in "house, building"). */
  strong: boolean;
}

export async function searchEnglish(raw: string): Promise<EnglishResponse> {
  const query = normalizeEnglish(cleanQuery(raw));
  const empty = { term: query, results: [], exact: false, strong: false };
  if (!query) return empty;

  let term = query;
  let rows = await lookupEnglish(fold(term));
  if (!rows.length) {
    for (const base of deinflect(query)) {
      rows = await lookupEnglish(fold(base));
      if (rows.length) {
        term = base;
        break;
      }
    }
  }
  if (!rows.length) return empty;

  const exact = term === query;
  const top = rows.slice(0, MAX_RESULTS);
  const lemmas = await Promise.all(top.map(([id]) => getLemma(id)));
  const results: Result[] = [];
  top.forEach(([lemmaId, sense], i) => {
    const lemma = lemmas[i];
    if (lemma) results.push({ lemmaId, lemma, analyses: [], exact, guessed: !exact, sense });
  });
  return { term, results, exact, strong: exact && rows[0][2] === 0 };
}

// ----------------------------------------------------------------------------- words in definitions

/** An entry with a sense whose gloss contains every word of the query; loaded later with loadDefinitions. */
export interface DefinitionMatch {
  lemmaId: number;
  sense: number;
}

const MAX_DEFINITIONS = 200;

/**
 * Senses found in every list, one per lemma (its first, which is its best: rows are ordered by
 * frequency rank, then sense, then lemma id in every list). Pure, so it is unit-tested.
 */
export function intersectWordRows(lists: WordRow[][]): DefinitionMatch[] {
  if (!lists.length || lists.some((l) => !l.length)) return [];
  const [shortest, ...rest] = [...lists].sort((a, b) => a.length - b.length);
  const others = rest.map((l) => new Set(l.map(([id, sense]) => `${id}|${sense}`)));
  const seen = new Set<number>();
  const out: DefinitionMatch[] = [];
  for (const [lemmaId, sense] of shortest) {
    if (seen.has(lemmaId) || !others.every((o) => o.has(`${lemmaId}|${sense}`))) continue;
    seen.add(lemmaId);
    out.push({ lemmaId, sense });
  }
  return out;
}

/** Entries with a sense containing every English word of the query ("young horse" → csikó). */
export async function searchDefinitions(raw: string): Promise<DefinitionMatch[]> {
  const keys = textWordKeys(cleanQuery(raw));
  if (!keys.length) return [];
  return intersectWordRows(await Promise.all(keys.map(lookupWords)));
}

/** Load `count` definition matches starting at `from` as result cards with the matching sense marked. */
export async function loadDefinitions(matches: DefinitionMatch[], from: number, count: number): Promise<Result[]> {
  const page = matches.slice(from, from + count);
  const lemmas = await Promise.all(page.map((m) => getLemma(m.lemmaId)));
  const results: Result[] = [];
  page.forEach(({ lemmaId, sense }, i) => {
    const lemma = lemmas[i];
    if (lemma) results.push({ lemmaId, lemma, analyses: [], exact: false, guessed: false, sense });
  });
  return results;
}

// ----------------------------------------------------------------------------- both directions

export interface Section {
  lang: 'hu' | 'en';
  /** For 'en': the English term that matched. */
  term: string;
  results: Result[];
  /** For 'en': more entries whose definitions contain every query word, shown after `results`. */
  definitions: DefinitionMatch[];
}

export interface CombinedResponse {
  query: string;
  sections: Section[];
  tokens: string[];
  /** Other headwords starting or ending with the query, most common first. */
  partial: PartialMatch[];
}

function glossMentions(lemma: Lemma, term: string): boolean {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(^|[^\\p{L}])${escaped}($|[^\\p{L}])`, 'iu');
  return lemma.s.some((s) => re.test(s.g));
}

/**
 * Order the Hungarian and English sections: the stronger match goes first, Hungarian on a tie.
 * Hungarian is strong when the query is a dictionary form as typed, English when the query
 * leads a gloss. Definition matches join the English section after its own results, leaving out
 * entries already shown; an English section with nothing else ranks below any Hungarian match.
 * Pure, so the rules are unit-tested in search.test.ts.
 */
export function rankSections(hu: SearchResponse, en: EnglishResponse | null, definitions: DefinitionMatch[] = []): Section[] {
  const huGuessed = hu.results.length > 0 && hu.results[0].guessed;
  const huExact = hu.results.some((r) => r.exact && !r.guessed);
  // A Hungarian stemmer guess is noise when the word is English ("houses").
  const keepHu = !(huGuessed && en?.results.length);
  // A Hungarian word glossed with the same English word is a loan ("house" = house music): English first.
  const loan = huExact && !!en?.strong && glossMentions(hu.results[0].lemma, normalizeEnglish(hu.query));
  // Exact Hungarian 3; accent-folded only (car → cár) 1.5, below an exact English term; stemmer guess 1.
  const huScore = !keepHu || !hu.results.length ? 0 : huExact && !loan ? 3 : huGuessed ? 1 : 1.5;
  const huSection: Section = { lang: 'hu', term: hu.query, results: keepHu ? hu.results : [], definitions: [] };
  const shown = new Set([...huSection.results, ...(en?.results ?? [])].map((r) => r.lemmaId));
  const extra = en ? definitions.filter((d) => !shown.has(d.lemmaId)).slice(0, MAX_DEFINITIONS) : [];
  const enSection: Section = { lang: 'en', term: en?.term ?? '', results: en?.results ?? [], definitions: extra };
  const enScore = en?.results.length ? (en.strong ? 3 : en.exact ? 2 : 1) : extra.length ? 0.5 : 0;

  const ordered = huScore >= enScore ? [huSection, enSection] : [enSection, huSection];
  return ordered.filter((sec) => sec.results.length || sec.definitions.length);
}

/**
 * Look the query up as Hungarian and as English, like Takoboto does for Latin-script input.
 * Accented letters mean Hungarian, so English is only tried for unaccented queries.
 */
export async function searchBoth(raw: string): Promise<CombinedResponse> {
  const english = !hasAccents(cleanQuery(raw));
  const [hu, en, definitions, partial] = await Promise.all([
    search(raw),
    english ? searchEnglish(raw) : Promise.resolve(null),
    // An extra, like partial matches: a missing shard (offline) must not hide the main results.
    english ? searchDefinitions(raw).catch(() => []) : Promise.resolve([]),
    partialRows(raw),
  ]);
  const sections = rankSections(hu, en, definitions);
  const shown = new Set(sections.flatMap((sec) => sec.results.map((r) => r.lemmaId)));
  return { query: hu.query, sections, tokens: hu.tokens, partial: rankPartial(hu.query, ...partial, shown) };
}

// ----------------------------------------------------------------------------- partial matches

export interface PartialMatch {
  word: string;
  lemmaId: number;
  pos: string;
  /** Frequency rank, 0 when unranked. */
  rank: number;
  gloss: string;
  /** Where the query matched, for highlighting. */
  start: boolean;
  end: boolean;
}

const MAX_PARTIAL = 200;
const MIN_PARTIAL_LETTERS = 2;

/** The folded query to match headwords against, or null when it is too short for partial matches. */
export function partialKey(raw: string): string | null {
  const folded = fold(cleanQuery(raw));
  return (folded.match(/\p{L}/gu) ?? []).length >= MIN_PARTIAL_LETTERS ? folded : null;
}

/** Headwords starting with the query and headwords ending with it; empty for short queries or on a load error. */
async function partialRows(raw: string): Promise<[starts: HeadRow[], ends: HeadRow[]]> {
  const folded = partialKey(raw);
  if (!folded) return [[], []];
  // An extra: never let it hide the main results (e.g. offline with these shards not downloaded).
  return Promise.all([lookupPrefix('starts', folded), lookupPrefix('ends', [...folded].reverse().join(''))]).catch(
    () => [[], []] as [HeadRow[], HeadRow[]],
  );
}

/**
 * Merge starts-with and ends-with rows into one list, weighting both sides the same: common words
 * first by frequency rank, then unranked ones by length and alphabet. Drops the query's own
 * headword and lemmas listed in `exclude`. With accents typed, the accents must match as well.
 */
export function rankPartial(query: string, starts: HeadRow[], ends: HeadRow[], exclude: Set<number> = new Set()): PartialMatch[] {
  const lower = query.toLowerCase();
  const folded = fold(query);
  const accents = hasAccents(query);
  const byId = new Map<number, PartialMatch>();
  const add = (rows: HeadRow[], side: 'start' | 'end') => {
    for (const [word, lemmaId, pos, rank, gloss] of rows) {
      if (exclude.has(lemmaId) || fold(word) === folded) continue;
      const w = word.toLowerCase();
      if (accents && !(side === 'start' ? w.startsWith(lower) : w.endsWith(lower))) continue;
      const m = byId.get(lemmaId) ?? { word, lemmaId, pos, rank, gloss, start: false, end: false };
      m[side] = true;
      byId.set(lemmaId, m);
    }
  };
  add(starts, 'start');
  add(ends, 'end');
  return [...byId.values()]
    .sort(
      (a, b) =>
        (a.rank || Infinity) - (b.rank || Infinity) ||
        a.word.length - b.word.length ||
        a.word.localeCompare(b.word, 'hu') ||
        a.lemmaId - b.lemmaId,
    )
    .slice(0, MAX_PARTIAL);
}
