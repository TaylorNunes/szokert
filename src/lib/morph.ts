/**
 * The word analyser: explains a Hungarian word as dictionary words plus prefixes and suffixes, in
 * the order Hungarian builds them:
 *
 *   [preverb] WORD (+ WORD)* (+ derivational)* (+ plural | possessive) (+ -é) (+ case)   nouns, adjectives
 *   [preverb] WORD (+ verbal derivational)* (+ verb ending)                              verbs
 *
 * magyarórám = magyar + órám (óra + -m), bizonytalanságainkról = bizonytalanságaink + -ról,
 * kutyátlanság = kutya + -tlan + -ság. Every word piece must be a form in the dictionary (inflection
 * tables included, which supply irregular stems), every suffix must agree with the stem in vowel
 * harmony, sound (linking vowels) and word class, and the result is scored by how common its words are.
 *
 * Works on folded text, so accents are optional; when accents are typed they must match. Morph.kt in
 * android/core is a line-for-line port, and scripts/morph_eval.test.ts measures accuracy.
 */
import { fold } from './fold';
import type { FormRow } from './types';

/** N: noun-like (nouns, adjectives, numerals, pronouns); V: verb; O: other (adverbs…); F: a finished verb form. */
export type WordClass = 'N' | 'V' | 'O' | 'F';

export interface LemmaInfo {
  pos: string;
  /** Frequency rank, 0 when unranked. */
  rank: number;
  /** Never one word of a compound (names, abbreviations, letters…), see lemma_info() in build_data.py. */
  noPart: boolean;
}

export interface MorphSource {
  /** Form rows whose folded spelling is `folded` (the forms index). */
  forms(folded: string): Promise<FormRow[]>;
  info(lemmaId: number): LemmaInfo | undefined;
  /** Tag sets by index (tags.json). */
  tags: string[][];
}

export interface Piece {
  kind: 'word' | 'prefix' | 'suffix' | 'grammar' | 'unknown';
  /** As written in the word (with accents as typed, or as the dictionary has them). */
  text: string;
  /** Word pieces whose dictionary form differs from the stem in the word: öltöz- is öltözik, figyelm- is figyelem. */
  base?: string;
  /** Word pieces: the entry, and the inflection table's tag set index (0: the headword itself). */
  lemmaId?: number;
  tag?: number;
  /** Suffix, prefix and grammar pieces: a name ("inessive", "-ság") and what it means in English. */
  label?: string;
  hint?: string;
  /** Suffix and prefix pieces: the headword of its dictionary entry ("-ról", "meg-"). */
  entry?: string;
  /** Suffix pieces: the tags it adds (for rendering English), e.g. ["inessive"]. */
  tags?: string[];
  /** Suffix pieces: the slot it fills (2 derivational, 3 plural/possessive, 4 -é, 5 case, 9 verb ending). */
  slot?: number;
}

export interface Analysis {
  pieces: Piece[];
  score: number;
  /** tables: an inflection-table form; rules: suffixes found by rule; wiktionary: parts Wiktionary lists; unknown: unknown word + ending. */
  source: 'tables' | 'rules' | 'wiktionary' | 'unknown';
  /** What the whole form means, when it can be worked out ("in my house"). */
  english?: string;
  /** Words expanded through Wiktionary's parts, outermost first: bizonytalanság → bizonytalan → bizony. */
  trail?: string[];
}

export interface AnalyseOptions {
  /** Only analyses whose single word is this entry's headword (splitting a table form into pieces). */
  lemmaId?: number;
  /** At most this many word pieces (default 3; 1 turns compounds off). */
  maxWords?: number;
  /** Accents must match as typed (default: when nothing matches them, they are treated as a hint). */
  strictAccents?: boolean;
}

// ----------------------------------------------------------------------------- suffixes

type Harmony = 'b' | 'f' | 'r' | null; // back, front, front rounded; null: any
type Sound = 'V' | 'C' | null; // only after a vowel / only after a consonant / either

interface Suffix {
  /** As written, with accents. */
  text: string;
  folded: string;
  harmony: Harmony;
  sound: Sound;
  label: string;
  hint: string;
  slot: number;
  from: WordClass;
  to: WordClass;
  /** Headword of the dictionary entry for this suffix ("-ról"). */
  entry: string;
  tags: string[];
  /** -odik/-kodik without their -ik, only inside a longer form (szemétkedhet). */
  inner?: boolean;
  /** A final a/e of the stem becomes á/é before it (almában, almás), unlike before -i or -ként (amerikai, almaként). */
  lengthens: boolean;
}

type Variant = [text: string, harmony?: Harmony, sound?: Sound];
const B: Harmony = 'b';
const F: Harmony = 'f';
const R: Harmony = 'r';

export const SUFFIXES: Suffix[] = [];
/**
 * Suffix spellings without a dictionary entry of their own link to a close one instead (checked by
 * scripts/morph_eval.test.ts, which lists entries that are missing).
 */
const ENTRY_FALLBACK: Record<string, string> = { '-otlan': '-atlan', '-lás': '-ás', '-lés': '-és' };
/** Suffixes after which a final a/e stays short. */
const NO_LENGTHENING = new Set(['essive-formal', 'temporal', '-i', '-ság', '-beli', '-nyi', '-ka', '-né', '-ista', '-izmus', '-szor', '-ék']);

function add(slot: number, label: string, hint: string, from: WordClass, to: WordClass, tags: string[], variants: Variant[], inner = false) {
  for (const [text, harmony = null, sound = null] of variants) {
    const lengthens = !NO_LENGTHENING.has(label);
    const entry = ENTRY_FALLBACK['-' + text] ?? '-' + text;
    SUFFIXES.push({ text, folded: fold(text), harmony, sound, label, hint, slot, from, to, entry, tags, inner, lengthens });
  }
}

// Cases (slot 5).
for (const [label, hint, variants] of [
  ['inessive', 'in', [['ban', B], ['ben', F]]],
  ['illative', 'into', [['ba', B], ['be', F]]],
  ['elative', 'out of', [['ból', B], ['ből', F]]],
  ['superessive', 'on', [['on', B, 'C'], ['en', F, 'C'], ['ön', R, 'C'], ['n', null, 'V']]],
  ['sublative', 'onto', [['ra', B], ['re', F]]],
  ['delative', 'about, off', [['ról', B], ['ről', F]]],
  ['adessive', 'at, by', [['nál', B], ['nél', F]]],
  ['allative', 'to (towards)', [['hoz', B], ['hez', F], ['höz', R]]],
  ['ablative', 'from', [['tól', B], ['től', F]]],
  ['dative', 'to, for', [['nak', B], ['nek', F]]],
  ['instrumental', 'with', [['val', B], ['vel', F]]],
  ['translative', 'into (becoming)', [['vá', B], ['vé', F]]],
  ['causal-final', 'for, because of', [['ért']]],
  ['terminative', 'as far as, until', [['ig']]],
  ['essive-formal', 'as, in the role of', [['ként']]],
  ['temporal', 'at (time)', [['kor']]],
  ['essive-modal', 'as, -ly; in (a language)', [['ul', B], ['ül', F]]],
  ['accusative', 'direct object', [['at', B, 'C'], ['ot', B, 'C'], ['et', F, 'C'], ['öt', R, 'C'], ['t', null, 'V']]],
] as [string, string, Variant[]][]) {
  add(5, label, hint, 'N', 'N', [label], variants);
}

// The possessor -é ("Péteré": Péter's), slot 4.
add(4, '-é', "…'s (belonging to)", 'N', 'N', ['possessor'], [['é']]);
add(4, '-éi', "…'s (several things)", 'N', 'N', ['possessor', 'possessed-many'], [['éi']]);

// Plural and possessives, slot 3.
const POSS = (person: string, number: string, many = false) => ['possessive', many ? 'possessed-many' : 'possessed-single', person, number];
for (const [label, hint, tags, variants] of [
  ['my', 'my', POSS('first-person', 'singular'), [['om', B, 'C'], ['am', B, 'C'], ['em', F, 'C'], ['öm', R, 'C'], ['m', null, 'V']]],
  ['your', 'your', POSS('second-person', 'singular'), [['od', B, 'C'], ['ad', B, 'C'], ['ed', F, 'C'], ['öd', R, 'C'], ['d', null, 'V']]],
  ['his/her', 'his, her, its', POSS('third-person', 'singular'), [['a', B, 'C'], ['e', F, 'C'], ['ja', B], ['je', F]]],
  ['our', 'our', POSS('first-person', 'plural'), [['unk', B, 'C'], ['ünk', F, 'C'], ['nk', null, 'V']]],
  ['your (pl.)', 'your (you all)', POSS('second-person', 'plural'), [['otok', B, 'C'], ['atok', B, 'C'], ['etek', F, 'C'], ['ötök', R, 'C'], ['tok', B, 'V'], ['tek', F, 'V'], ['tök', R, 'V']]],
  ['their', 'their', POSS('third-person', 'plural'), [['uk', B, 'C'], ['ük', F, 'C'], ['juk', B], ['jük', F]]],
  ['my (several)', 'my …s', POSS('first-person', 'singular', true), [['aim', B, 'C'], ['eim', F, 'C'], ['jaim', B], ['jeim', F], ['im', null, 'V']]],
  ['your (several)', 'your …s', POSS('second-person', 'singular', true), [['aid', B, 'C'], ['eid', F, 'C'], ['jaid', B], ['jeid', F], ['id', null, 'V']]],
  ['his/her (several)', 'his/her …s', POSS('third-person', 'singular', true), [['ai', B, 'C'], ['ei', F, 'C'], ['jai', B], ['jei', F], ['i', null, 'V']]],
  ['our (several)', 'our …s', POSS('first-person', 'plural', true), [['aink', B, 'C'], ['eink', F, 'C'], ['jaink', B], ['jeink', F], ['ink', null, 'V']]],
  ['your (pl., several)', 'your …s (you all)', POSS('second-person', 'plural', true), [['aitok', B, 'C'], ['eitek', F, 'C'], ['jaitok', B], ['jeitek', F], ['itok', B, 'V'], ['itek', F, 'V']]],
  ['their (several)', 'their …s', POSS('third-person', 'plural', true), [['aik', B, 'C'], ['eik', F, 'C'], ['jaik', B], ['jeik', F], ['ik', null, 'V']]],
  ['plural', 'more than one', ['plural'], [['ok', B, 'C'], ['ak', B, 'C'], ['ek', F, 'C'], ['ök', R, 'C'], ['k', null, 'V']]],
] as [string, string, string[], Variant[]][]) {
  add(3, label, hint, 'N', 'N', tags, variants);
}

// Derivational suffixes, slot 2 (they may repeat: bizony-talan-ság).
for (const [label, hint, from, to, variants] of [
  ['-ság', '-ness, -ship (noun)', 'N', 'N', [['ság', B], ['ség', F]]],
  ['-talan', 'without, -less', 'N', 'N', [['talan', B, 'C'], ['telen', F, 'C'], ['tlan', B, 'V'], ['tlen', F, 'V'], ['atlan', B, 'C'], ['otlan', B, 'C'], ['etlen', F, 'C']]],
  ['-atlan', 'un-…-ed', 'V', 'N', [['atlan', B, 'C'], ['otlan', B, 'C'], ['etlen', F, 'C'], ['tlan', B, 'V'], ['tlen', F, 'V']]],
  ['-s', 'having, with', 'N', 'N', [['os', B, 'C'], ['as', B, 'C'], ['es', F, 'C'], ['ös', R, 'C'], ['s', null, 'V']]],
  ['-i', 'of, from (adjective)', 'N', 'N', [['i']]],
  ['-ú', 'having (…-ed)', 'N', 'N', [['ú', B, 'C'], ['ű', F, 'C'], ['jú', B], ['jű', F]]],
  ['-beli', 'in/of the …', 'N', 'N', [['beli']]],
  ['-nyi', 'an amount of', 'N', 'N', [['nyi']]],
  ['-ka', 'little (diminutive)', 'N', 'N', [['cska', B], ['cske', F], ['ka', B], ['ke', F]]],
  ['-ás', 'the act of …ing', 'V', 'N', [['ás', B, 'C'], ['és', F, 'C']]],
  ['-lás', 'the act of …ing', 'V', 'N', [['lás', B], ['lés', F]]],
  ['-ó', '…ing; one who …', 'V', 'N', [['ó', B], ['ő', F]]],
  ['-andó', 'to be …ed', 'V', 'N', [['andó', B], ['endő', F]]],
  ['-hat', 'can, may', 'V', 'V', [['hat', B], ['het', F]]],
  ['-ható', '-able', 'V', 'N', [['ható', B], ['hető', F]]],
  ['-hatatlan', 'un-…-able', 'V', 'N', [['hatatlan', B], ['hetetlen', F]]],
  ['-va', '…ing, having …ed', 'V', 'O', [['va', B], ['ve', F], ['ván', B], ['vén', F]]],
  ['-z', 'turns a noun into a verb', 'N', 'V', [['oz', B, 'C'], ['az', B, 'C'], ['ez', F, 'C'], ['öz', R, 'C'], ['z', null, 'V']]],
  ['-ít', 'make …', 'N', 'V', [['ít']]],
  ['-l', 'turns a noun into a verb', 'N', 'V', [['ol', B, 'C'], ['el', F, 'C'], ['öl', R, 'C'], ['l', null, 'V']]],
  ['-odik', 'become …', 'N', 'V', [['odik', B, 'C'], ['edik', F, 'C'], ['ödik', R, 'C']]],
  ['-kodik', 'act as, do …', 'N', 'V', [['kodik', B], ['kedik', F], ['ködik', R]]],
  ['-ul', 'become …', 'N', 'V', [['ul', B], ['ül', F]]],
  ['-an', '-ly (adverb)', 'N', 'O', [['an', B, 'C'], ['en', F, 'C'], ['ul', B], ['ül', F]]],
  ['-lag', '-ly (adverb)', 'N', 'O', [['lag', B], ['leg', F]]],
  ['-gat', 'keep …ing', 'V', 'V', [['gat', B], ['get', F]]],
  ['-kod', 'keep …ing (again and again)', 'V', 'V', [['kod', B], ['ked', F], ['köd', R]]],
  ['-tat', 'make (someone) …', 'V', 'V', [['tat', B], ['tet', F], ['at', B, 'C'], ['et', F, 'C']]],
  ['-ista', '-ist', 'N', 'N', [['ista']]],
  ['-izmus', '-ism', 'N', 'N', [['izmus']]],
  ['-ék', '… and family', 'N', 'N', [['ék']]],
  ['-né', 'Mrs …, wife of …', 'N', 'N', [['né']]],
  ['-abb', 'more, -er', 'N', 'N', [['abb', B, 'C'], ['ebb', F, 'C'], ['bb', null, 'V']]],
  ['-szor', 'times', 'N', 'O', [['szor', B], ['szer', F], ['ször', R]]],
] as [string, string, WordClass, WordClass, Variant[]][]) {
  add(2, label, hint, from, to, label === '-abb' ? ['comparative'] : [], variants);
}
// -odik/-kodik verbs drop -ik before most endings (szemétkedhet = szemétkedik + -het).
add(2, '-odik', 'become …', 'N', 'V', [], [['od', B, 'C'], ['ed', F, 'C'], ['öd', R, 'C']], true);
add(2, '-kodik', 'act as, do …', 'N', 'V', [], [['kod', B], ['ked', F], ['köd', R]], true);

// Verb endings, slot 9: nothing may follow them.
const V = (mood: string, tense: string, def: string, person: string, number: string) => [mood, tense, def, person, number];
const IND = 'indicative';
const COND = 'conditional';
const SUBJ = 'subjunctive';
const PERSONS: [string, string][] = [
  ['first-person', 'singular'], ['second-person', 'singular'], ['third-person', 'singular'],
  ['first-person', 'plural'], ['second-person', 'plural'], ['third-person', 'plural'],
];
const PRONOUNS = ['I', 'you', 'he/she', 'we', 'you all', 'they'];
function verbEndings(mood: string, tense: string, def: string, label: string, rows: Variant[][]) {
  rows.forEach((variants, i) => {
    if (!variants.length) return;
    const [person, number] = PERSONS[i];
    add(9, `${label}, ${PRONOUNS[i]}`, `${label}, ${PRONOUNS[i]}`, 'V', 'F', V(mood, tense, def, person, number), variants);
  });
}
verbEndings(IND, 'present', 'indefinite', 'present', [
  [['ok', B, 'C'], ['ek', F, 'C'], ['ök', R, 'C'], ['om', B], ['em', F], ['öm', R]],
  [['sz'], ['asz', B, 'C'], ['esz', F, 'C'], ['ol', B, 'C'], ['el', F, 'C'], ['öl', R, 'C']],
  [['ik']],
  [['unk', B], ['ünk', F]],
  [['tok', B, 'V'], ['tek', F, 'V'], ['tök', R, 'V'], ['otok', B, 'C'], ['etek', F, 'C'], ['ötök', R, 'C']],
  [['nak', B], ['nek', F], ['anak', B, 'C'], ['enek', F, 'C']],
]);
verbEndings(IND, 'present', 'definite', 'present (definite)', [
  [['om', B], ['em', F], ['öm', R]],
  [['od', B], ['ed', F], ['öd', R]],
  [['ja', B], ['i', F]],
  [['juk', B], ['jük', F]],
  [['játok', B], ['itek', F]],
  [['ják', B], ['ik', F]],
]);
verbEndings(IND, 'past', 'indefinite', 'past', [
  [['tam', B], ['tem', F], ['ottam', B, 'C'], ['ettem', F, 'C'], ['öttem', R, 'C']],
  [['tál', B], ['tél', F], ['ottál', B, 'C'], ['ettél', F, 'C'], ['öttél', R, 'C']],
  [['t'], ['ott', B, 'C'], ['ett', F, 'C'], ['ött', R, 'C']],
  [['tunk', B], ['tünk', F], ['ottunk', B, 'C'], ['ettünk', F, 'C'], ['öttünk', R, 'C']],
  [['tatok', B], ['tetek', F], ['ottatok', B, 'C'], ['ettetek', F, 'C'], ['öttetek', R, 'C']],
  [['tak', B], ['tek', F], ['ottak', B, 'C'], ['ettek', F, 'C'], ['öttek', R, 'C']],
]);
verbEndings(IND, 'past', 'definite', 'past (definite)', [
  [['tam', B], ['tem', F], ['ottam', B, 'C'], ['ettem', F, 'C'], ['öttem', R, 'C']],
  [['tad', B], ['ted', F], ['ottad', B, 'C'], ['etted', F, 'C'], ['ötted', R, 'C']],
  [['ta', B], ['te', F], ['otta', B, 'C'], ['ette', F, 'C'], ['ötte', R, 'C']],
  [['tuk', B], ['tük', F], ['ottuk', B, 'C'], ['ettük', F, 'C'], ['öttük', R, 'C']],
  [['tátok', B], ['tétek', F], ['ottátok', B, 'C'], ['ettétek', F, 'C'], ['öttétek', R, 'C']],
  [['ták', B], ['ték', F], ['ották', B, 'C'], ['ették', F, 'C'], ['ötték', R, 'C']],
]);
verbEndings(COND, 'present', 'indefinite', 'would', [
  [['nék'], ['anék', B, 'C'], ['enék', F, 'C']],
  [['nál', B], ['nél', F], ['anál', B, 'C'], ['enél', F, 'C']],
  [['na', B], ['ne', F], ['ana', B, 'C'], ['ene', F, 'C']],
  [['nánk', B], ['nénk', F], ['anánk', B, 'C'], ['enénk', F, 'C']],
  [['nátok', B], ['nétek', F], ['anátok', B, 'C'], ['enétek', F, 'C']],
  [['nának', B], ['nének', F], ['anának', B, 'C'], ['enének', F, 'C']],
]);
verbEndings(COND, 'present', 'definite', 'would (definite)', [
  [['nám', B], ['ném', F], ['anám', B, 'C'], ['eném', F, 'C']],
  [['nád', B], ['néd', F], ['anád', B, 'C'], ['enéd', F, 'C']],
  [['ná', B], ['né', F], ['aná', B, 'C'], ['ené', F, 'C']],
  [],
  [],
  [['nák', B], ['nék', F], ['anák', B, 'C'], ['enék', F, 'C']],
]);
verbEndings(SUBJ, 'present', 'indefinite', 'let, should', [
  [['jak', B], ['jek', F]],
  [['j'], ['jál', B], ['jél', F]],
  [['jon', B], ['jen', F], ['jön', R]],
  [['junk', B], ['jünk', F]],
  [['jatok', B], ['jetek', F]],
  [['janak', B], ['jenek', F]],
]);
verbEndings(SUBJ, 'present', 'definite', 'let, should (definite)', [
  [['jam', B], ['jem', F]],
  [['d'], ['jad', B], ['jed', F]],
  [['ja', B], ['je', F]],
  [],
  [['játok', B], ['jétek', F]],
  [['ják', B], ['jék', F]],
]);
add(9, 'I … you', 'I … you', 'V', 'F', ['indicative', 'present', 'object-second-person', 'first-person', 'singular'], [['lak', B], ['lek', F], ['alak', B, 'C'], ['elek', F, 'C']]);
add(9, 'I … you (past)', 'I … you (past)', 'V', 'F', ['indicative', 'past', 'object-second-person', 'first-person', 'singular'], [['talak', B], ['telek', F], ['ottalak', B, 'C'], ['ettelek', F, 'C'], ['öttelek', R, 'C']]);
add(9, 'infinitive', 'to …', 'V', 'F', ['infinitive'], [['ni'], ['ani', B, 'C'], ['eni', F, 'C']]);
add(2, 'past participle', '…ed', 'V', 'N', ['past', 'participle'], [['t'], ['tt'], ['ott', B, 'C'], ['ett', F, 'C'], ['ött', R, 'C']]);

const SUFFIX_BY_ENTRY = new Map<string, Suffix>();
for (const s of [...SUFFIXES.filter((x) => x.slot === 2), ...SUFFIXES.filter((x) => x.slot !== 2)]) {
  if (!SUFFIX_BY_ENTRY.has(s.entry)) SUFFIX_BY_ENTRY.set(s.entry, s);
}

/** The suffix with this dictionary headword ("-ság"), for labelling Wiktionary's parts. */
export function suffixByEntry(entry: string): Suffix | undefined {
  return SUFFIX_BY_ENTRY.get(entry);
}

export const PREVERBS: [string, string][] = [
  ['meg', 'completed action'], ['el', 'away; completed'], ['ki', 'out'], ['be', 'in'], ['fel', 'up'],
  ['föl', 'up'], ['le', 'down'], ['át', 'across, over'], ['rá', 'onto'], ['össze', 'together'],
  ['vissza', 'back'], ['oda', 'there'], ['ide', 'here'], ['szét', 'apart'], ['túl', 'over, beyond'],
  ['végig', 'all the way'], ['hozzá', 'to'], ['bele', 'into'], ['alá', 'under'], ['elő', 'forth'],
  ['fölé', 'above'], ['mellé', 'beside'], ['körül', 'around'], ['keresztül', 'through'], ['haza', 'home'],
  ['újra', 'again'], ['abba', 'stop'], ['agyon', 'to death, excessively'], ['tovább', 'on, further'],
  ['félre', 'aside'], ['közbe', 'in between'], ['utána', 'after'], ['neki', 'against, at'],
  ['szembe', 'facing'], ['fenn', 'up there'], ['fent', 'up there'], ['lent', 'down there'], ['lenn', 'down there'],
  ['ellen', 'against'], ['benn', 'inside'], ['bent', 'inside'], ['hátra', 'backwards'], ['előre', 'forward'],
  ['helyre', 'into place'], ['tönkre', 'to ruin'], ['végbe', 'to completion'], ['rendbe', 'in order'],
  ['jóvá', 'good (make up for)'],
];
const PREVERB_FOLDED: [string, string, string][] = PREVERBS.map(([p, hint]) => [fold(p), p, hint]);
/** Preverbs without an entry as a prefix (fent-) link to the adverb (fent). */
const PREVERB_AS_ADVERB = new Set(['fölé', 'fent', 'lent', 'lenn', 'benn', 'bent', 'tönkre', 'végbe', 'rendbe', 'jóvá']);
const PREVERB_SET = new Set(PREVERB_FOLDED.map(([f]) => f));
/** leg- + comparative = superlative (legszebb, legbizonytalanabb). */
const SUPERLATIVE: Piece = { kind: 'prefix', text: 'leg', label: 'leg-', hint: 'most, -est (superlative)', entry: 'leg-', tags: ['superlative'] };

// ----------------------------------------------------------------------------- sounds

const VOWELS = new Set([...'aáeéiíoóöőuúüű']);
const BACK = new Set([...'aáoóuú']);
const ROUNDED = new Set([...'öőüű']);
/** -t also follows these consonants directly: almát, kalapot, but bort, lyukat… (sört, vajat). */
const BARE_T = ['j', 'l', 'ly', 'n', 'ny', 'r', 's', 'sz', 'z', 'zs'];
const DIGRAPHS = ['sz', 'zs', 'cs', 'gy', 'ly', 'ny', 'ty', 'dz'];

/** The vowel harmony of a word: its last back/front-rounded/front vowel; null when it has only i, í. */
function harmonyOf(text: string): Harmony {
  const chars = [...text];
  for (let i = chars.length - 1; i >= 0; i--) {
    const c = chars[i];
    if (BACK.has(c)) return 'b';
    if (ROUNDED.has(c)) return 'r';
    if (c === 'e' || c === 'é') return 'f';
  }
  return null;
}

/** Can a suffix of this harmony follow the text? Lenient for mixed words (sofőr, nüansz). */
function harmonyFits(text: string, h: Harmony): boolean {
  if (h === null) return true;
  const own = harmonyOf(text);
  if (own === null) return true;
  if (h === 'b') return own === 'b' || [...text].some((c) => BACK.has(c));
  if (h === 'f') return own === 'f' || own === 'r';
  return own === 'r';
}

/** The sound rule: linking-vowel variants after consonants, bare ones after vowels. */
function soundFits(stem: string, sound: Sound, text: string): boolean {
  if (!stem) return false;
  const vowel = VOWELS.has(stem.at(-1)!);
  if (sound === 'V') return vowel || (text === 't' && BARE_T.some((c) => stem.endsWith(c)));
  if (sound === 'C') return !vowel;
  return true;
}

// ----------------------------------------------------------------------------- scoring

const UNRANKED = 200_000;
const EXTRA_WORD = 3;
const RULE_SUFFIX = 1.5;
const ONE_LETTER = 0.5;
const SHORT_WORD = 2.5;
const PREVERB = 1;
const BARE_SINGULAR = 0.5;
const VOWEL_DROP = 0.5;
const QUESTION = 0.5;
/** Per letter the dictionary writes with an accent where none was typed (korszak: kor, not kör). */
const ACCENT_GUESS = 0.7;
/** The derivational suffixes a name takes (budapesti, Kovácsék). */
const NAME_SUFFIXES = new Set(['-i', '-ék', '-né', '-s', '-beli', '-ista', '-izmus', '-ka']);
const UNKNOWN_SCORE = -12;
/** Spellings Hungarian words don't have: a name or foreign word (yorkban, shawra). */
const FOREIGN = /[qwx]|(?<![glnt])y|ck|th|ph|sh|ee|oo|ou|ea|aa/;
/** Compounds scoring below this are coincidences (istálló = is + tál + ló), not analyses. */
const MIN_COMPOUND_SCORE = -15;
const MAX_WORDS = 3;
const MAX_RULES = 5;
const MAX_STATES = 20_000;
const MAX_RESULTS = 10;
/** 2-letter words count as parts of a compound only when this common (frequency rank). */
const SHORT_PART_RANK = 3000;

function wordScore(info: LemmaInfo | undefined, text: string): number {
  const rank = info?.rank || UNRANKED;
  return -Math.log10(rank) - ([...text].length <= 2 ? SHORT_WORD : 0);
}

const CLASS: Record<string, WordClass> = { noun: 'N', adj: 'N', num: 'N', pron: 'N', name: 'N', verb: 'V', adv: 'O', postp: 'O' };
/** Entries that are never a piece of a word. */
const NOT_WORDS = new Set(['character', 'suffix', 'prefix', 'infix', 'interfix', 'phrase', 'proverb', 'punct', 'symbol', 'intj', 'abbrev', 'particle', 'det', 'article', 'conj']);
const CASE_TAGS = new Set(SUFFIXES.filter((s) => s.slot === 5).map((s) => s.label));
const VERB_TAGS = new Set(['infinitive', 'first-person', 'second-person', 'third-person', 'indicative', 'conditional', 'subjunctive', 'imperative']);
/** Nouns made from verbs, which take preverbs too (megemlékezés). */
const DEVERBAL = /(?:ás|és|ó|ő|andó|endő|ható|hető|hatatlan|hetetlen|atlan|etlen|otlan|tlan|tlen)$/;

/** How far out a table form already is: suffixes of a higher slot may still follow it. 9: a finished verb form. */
export function tagSlot(tags: string[]): number {
  if (!tags.length || tags.every((t) => t === 'nominative' || t === 'singular' || t === 'canonical')) return 0;
  if (tags.some((t) => CASE_TAGS.has(t))) return 5;
  if (tags.includes('possessive') || tags.includes('plural')) return 3;
  if (tags.includes('comparative') || tags.includes('superlative')) return 2;
  if (tags.includes('participle') || tags.includes('noun-from-verb')) return 1;
  if (tags.some((t) => VERB_TAGS.has(t)) || tags.includes('past') || tags.includes('present')) return 9;
  return 0;
}

// ----------------------------------------------------------------------------- the search

interface Step {
  suffix: Suffix;
  /** Where the suffix starts and ends in the word. */
  start: number;
  end: number;
  /** The consonant a -val/-vá was assimilated to (házzal: z), else ''. */
  assimilated: string;
}

interface State {
  /** The rest of the word still to explain (folded), which may differ from the word after assimilation. */
  stem: string;
  /** Where the stem starts in the word (after a preverb). */
  offset: number;
  steps: Step[];
  slot: number;
  need: WordClass | null;
  /** A preverb taken off the front, and what the stem had to be at that point. */
  prefix?: Piece;
  prefixNeed?: WordClass | null;
}

interface Found {
  pieces: Piece[];
  score: number;
  tables: boolean;
}

export class Analyser {
  private rows = new Map<string, Promise<FormRow[]>>();

  constructor(private src: MorphSource) {}

  private lookup(folded: string): Promise<FormRow[]> {
    let p = this.rows.get(folded);
    if (!p) {
      p = this.src.forms(folded);
      this.rows.set(folded, p);
    }
    return p;
  }

  /**
   * Every analysis of the word, best first (at most 10). Empty when nothing explains it. Analyses
   * whose only piece is a dictionary form (alternative spellings, homographs) are left out: those
   * are ordinary search results.
   */
  async analyse(word: string, opts: AnalyseOptions = {}): Promise<Analysis[]> {
    // The question particle: tudod-e = tudod + -e ("do you know…?"); the form itself counts here.
    const question = word.trim().match(/^(\p{L}{2,})-e$/u);
    if (question) {
      const base = question[1];
      const particle: Piece = { kind: 'suffix', text: 'e', label: 'question -e', hint: 'whether …?', entry: '-e', tags: [], slot: 10 };
      const own = (await this.lookup(fold(base))).filter(([f, id]) => f.toLowerCase() === base.toLowerCase() && this.src.info(id) && !NOT_WORDS.has(this.src.info(id)!.pos));
      const direct: Analysis[] = own.map(([f, id, tag]) => ({ pieces: [{ kind: 'word', text: f, lemmaId: id, tag }], score: round(wordScore(this.src.info(id), f)), source: tag ? 'tables' : 'rules' }));
      const inner = direct.length ? [] : await this.analyse(base, opts);
      return [...direct, ...inner].map((a) => ({ ...a, pieces: [...a.pieces, particle], score: round(a.score - QUESTION) })).slice(0, MAX_RESULTS);
    }
    const typed = normaliseText(word.normalize('NFC').trim());
    const original = typed.toLowerCase();
    const folded = fold(original);
    if (!folded || [...folded].length !== [...original].length || !/^\p{L}+$/u.test(folded)) return [];
    // A capital suggests a name: Vegasban is more likely Vegas + -ban than vég + ás + bán.
    const name = typed[0] !== typed[0].toLowerCase() && opts.lemmaId === undefined;
    if (opts.strictAccents) return new Run(this, this.src, original, folded, opts, 'exact', name).go();
    if (original === folded) return new Run(this, this.src, original, folded, opts, 'none', name).go();
    const found = await new Run(this, this.src, original, folded, opts, 'exact', name).go();
    // Accents typed for some letters only (magyarorám): the typed ones must match, the rest may be anything.
    return found.length ? found : new Run(this, this.src, original, folded, opts, 'hint', name).go();
  }

  /** @internal */
  get(folded: string): Promise<FormRow[]> {
    return this.lookup(folded);
  }
}

/** Subtitle-style broken accents: kitûnõ → kitűnő. */
function normaliseText(s: string): string {
  return s.replace(/û/g, 'ű').replace(/[õô]/g, 'ő').replace(/ũ/g, 'ű');
}

class Run {
  private memo = new Map<string, Promise<Found[]>>();
  /** exact: spelled as typed; hint: the accents typed must match, other letters may take one; none: any accents. */
  private accents: boolean;
  private hasAccents: boolean;
  private chars: string[];

  constructor(
    private analyser: Analyser,
    private src: MorphSource,
    private original: string,
    private folded: string,
    private opts: AnalyseOptions,
    mode: 'exact' | 'hint' | 'none',
    private name: boolean,
  ) {
    this.accents = mode === 'exact';
    this.hasAccents = mode !== 'none';
    this.chars = [...original];
  }

  /** The word as typed between two positions. */
  private typed(start: number, end: number): string {
    return this.chars.slice(start, end).join('');
  }

  private info(id: number): LemmaInfo | undefined {
    return this.src.info(id);
  }

  /**
   * Does a dictionary spelling fit the accents typed at `start`? Letters the analysis changed (the
   * doubled consonant of busszal) are not compared; a final a/e may be written á/é (almát → alma).
   */
  private accentsFit(form: string, start: number): boolean {
    if (!this.hasAccents) return true;
    const f = [...form.toLowerCase()];
    for (let i = 0; i < f.length; i++) {
      const at = start + i;
      if (at >= this.chars.length || fold(f[i]) !== fold(this.chars[at])) continue;
      if (f[i] === this.chars[at]) continue;
      // As a hint: only the accents typed must match (magyarorám: o may be ó).
      if (!this.accents && fold(this.chars[at]) === this.chars[at]) continue;
      const lengthened = i === f.length - 1 && ((f[i] === 'a' && this.chars[at] === 'á') || (f[i] === 'e' && this.chars[at] === 'é'));
      if (!lengthened) return false;
    }
    return true;
  }

  /** How many letters of a dictionary spelling carry accents that weren't typed (scored down a little). */
  private accentGuesses(form: string, start: number): number {
    if (this.accents) return 0;
    const f = [...form.toLowerCase()];
    let n = 0;
    for (let i = 0; i < f.length; i++) {
      const c = this.chars[start + i];
      if (c !== undefined && fold(f[i]) === c && f[i] !== c) n++;
    }
    return n;
  }

  /** Rows for a piece of the word that fit the typed accents and are words at all. */
  private async rowsFor(folded: string, start: number, trim = 0): Promise<FormRow[]> {
    const rows = await this.analyser.get(folded);
    return rows.filter(([form, id]) => {
      const info = this.info(id);
      if (!info || NOT_WORDS.has(info.pos)) return false;
      if (this.opts.lemmaId !== undefined && id !== this.opts.lemmaId) return false;
      return this.accentsFit(trim ? [...form].slice(0, -trim).join('') : form, start);
    });
  }

  /** How a word piece is shown: as the dictionary spells it (alma, not the almá- of almát). */
  private pieceText(form: string): string {
    return form;
  }

  async go(): Promise<Analysis[]> {
    const results: { score: number; pieces: Piece[]; source: Analysis['source'] }[] = [];
    let frontier: State[] = [{ stem: this.folded, offset: 0, steps: [], slot: 99, need: null }];
    const seen = new Set<string>();
    const maxWords = this.opts.maxWords ?? MAX_WORDS;
    for (let depth = 0; depth <= MAX_RULES && frontier.length; depth++) {
      frontier = [...frontier, ...frontier.flatMap((st) => this.takePreverb(st))];
      for (const st of frontier) {
        const explained = await this.explain(st.stem, st.offset, st.need, st.slot, maxWords, st.steps.length > 0, false, st.steps[0]?.suffix.folded[0] ?? '');
        for (const f of explained) {
          // Just a dictionary form: an ordinary search result, not an analysis.
          if (!st.steps.length && !st.prefix && f.pieces.length === 1) continue;
          if (st.prefix && !this.prefixFits(st, f)) continue;
          // Names take only a few derivational suffixes (budapesti, not Szanda + -l).
          const inner = st.steps[0]?.suffix;
          const last = f.pieces.at(-1)!;
          if (inner?.slot === 2 && last.kind === 'word' && this.info(last.lemmaId!)?.pos === 'name' && !NAME_SUFFIXES.has(inner.label)) continue;
          const pieces = this.finish(st.prefix ? [st.prefix, ...f.pieces] : f.pieces, st.steps);
          if (!pieces) continue;
          const rules = st.steps.length * RULE_SUFFIX + st.steps.filter((x) => [...x.suffix.text].length === 1 && x.suffix.label !== '-i').length * ONE_LETTER;
          const score = f.score - rules - (st.prefix ? PREVERB : 0);
          if (f.pieces.length > 1 && score < MIN_COMPOUND_SCORE) continue;
          results.push({ score, pieces, source: f.tables ? 'tables' : 'rules' });
        }
      }
      if (depth === MAX_RULES) break;
      const next: State[] = [];
      for (const st of frontier) {
        for (const s of SUFFIXES) {
          if (s.slot > st.slot || (s.slot === st.slot && s.slot !== 2)) continue;
          if (st.need && s.to !== st.need) continue;
          if (s.inner && !st.steps.length) continue;
          for (const cand of this.strip(st, s)) {
            const key = `${cand.stem}|${cand.offset}|${s.slot}|${s.from}|${s.label}|${cand.steps.length}|${cand.prefix?.text ?? ''}`;
            if (seen.has(key)) continue;
            seen.add(key);
            next.push(cand);
          }
        }
        if (seen.size > MAX_STATES) break;
      }
      frontier = next;
    }

    const unknown = this.opts.lemmaId === undefined && maxWords > 1 && (!results.length || this.name) ? this.unknownWord() : [];
    // After a capital, the name reading goes first; longer endings first among names.
    if (this.name && results.length) {
      const top = Math.max(...results.map((r) => r.score));
      for (const u of unknown) u.score = top + 0.001 + (u.score - UNKNOWN_SCORE);
    }
    results.push(...unknown);

    // One row per way of splitting; homographs (two entries spelled pár) keep the more common one.
    const best = new Map<string, { score: number; pieces: Piece[]; source: Analysis['source'] }>();
    for (const r of results) {
      const key = r.pieces.map((p) => `${p.kind}:${p.text}:${p.label ?? ''}`).join('+');
      const old = best.get(key);
      if (!old || old.score < r.score) best.set(key, r);
    }
    return [...best.values()]
      .sort((a, b) => b.score - a.score || a.pieces.length - b.pieces.length)
      .slice(0, MAX_RESULTS)
      .map((r) => ({ pieces: r.pieces, score: round(r.score), source: r.source }));
  }

  /** The state with a preverb taken off the front of its stem (megláttam → meg- + láttam), if any. */
  private takePreverb(st: State): State[] {
    if (st.prefix || st.offset || st.need === 'O' || st.need === 'F') return [];
    const out: State[] = [];
    for (const [pf, p, hint] of PREVERB_FOLDED) {
      const n = [...pf].length;
      if (!st.stem.startsWith(pf) || [...st.stem].length - n < 2) continue;
      if (!this.spellingFits(p, this.typed(0, n))) continue;
      out.push({
        ...st,
        stem: [...st.stem].slice(n).join(''),
        offset: n,
        prefix: { kind: 'prefix', text: p, label: `${p}-`, hint: `verbal prefix: ${hint}`, entry: PREVERB_AS_ADVERB.has(p) ? p : `${p}-` },
        prefixNeed: st.need,
      });
    }
    if (st.stem.startsWith('leg') && [...st.stem].length > 4 && this.spellingFits('leg', this.typed(0, 3)) && st.need !== 'V') {
      out.push({ ...st, stem: [...st.stem].slice(3).join(''), offset: 3, prefix: SUPERLATIVE, prefixNeed: st.need });
    }
    return out;
  }

  /**
   * Preverbs go on verbs, and on nouns and adjectives made from verbs (megemlékezés, kiszolgáló),
   * not on other words (be + szél).
   */
  private prefixFits(st: State, f: Found): boolean {
    if (f.pieces.length !== 1) return false;
    if (st.prefix === SUPERLATIVE) {
      const w = f.pieces[0];
      return st.steps.some((x) => x.suffix.label === '-abb') || (this.src.tags[w.tag ?? 0] ?? []).includes('comparative');
    }
    if (st.steps.some((x) => x.suffix.from === 'V' || x.suffix.to === 'V')) return true;
    const w = f.pieces[0];
    const cls = this.formClass(w.lemmaId!, w.tag ?? 0);
    if (cls === 'V' || cls === 'F' || cls === 'O') return st.prefixNeed !== 'N' || cls !== 'F';
    return cls === 'N' && (DEVERBAL.test(w.text) || this.formClass(w.lemmaId!, 0) === 'V');
  }

  /** The word class of a table form: verbal nouns and participles of verbs work as nouns. */
  private formClass(id: number, tag: number): WordClass | undefined {
    const cls = CLASS[this.info(id)?.pos ?? ''];
    if (!tag) return cls;
    const tags = this.src.tags[tag] ?? [];
    if (tags.includes('adverbial')) return 'O';
    if (tags.includes('noun-from-verb') || tags.includes('participle')) return 'N';
    if (tagSlot(tags) === 9) return 'F';
    return cls;
  }

  /** States left after taking suffix `s` off the end of the state's stem. */
  private strip(st: State, s: Suffix): State[] {
    const out: State[] = [];
    const stem = [...st.stem];
    const n = [...s.folded].length;
    const push = (base: string[], assimilated: string) => {
      if (base.length < 2) return;
      const b = base.join('');
      if (!assimilated && !soundFits(b, s.sound, s.folded)) return;
      out.push({
        ...st,
        stem: b,
        steps: [{ suffix: s, start: st.offset + base.length, end: st.offset + base.length + n, assimilated }, ...st.steps],
        slot: s.slot,
        need: s.from,
      });
    };
    if (st.stem.endsWith(s.folded)) push(stem.slice(0, stem.length - n), '');
    // házzal = ház + -val, busszal = busz + -val: the v becomes a copy of the stem's last consonant.
    if ((s.label === 'instrumental' || s.label === 'translative') && st.stem.endsWith(s.folded.slice(1))) {
      const rest = stem.slice(0, stem.length - (n - 1));
      const r = rest.join('');
      const digraph = DIGRAPHS.find((d) => r.endsWith(d[0] + d));
      if (digraph) push([...r.slice(0, -digraph.length - 1) + digraph], digraph);
      else if (rest.length >= 3 && rest.at(-1) === rest.at(-2) && !VOWELS.has(rest.at(-1)!)) push(rest.slice(0, -1), rest.at(-1)!);
    }
    return out;
  }

  /**
   * Ways the stem (starting at `start` in the word) is [preverb] WORD* WORD, the last word of class
   * `need` with a table slot below `maxSlot`. `suffixed`: suffixes follow. `part`: one word of a
   * compound after the first (must be a real word, not a name or abbreviation).
   */
  private explain(stem: string, start: number, need: WordClass | null, maxSlot: number, words: number, suffixed: boolean, part: boolean, next = ''): Promise<Found[]> {
    const key = `${stem}|${start}|${need}|${maxSlot}|${words}|${suffixed}|${part}|${next}`;
    let p = this.memo.get(key);
    if (!p) {
      p = this.explainUncached(stem, start, need, maxSlot, words, suffixed, part, next);
      this.memo.set(key, p);
    }
    return p;
  }

  /** `next`: the first letter of the suffix that follows, if any. */
  private async explainUncached(stem: string, start: number, need: WordClass | null, maxSlot: number, words: number, suffixed: boolean, part: boolean, next: string): Promise<Found[]> {
    const out: Found[] = [];
    const chars = [...stem];
    const len = chars.length;
    const restrict = this.opts.lemmaId !== undefined;

    const single = async (rows: FormRow[], ik: boolean) => {
      for (const [form, id, tag] of rows) {
        const info = this.info(id)!;
        const cls = this.formClass(id, tag);
        if (!cls || (need && cls !== need)) continue;
        if (ik && (info.pos !== 'verb' || tag !== 0)) continue;
        if (restrict && tag !== 0) continue;
        const tags = this.src.tags[tag] ?? [];
        const slot = tag ? tagSlot(tags) : 0;
        if (slot === 9 && maxSlot < 99) continue;
        if (slot && slot >= maxSlot) continue;
        const text = this.pieceText(ik ? form.slice(0, -2) : form);
        if (part && !this.partOk(info, text)) continue;
        const bareSingular = tags.length === 1 && tags[0] === 'singular' ? BARE_SINGULAR : 0;
        if (ik) {
          out.push({ pieces: [{ kind: 'word', text, base: form, lemmaId: id, tag }], score: wordScore(info, text) - this.accentGuesses(text, start) * ACCENT_GUESS, tables: false });
          continue;
        }
        const guess = this.accentGuesses(text, start) * ACCENT_GUESS;
        out.push({ pieces: [{ kind: 'word', text, lemmaId: id, tag }], score: wordScore(info, text) - bareSingular - guess, tables: tag !== 0 });
      }
    };
    await single(await this.rowsFor(stem, start), false);
    // eszik → esz-: verbs ending in -ik drop it before endings (ettem is in the table; eszel isn't).
    if (need === 'V' && suffixed) await single(await this.rowsFor(stem + 'ik', start, 2), true);
    // figyelm-es = figyelem + -es, pótl-ás = pótol + -ás: some words drop their last vowel before a vowel.
    if (suffixed && next && VOWELS.has(next) && len >= 3 && !VOWELS.has(chars[len - 1]) && !VOWELS.has(chars[len - 2])) {
      for (const v of 'oeau') {
        const full = chars.slice(0, -1).join('') + v + chars[len - 1];
        for (const [form, id, tag] of await this.analyser.get(full)) {
          const info = this.info(id);
          if (!info || tag !== 0 || NOT_WORDS.has(info.pos) || (this.opts.lemmaId !== undefined && id !== this.opts.lemmaId)) continue;
          const cls = CLASS[info.pos];
          if (!cls || (need && cls !== need) || !this.accentsFit([...form].slice(0, len - 1).join(''), start)) continue;
          if (part && !this.partOk(info, form)) continue;
          out.push({ pieces: [{ kind: 'word', text: chars.join(''), base: form, lemmaId: id, tag: 0 }], score: wordScore(info, form) - VOWEL_DROP, tables: false });
        }
      }
    }

    if (words > 1) {
      for (let j = 2; j <= len - 2; j++) {
        const head = chars.slice(0, j).join('');
        if (PREVERB_SET.has(head)) continue; // meg-, el-, be- are preverbs, not words of a compound
        const rows = (await this.rowsFor(head, start)).filter(([f, id, tag]) => tag === 0 && CLASS[this.info(id)!.pos] && this.partOk(this.info(id)!, f));
        if (!rows.length) continue;
        const [f, id] = rows.reduce((a, b) => (wordScore(this.info(b[1]), b[0]) > wordScore(this.info(a[1]), a[0]) ? b : a));
        const text = this.pieceText(f);
        const headScore = wordScore(this.info(id), text) - EXTRA_WORD - this.accentGuesses(text, start) * ACCENT_GUESS;
        const headClass = CLASS[this.info(id)!.pos];
        for (const r of await this.explain(chars.slice(j).join(''), start + j, need, maxSlot, words - 1, suffixed, true, next)) {
          // A finished verb form only after adverbs (távol + marad), not after nouns (bal + ett).
          const last = r.pieces.at(-1)!;
          if (last.tag && tagSlot(this.src.tags[last.tag] ?? []) === 9 && headClass !== 'O') continue;
          out.push({ pieces: [{ kind: 'word', text, lemmaId: id, tag: 0 }, ...r.pieces], score: r.score + headScore, tables: r.tables });
        }
      }
    }

    return out;
  }

  /**
   * Can this entry be one word of a compound? Not names, abbreviations and the like (noPart), nor
   * pronouns and short adverbs (te + kér, ma + dám), and 2-letter words only when common.
   */
  private partOk(info: LemmaInfo, text: string): boolean {
    const length = [...text].length;
    if (info.noPart) return false;
    if (info.pos === 'pron' && fold(text) !== 'on') return false; // ön- (self) is the exception: önkiszolgáló
    if (info.pos === 'adv' && length <= 2) return false;
    if (length <= 2 && !(info.rank && info.rank <= SHORT_PART_RANK)) return false;
    return true;
  }

  /**
   * Turn the word pieces and suffix steps into pieces, choosing each suffix's spelling by vowel
   * harmony with what comes before it (and as typed, when accents were typed). Null when no
   * spelling fits.
   */
  private finish(words: Piece[], steps: Step[]): Piece[] | null {
    const out = [...words];
    let sofar = words.filter((p) => p.kind === 'word').map((p) => p.text).join('');
    for (const step of steps) {
      const typed = this.typed(step.start, step.end);
      // alma + -ban is written almában: with accents typed exactly, the stem's last vowel must agree.
      if (this.accents && !step.assimilated && /[ae]$/.test(sofar)) {
        const before = this.chars[step.start - 1];
        if (before && fold(before) === before && step.suffix.lengthens && /[ae]/.test(before)) return null;
        if (before && fold(before) !== before && !step.suffix.lengthens && /[áé]/.test(before) && !/[áé]$/.test(sofar)) return null;
      }
      const options = SUFFIXES.filter((s) => s.folded === step.suffix.folded && s.label === step.suffix.label && s.slot === step.suffix.slot);
      const fits = options.filter((s) => harmonyFits(sofar, s.harmony) && (step.assimilated || this.spellingFits(s.text, typed)));
      if (!fits.length) return null;
      const s = fits[0];
      const text = step.assimilated ? step.assimilated + s.text.slice(1) : s.text;
      out.push({ kind: 'suffix', text, label: s.label, hint: s.hint, entry: s.entry, tags: s.tags, slot: s.slot });
      sofar += text;
    }
    return out;
  }

  /** Does a suffix spelling fit what was typed (exactly, or just the typed accents when they are a hint)? */
  private spellingFits(text: string, typed: string): boolean {
    if (!this.hasAccents) return true;
    if (this.accents) return text === typed;
    const a = [...text];
    const b = [...typed];
    return a.length === b.length && a.every((c, i) => c === b[i] || fold(b[i]) === b[i]);
  }

  /** Last resort: an unknown word (a name, a foreign word) with a case ending: Vegasban = Vegas + -ban. */
  private unknownWord(): { score: number; pieces: Piece[]; source: Analysis['source'] }[] {
    const out: { score: number; pieces: Piece[]; source: Analysis['source'] }[] = [];
    const n = this.chars.length;
    for (const s of SUFFIXES) {
      if (!(s.slot === 5 || s.label === '-ék') || [...s.text].length < 2) continue;
      if (!this.folded.endsWith(s.folded)) continue;
      const len = n - [...s.folded].length;
      if (len < 3) continue;
      const stem = this.typed(0, len);
      const typed = this.typed(len, n);
      if (!this.spellingFits(s.text, typed)) continue;
      if (!soundFits(fold(stem), s.sound, s.folded) || !harmonyFits(stem, s.harmony)) continue;
      // Short endings (-ra, -on) end too many ordinary words; take them only after a name or foreign word.
      if (!this.name && [...s.text].length < 3 && !FOREIGN.test(fold(stem))) continue;
      out.push({
        score: UNKNOWN_SCORE + [...s.text].length / 10,
        pieces: [{ kind: 'unknown', text: stem }, { kind: 'suffix', text: s.text, label: s.label, hint: s.hint, entry: s.entry, tags: s.tags, slot: s.slot }],
        source: 'unknown',
      });
    }
    return out;
  }
}

function round(x: number): number {
  return Math.round(x * 1000) / 1000;
}

// ----------------------------------------------------------------------------- helpers for callers

/** The tags an analysis adds up to: the table form's own plus each suffix's (for rendering English). */
export function analysisTags(a: Analysis, tagSets: string[][]): string[] {
  const words = a.pieces.filter((p) => p.kind === 'word');
  const own = words.length ? (tagSets[words.at(-1)!.tag ?? 0] ?? []) : [];
  return [...own, ...a.pieces.flatMap((p) => p.tags ?? [])];
}

/** The number of suffixes and prefixes found by rule (not from an inflection table). */
export function ruleSteps(a: Analysis): number {
  return a.pieces.filter((p) => p.kind === 'suffix' || p.kind === 'prefix').length;
}

/** Word pieces of an analysis. */
export function wordPieces(a: Analysis): Piece[] {
  return a.pieces.filter((p) => p.kind === 'word');
}
