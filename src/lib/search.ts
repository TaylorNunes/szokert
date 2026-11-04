import { getLemma, getLemmaInfo, getTags, lookupEnglish, lookupFolded, lookupPrefix, lookupWords } from './data';
import { deinflect, normalizeEnglish, textWordKeys } from './english';
import { fold, hasAccents } from './fold';
import { frequencyBonus } from './frequency';
import { Analyser, SUFFIXES, analysisTags, ruleSteps, suffixByEntry, wordPieces, type Analysis, type MorphSource, type Piece } from './morph';
import { parseNumber, type NumberCard } from './numbers';
import { renderEnglish } from './render';
import { CASES, describe, isBaseForm } from './tags';
import type { FormRow, HeadRow, Lemma, WordRow } from './types';

export type { Analysis, Piece } from './morph';

export interface Result {
  lemmaId: number;
  lemma: Lemma;
  /** How the searched form breaks down into this entry plus endings (one per way it can). */
  analyses: Analysis[];
  /** Matched with the accents exactly as typed. */
  exact: boolean;
  /** Found by the word analyser (or English de-inflection) rather than directly. */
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
const TOKEN_RE = /[\p{L}]+(?:-[\p{L}]+)*/gu;

interface Hit {
  row: FormRow;
  /** Set when the word analyser found the form (not a dictionary form as typed). */
  analysis?: Analysis;
}

export function cleanQuery(q: string): string {
  return q.normalize('NFC').trim().replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '').replace(/\s+/g, ' ');
}

async function hitsFor(word: string, accentsTyped: boolean): Promise<Hit[]> {
  const lower = word.toLowerCase();
  const rows = await lookupFolded(fold(word));
  const exact = rows.filter((r) => r[0].toLowerCase() === lower);
  const chosen = accentsTyped && exact.length ? exact : rows;
  return chosen.map((row) => ({ row }));
}

/** The word analyser's view of the dictionary; null for data without lemmainfo.json. */
export async function morphSource(): Promise<MorphSource | null> {
  const [info, tags] = await Promise.all([getLemmaInfo(), getTags()]);
  if (!info) return null;
  return { tags, info: (id) => info[id], forms: lookupFolded };
}

/** A fresh analyser (it caches lookups for one search), or null without lemma info. */
export async function newAnalyser(): Promise<Analyser | null> {
  const src = await morphSource().catch(() => null);
  return src ? new Analyser(src) : null;
}

const CASE_TAGS = new Set(CASES.map(([t]) => t).filter((t) => t !== 'nominative'));
/** Tags a table form's pieces must account for (person, case, mood…); the rest are labels. */
const INFLECTION_TAGS = new Set([
  ...CASE_TAGS, 'possessive', 'possessed-single', 'possessed-many', 'first-person', 'second-person', 'third-person',
  'plural', 'indicative', 'conditional', 'subjunctive', 'past', 'definite', 'infinitive', 'comparative', 'object-second-person',
]);

/** Does a rule split of a table form say what its tags say (órám: óra + -m "my" for first-person possessive)? */
function splitAgrees(a: Analysis, tags: string[]): boolean {
  const suffixes = a.pieces.filter((p) => p.kind === 'suffix');
  if (!suffixes.length || a.pieces.some((p) => p.kind === 'prefix' || p.kind === 'unknown')) return false;
  if (suffixes.some((p) => !p.tags?.length)) return false; // a derivation: not this entry's own inflection
  const pieceTags = new Set(suffixes.flatMap((p) => p.tags!));
  const own = new Set(tags);
  for (const t of pieceTags) if (!own.has(t) && t !== 'singular' && t !== 'present' && t !== 'indefinite') return false;
  for (const t of tags) if (INFLECTION_TAGS.has(t) && !pieceTags.has(t)) return false;
  return true;
}

/**
 * The pieces of a dictionary form of an entry: órám → óra + -m "my", láttam → lát + -tam. Forms the
 * rules can't split (lova = ló + his/her) stay one piece followed by their grammar labels.
 */
export async function formAnalysis(analyser: Analyser | null, form: string, lemma: Lemma, lemmaId: number, tagIdx: number, tagSets: string[][]): Promise<Analysis | null> {
  const tags = tagSets[tagIdx] ?? [];
  const word: Piece = { kind: 'word', text: form, lemmaId, tag: tagIdx };
  // A case label links to its suffix (inessive → -ban).
  const grammar = (parts: { label: string; hint?: string }[]): Piece[] =>
    parts.map((p) => {
      const entry = SUFFIXES.find((s) => s.slot === 5 && s.label === p.label)?.entry;
      return { kind: 'grammar', text: p.label, label: p.label, hint: p.hint, ...(entry ? { entry } : {}) };
    });
  if (isBaseForm(tags)) {
    // The dictionary form itself: only usage labels (rare, dialectal…), which have no hint.
    const labels = describe(tags).filter((p) => !p.hint);
    if (!labels.length && form === lemma.w) return null;
    return { pieces: [{ ...word, tag: 0 }, ...grammar(labels)], score: 0, source: 'tables' };
  }
  const english = renderEnglish(lemma, tags, form) ?? undefined;
  const split = analyser ? (await analyser.analyse(form, { lemmaId, maxWords: 1, strictAccents: true })).find((a) => splitAgrees(a, tags)) : undefined;
  const pieces = split ? split.pieces : [word, ...grammar(describe(tags))];
  return { pieces, score: 0, source: 'tables', ...(english ? { english } : {}) };
}

/** The table-form word of an analysis split into pieces too (bizonytalanságaink → bizonytalanság + -aink). */
async function expandTableForm(analyser: Analyser, a: Analysis, tagSets: string[][]): Promise<Analysis> {
  const i = a.pieces.findIndex((p) => p.kind === 'word' && p.tag);
  if (i < 0) return a;
  const w = a.pieces[i];
  const lemma = await getLemma(w.lemmaId!);
  if (!lemma) return a;
  const inner = await formAnalysis(analyser, w.text, lemma, w.lemmaId!, w.tag!, tagSets);
  if (!inner || inner.pieces.some((p) => p.kind === 'grammar')) return a;
  return { ...a, pieces: [...a.pieces.slice(0, i), ...inner.pieces, ...a.pieces.slice(i + 1)] };
}

/** English for an analysis of one entry: its tags plus the suffixes' ("in my house"). */
function analysisEnglish(a: Analysis, lemma: Lemma, tagSets: string[][]): string | undefined {
  if (a.pieces.some((p) => p.kind === 'prefix' || (p.kind === 'suffix' && !p.tags?.length))) return undefined;
  const w = wordPieces(a)[0];
  return renderEnglish(lemma, analysisTags(a, tagSets), w.text) ?? undefined;
}

export async function search(raw: string, analyser?: Analyser | null): Promise<SearchResponse> {
  const query = cleanQuery(raw);
  const tokens = query.includes(' ') ? [...new Set(query.match(TOKEN_RE) ?? [])] : [];
  if (!query) return { query, results: [], tokens };
  const az = analyser === undefined ? await newAnalyser() : analyser;

  const accentsTyped = hasAccents(query);
  let hits = await hitsFor(query, accentsTyped);
  let guessed = false;
  if (!hits.length && !tokens.length && az) {
    // Not a dictionary form: entries the word analyser explains it with (one word plus endings).
    const single = (await az.analyse(query)).filter((a) => wordPieces(a).length === 1 && !a.pieces.some((p) => p.kind === 'unknown'));
    const fewest = Math.min(...single.map(ruleSteps));
    hits = single
      .filter((a) => ruleSteps(a) === fewest)
      .map((a) => {
        const w = wordPieces(a)[0];
        return { row: [w.text, w.lemmaId!, w.tag ?? 0] as FormRow, analysis: a };
      });
    guessed = hits.length > 0;
  }

  const tagSets = await getTags();
  const lower = query.toLowerCase();

  // Group rows by lemma; rank before fetching lemma records.
  const byLemma = new Map<number, { hits: Hit[]; exact: boolean; head: boolean; steps: number }>();
  for (const h of hits) {
    const [form, lemmaId, tagIdx] = h.row;
    const steps = h.analysis ? ruleSteps(h.analysis) : 0;
    const g = byLemma.get(lemmaId) ?? { hits: [], exact: false, head: false, steps };
    g.hits.push(h);
    if (!h.analysis && form.toLowerCase() === lower) g.exact = true;
    if (!h.analysis && tagIdx === 0) g.head = true;
    g.steps = Math.min(g.steps, steps);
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
      for (const { row, analysis } of g.hits) {
        const [form, , tagIdx] = row;
        let a: Analysis | null;
        if (analysis) {
          a = az ? await expandTableForm(az, analysis, tagSets) : analysis;
          const english = analysisEnglish(analysis, lemma, tagSets);
          if (english) a = { ...a, english };
        } else {
          a = await formAnalysis(az, form, lemma, lemmaId, tagIdx, tagSets);
        }
        if (!a) continue;
        const key = a.pieces.map((p) => `${p.kind}:${p.text}:${p.label ?? ''}`).join('+');
        if (seen.has(key)) continue;
        seen.add(key);
        analyses.push(a);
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

// ----------------------------------------------------------------------------- word parts

/** How sure a split of a word that has its own entry must be to show (see scripts/morph_eval.test.ts). */
export const CONFIDENT_SCORE = -12;
/**
 * Compounds of a word with its own entry are mostly in Wiktionary already: a guessed one must also be
 * nearly as likely as the dictionary word itself (láttalak is lát + -talak, not látta + lak).
 */
const CONFIDENT_COMPOUND = -11;
const COMPOUND_VS_ENTRY = 6.5;
const MAX_PARTS = 10;
const MAX_EXPAND_DEPTH = 4;

/** Is an analysis about how the word is built (compound, derivation, prefix), not just its endings? */
function buildsWord(a: Analysis): boolean {
  if (wordPieces(a).length > 1) return true;
  return a.pieces.some((p) => p.kind === 'prefix' || p.kind === 'unknown' || (p.kind === 'suffix' && p.slot === 2 && !p.tags?.includes('comparative')));
}

/** Pieces for Wiktionary's parts of an entry, when they spell the word: bizonytalanság = bizonytalan + -ság. */
function partsPieces(word: string, c: [string, number][]): Piece[] | null {
  const bare = c.map(([w]) => w.replace(/^-|-$/g, ''));
  if (fold(bare.join('')) !== fold(word)) return null;
  return c.map(([w, id], i) => {
    if (w.startsWith('-')) {
      const s = suffixByEntry(w);
      return { kind: 'suffix', text: bare[i], label: s?.label ?? w, hint: s?.hint, entry: w, slot: s?.slot ?? 2, tags: [] };
    }
    if (w.endsWith('-')) return { kind: 'prefix', text: bare[i], label: w, entry: w };
    return id >= 0 ? { kind: 'word', text: w, lemmaId: id, tag: 0 } : { kind: 'unknown', text: w };
  });
}

/** Replace word pieces with the parts Wiktionary lists for them, recursively; returns the expanded words. */
async function expandWiktionary(pieces: Piece[], trail: string[], depth = 0): Promise<Piece[]> {
  if (depth >= MAX_EXPAND_DEPTH) return pieces;
  const out: Piece[] = [];
  for (const p of pieces) {
    if (p.kind !== 'word' || p.tag) {
      out.push(p);
      continue;
    }
    const lemma = await getLemma(p.lemmaId!).catch(() => undefined);
    const parts = lemma?.c ? partsPieces(p.text, lemma.c) : null;
    if (!parts) {
      out.push(p);
      continue;
    }
    trail.push(p.text);
    out.push(...(await expandWiktionary(parts, trail, depth + 1)));
  }
  return out;
}

export interface Found {
  lemmaId: number;
  lemma: Lemma;
  /** The query is this entry's own dictionary form (not reached by the analyser). */
  direct: boolean;
  /** …with the accents as typed (hat is not hát). */
  exact?: boolean;
  /** How the query breaks down into this entry, from its result card. */
  analysis?: Analysis;
}

/**
 * The Parts section: the ways the word is built from smaller words and affixes, best first.
 * For a word with its own entry, only Wiktionary's parts and confident splits; otherwise every analysis.
 */
export async function partsFor(query: string, analyser: Analyser, found: Found[]): Promise<Analysis[]> {
  const q = cleanQuery(query);
  if (!q || q.includes(' ') || parseNumber(q)) return [];
  const hasEntry = found.some((f) => f.direct);
  const tagSets = await getTags();
  const out: Analysis[] = [];

  // Wiktionary's parts for the entry itself (kerékpár = kerék + pár), with the query's own endings.
  for (const f of found.filter((x) => x.direct && x.exact && x.lemma.c)) {
    const base: Analysis = f.analysis ?? { pieces: [{ kind: 'word', text: f.lemma.w, lemmaId: f.lemmaId, tag: 0 }], score: 0, source: 'tables' };
    const pieces = base.pieces.map((p) => (p.kind === 'word' && p.lemmaId === f.lemmaId ? { ...p, tag: 0, text: f.lemma.w } : p)).filter((p) => p.kind !== 'grammar');
    const trail: string[] = [];
    const expanded = await expandWiktionary(pieces, trail);
    if (trail.length) out.push({ pieces: expanded, score: 0, source: 'wiktionary', trail });
  }

  let analyses = (await analyser.analyse(q, { strictAccents: hasEntry })).filter(buildsWord);
  if (hasEntry) {
    const own = new Set(found.filter((f) => f.direct).map((f) => f.lemmaId));
    const ownWords = new Set(found.filter((f) => f.direct).map((f) => fold(f.lemma.w)));
    const info = await getLemmaInfo();
    const entryScore = Math.max(...found.filter((f) => f.direct).map((f) => -Math.log10(f.lemma.fr || 200_000)));
    analyses = analyses.filter((a) => {
      const words = wordPieces(a);
      if (words.length > 1 && (a.score < CONFIDENT_COMPOUND || a.score < entryScore - COMPOUND_VS_ENTRY)) return false;
      if (a.score < CONFIDENT_SCORE) return false;
      if (words.some((p) => [...p.text].length <= 2 || info?.[p.lemmaId!]?.pos === 'name')) return false;
      // One of the word's own entries plus endings: its result card shows that already (láttam = lát + -t + -am,
      // megláttam = meg- + lát + …, meglát being the entry).
      if (words.length !== 1) return true;
      const stem = fold(a.pieces.slice(0, a.pieces.indexOf(words[0]) + 1).map((p) => p.base ?? p.text).join(''));
      return !own.has(words[0].lemmaId!) && !ownWords.has(stem);
    });
  }
  for (let i = 0; i < analyses.length; i++) {
    let a = await expandTableForm(analyser, analyses[i], tagSets);
    // Follow Wiktionary's parts for the best few (each needs its words' entries loaded).
    if (i < 3) {
      const trail: string[] = [];
      const pieces = await expandWiktionary(a.pieces, trail);
      if (trail.length) a = { ...a, pieces, trail, source: 'wiktionary' };
    }
    out.push(a);
  }

  const seen = new Set<string>();
  return out
    .filter((a) => {
      const key = a.pieces.map((p) => `${p.kind}:${fold(p.text)}`).join('+');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_PARTS);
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
  /** The query as a number (1160, ezerszázhatvan), shown first. */
  number: NumberResult | null;
  /** How the word is built (compounds, derivations), best first. */
  parts: Analysis[];
  /** Show the parts before the Hungarian section (it is empty or only has guesses). */
  partsFirst: boolean;
}

export interface NumberResult {
  card: NumberCard;
  /** How the ending after the number breaks down (hatvan + -ban), when there is one. */
  ending?: Analysis;
  /** What the number with its ending means: "in 1160", "1160 times". */
  english?: string;
}

/** The number card, with its ending explained; null when the ending isn't a Hungarian ending. */
async function numberResult(card: NumberCard, analyser: Analyser | null): Promise<NumberResult | null> {
  if (!card.ending) return { card };
  let ending: Analysis | undefined;
  for (const word of card.lastWords) {
    const r = await search(word + card.ending, analyser);
    ending = r.results.flatMap((x) => x.analyses).find((a) => a.pieces.some((p) => p.kind === 'suffix'));
    if (ending) break;
  }
  if (!ending) return null;
  const last = ending.pieces.filter((p) => p.kind === 'suffix').at(-1)!;
  const n = card.ordinal ? `the ${card.digits}${ordinalSuffix(card.value)}` : card.digits;
  const hint = (last.hint ?? '').split(/[,;(]/)[0].trim();
  let english: string | undefined;
  if (last.slot === 5 && last.label === 'accusative') english = `${n} (object)`;
  else if (last.slot === 5 && hint) english = `${hint} ${n}`;
  else if (last.label === '-szor') english = `${n} times`;
  return { card, ending, ...(english ? { english } : {}) };
}

function ordinalSuffix(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return 'th';
  return ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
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
  // A Hungarian analyser guess is noise when the word is English ("houses").
  const keepHu = !(huGuessed && en?.results.length);
  // A Hungarian word glossed with the same English word is a loan ("house" = house music): English first.
  const loan = huExact && !!en?.strong && glossMentions(hu.results[0].lemma, normalizeEnglish(hu.query));
  // Exact Hungarian 3; accent-folded only (car → cár) 1.5, below an exact English term; analyser guess 1.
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
  const query = cleanQuery(raw);
  const card = parseNumber(raw);
  const analyser = await newAnalyser();
  // Digits are a number, not a word in either language.
  const english = !hasAccents(query) && !card?.fromDigits;
  const [hu, en, definitions, partial] = await Promise.all([
    card?.fromDigits ? Promise.resolve({ query, results: [], tokens: [] }) : search(raw, analyser),
    english ? searchEnglish(raw) : Promise.resolve(null),
    // An extra, like partial matches: a missing shard (offline) must not hide the main results.
    english ? searchDefinitions(raw).catch(() => []) : Promise.resolve([]),
    partialRows(raw),
  ]);
  const sections = rankSections(hu, en, definitions);
  const shown = new Set(sections.flatMap((sec) => sec.results.map((r) => r.lemmaId)));
  // Extras: a failure (offline, missing shard) must not hide the main results.
  const number = card ? await numberResult(card, analyser).catch(() => null) : null;
  let parts: Analysis[] = [];
  if (!card && analyser) {
    const found = hu.results.map((r) => ({ lemmaId: r.lemmaId, lemma: r.lemma, direct: !r.guessed, exact: r.exact, analysis: r.analyses[0] }));
    parts = await partsFor(query, analyser, found).catch(() => []);
    // An English word (children) isn't an unknown word with a Hungarian ending (childr + -en).
    if (sections[0]?.lang === 'en') parts = parts.filter((a) => a.source === 'wiktionary');
  }
  const huSection = sections.find((sec) => sec.lang === 'hu');
  const partsFirst = !huSection || !!huSection.results[0]?.guessed;
  return { query: hu.query, sections, tokens: hu.tokens, partial: rankPartial(hu.query, ...partial, shown), number, parts, partsFirst };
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
