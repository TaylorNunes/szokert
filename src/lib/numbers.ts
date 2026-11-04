/**
 * Numbers: reads number words (ezerszázhatvan, kétezer-tizenhat, huszonkettedik; accents optional)
 * and digits (1160, 1 160, 5. for "5th", 1160-ban), and writes them out in Hungarian and English.
 * Numbers.kt in android/core is a line-for-line port; scripts/fixtures/number_cases.json checks both.
 */
import { fold } from './fold';

export interface NumberPart {
  /** The Hungarian word for this place value: ezer, kilencszáz, nyolcvanegy. */
  text: string;
  value: number;
}

export interface NumberCard {
  value: number;
  ordinal: boolean;
  /** Typed as digits (1160) rather than words. */
  fromDigits: boolean;
  /** 1 160 (Hungarian groups digits with spaces). */
  digits: string;
  /** ezerszázhatvan */
  hungarian: string;
  /** ezerszázhatvanadik */
  hungarianOrdinal: string;
  /** one thousand one hundred sixty */
  english: string;
  /** one thousand one hundred sixtieth */
  englishOrdinal: string;
  /** By place value: ezer 1000 + száz 100 + hatvan 60. */
  parts: NumberPart[];
  /** An ending after the number (ezerszázhatvan|ban, 1160-|ban), folded; explained by the word analyser. */
  ending?: string;
  /** The number's last word (hatvan), then its last group (ezerszázhatvan): to look an ending up with. */
  lastWords: string[];
}

export const MAX_NUMBER = 999_999_999_999;
const MAX_ENDING = 8;

// ----------------------------------------------------------------------------- writing

const UNITS = ['', 'egy', 'kettő', 'három', 'négy', 'öt', 'hat', 'hét', 'nyolc', 'kilenc'];
/** Before száz, ezer, millió and at the end of a compound multiplier: két (kétszáz), not kettő. */
const UNITS_BEFORE = ['', 'egy', 'két', 'három', 'négy', 'öt', 'hat', 'hét', 'nyolc', 'kilenc'];
const TENS = ['', 'tíz', 'húsz', 'harminc', 'negyven', 'ötven', 'hatvan', 'hetven', 'nyolcvan', 'kilencven'];
/** Tens before a unit: tizenegy, huszonegy, harmincegy. */
const TENS_BEFORE = ['', 'tizen', 'huszon', 'harminc', 'negyven', 'ötven', 'hatvan', 'hetven', 'nyolcvan', 'kilencven'];
const SCALES: [number, string][] = [[1e9, 'milliárd'], [1e6, 'millió'], [1e3, 'ezer']];

/** The words of 1–999, as separate pieces: [kilenc, száz, nyolcvan, egy]. `before`: két, not kettő, at the end. */
function groupWords(n: number, before: boolean): string[] {
  const out: string[] = [];
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const u = n % 10;
  if (h) {
    if (h > 1) out.push(UNITS_BEFORE[h]);
    out.push('száz');
  }
  if (t) out.push(u ? TENS_BEFORE[t] : TENS[t]);
  if (u) out.push((before ? UNITS_BEFORE : UNITS)[u]);
  return out;
}

/** The Hungarian spelling as pieces per group: [[ezer], [kilenc, száz, nyolcvan, egy]]. */
function hungarianGroups(n: number): string[][] {
  if (n === 0) return [['nulla']];
  const groups: string[][] = [];
  let rest = n;
  for (const [scale, word] of SCALES) {
    const g = Math.floor(rest / scale);
    rest %= scale;
    if (!g) continue;
    // ezer, not egyezer (but egymillió, egymilliárd).
    groups.push(g === 1 && scale === 1e3 ? [word] : [...groupWords(g, true), word]);
  }
  if (rest) groups.push(groupWords(rest, false));
  return groups;
}

/** Over 2000, groups of three digits are joined with hyphens when more follow: kétezer-tizenhat. */
function joinGroups(groups: string[][], n: number): string {
  return groups.map((g) => g.join('')).join(n > 2000 ? '-' : '');
}

export function hungarianNumber(n: number): string {
  return joinGroups(hungarianGroups(n), n);
}

/** The ordinal form of a number's last word: hatvan → hatvanadik, kettő → kettedik (második alone). */
const ORDINAL_LAST: Record<string, string> = {
  nulla: 'nulladik', egy: 'egyedik', kettő: 'kettedik', két: 'kettedik', három: 'harmadik', négy: 'negyedik', öt: 'ötödik',
  hat: 'hatodik', hét: 'hetedik', nyolc: 'nyolcadik', kilenc: 'kilencedik', tíz: 'tizedik', húsz: 'huszadik',
  harminc: 'harmincadik', negyven: 'negyvenedik', ötven: 'ötvenedik', hatvan: 'hatvanadik', hetven: 'hetvenedik',
  nyolcvan: 'nyolcvanadik', kilencven: 'kilencvenedik', száz: 'századik', ezer: 'ezredik', millió: 'milliomodik',
  milliárd: 'milliárdodik',
};

export function hungarianOrdinal(n: number): string {
  if (n === 1) return 'első';
  if (n === 2) return 'második';
  const groups = hungarianGroups(n);
  const last = groups.at(-1)!;
  last[last.length - 1] = ORDINAL_LAST[last.at(-1)!];
  return joinGroups(groups, n);
}

const EN_UNITS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const EN_SCALES: [number, string][] = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];

function englishGroup(n: number): string[] {
  const out: string[] = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h) out.push(EN_UNITS[h], 'hundred');
  if (r >= 20) out.push(EN_TENS[Math.floor(r / 10)] + (r % 10 ? '-' + EN_UNITS[r % 10] : ''));
  else if (r) out.push(EN_UNITS[r]);
  return out;
}

export function englishNumber(n: number): string {
  if (n === 0) return 'zero';
  const out: string[] = [];
  let rest = n;
  for (const [scale, word] of EN_SCALES) {
    const g = Math.floor(rest / scale);
    rest %= scale;
    if (g) out.push(...englishGroup(g), word);
  }
  out.push(...englishGroup(rest));
  return out.join(' ');
}

const EN_ORDINAL: Record<string, string> = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };

export function englishOrdinal(n: number): string {
  const words = englishNumber(n);
  return words.replace(/[a-z]+$/, (w) => EN_ORDINAL[w] ?? (w.endsWith('y') ? w.slice(0, -1) + 'ieth' : w + 'th'));
}

function digitGroups(n: number): string {
  // Hungarian groups digits by three with a space from five digits up (1160, 12 500).
  const s = String(n);
  return s.length <= 4 ? s : s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** The parts by place value: 1981 → ezer 1000, kilencszáz 900, nyolcvanegy 81. */
export function numberParts(n: number): NumberPart[] {
  if (n === 0) return [{ text: 'nulla', value: 0 }];
  const parts: NumberPart[] = [];
  let rest = n;
  for (const [scale, word] of SCALES) {
    const g = Math.floor(rest / scale);
    rest %= scale;
    if (g) parts.push({ text: g === 1 && scale === 1e3 ? word : groupWords(g, true).join('') + word, value: g * scale });
  }
  const h = Math.floor(rest / 100);
  if (h) parts.push({ text: groupWords(h * 100, false).join(''), value: h * 100 });
  if (rest % 100) parts.push({ text: groupWords(rest % 100, false).join(''), value: rest % 100 });
  return parts;
}

// ----------------------------------------------------------------------------- reading

type Kind = 'unit' | 'teen' | 'ten' | 'hundred' | 'scale' | 'zero';
interface Token {
  folded: string;
  value: number;
  kind: Kind;
  /** tizen-, huszon-: a unit must follow. tíz, húsz: none may. */
  needsUnit?: boolean;
  ordinal?: boolean;
  /** első, második: only on their own. */
  alone?: boolean;
}

const TOKENS: Token[] = [];
const tok = (word: string, value: number, kind: Kind, extra: Partial<Token> = {}) => TOKENS.push({ folded: fold(word), value, kind, ...extra });
tok('nulla', 0, 'zero');
tok('nulladik', 0, 'zero', { ordinal: true });
UNITS.forEach((w, i) => i && tok(w, i, 'unit'));
tok('két', 2, 'unit');
tok('első', 1, 'unit', { ordinal: true, alone: true });
tok('második', 2, 'unit', { ordinal: true, alone: true });
for (const [w, ord] of Object.entries(ORDINAL_LAST)) {
  const value = { egy: 1, kettő: 2, két: 2, három: 3, négy: 4, öt: 5, hat: 6, hét: 7, nyolc: 8, kilenc: 9 }[w];
  if (value) tok(ord, value, 'unit', { ordinal: true });
}
tok('tizen', 10, 'teen', { needsUnit: true });
tok('huszon', 20, 'teen', { needsUnit: true });
tok('tíz', 10, 'ten');
tok('tizedik', 10, 'ten', { ordinal: true });
tok('húsz', 20, 'ten');
tok('huszadik', 20, 'ten', { ordinal: true });
TENS.forEach((w, i) => {
  if (i >= 3) {
    tok(w, i * 10, 'ten');
    tok(ORDINAL_LAST[w], i * 10, 'ten', { ordinal: true });
  }
});
tok('száz', 100, 'hundred');
tok('századik', 100, 'hundred', { ordinal: true });
for (const [scale, word] of SCALES) {
  tok(word, scale, 'scale');
  tok(ORDINAL_LAST[word], scale, 'scale', { ordinal: true });
}
const MAX_TOKEN = Math.max(...TOKENS.map((t) => t.folded.length));

/** Value of a token sequence, or null when it isn't a well-formed number. */
function evaluate(tokens: Token[]): number | null {
  if (!tokens.length) return null;
  if (tokens.some((t, i) => (t.ordinal && i < tokens.length - 1) || ((t.alone || t.kind === 'zero') && tokens.length > 1))) return null;
  let total = 0;
  let group = 0;
  let lastScale = Infinity;
  // Within a group of three digits: hundreds, then tens, then units, each once and in that order.
  let stage = 0; // 0 nothing, 1 after hundreds, 2 after tens, 3 after units
  let pending = false; // tizen-/huszon- waiting for its unit
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (pending && t.kind !== 'unit') return null;
    switch (t.kind) {
      case 'zero':
        return 0;
      case 'unit':
        if (stage >= 3) return null;
        // kettő only ends a group; két goes before száz/ezer, and also ends a number (huszonkét).
        group += t.value;
        stage = 3;
        pending = false;
        break;
      case 'teen':
      case 'ten':
        if (stage >= 2) return null;
        group += t.value;
        stage = 2;
        pending = !!t.needsUnit;
        break;
      case 'hundred':
        if (stage >= 1 && !(stage === 3 && group < 10)) return null; // kétszáz: a unit may come first
        group = (group || 1) * 100;
        stage = 1;
        break;
      case 'scale': {
        if (t.value >= lastScale) return null;
        total += (group || 1) * t.value;
        lastScale = t.value;
        group = 0;
        stage = 0;
        break;
      }
    }
  }
  if (pending) return null;
  return total + group;
}

/** Every way the folded text splits into number words, longest first. */
function tokenise(s: string, from = 0, acc: Token[] = [], out: Token[][] = []): Token[][] {
  if (from === s.length) {
    out.push(acc);
    return out;
  }
  for (let n = Math.min(MAX_TOKEN, s.length - from); n > 0; n--) {
    const piece = s.slice(from, from + n);
    for (const t of TOKENS) if (t.folded === piece) tokenise(s, from + n, [...acc, t], out);
  }
  return out;
}

/** The number at the start of the folded word: value, tokens, and how much of the word it took. */
function readWords(folded: string): { value: number; tokens: Token[]; length: number } | null {
  for (let end = folded.length; end > 0; end--) {
    if (folded.length - end > MAX_ENDING) break;
    for (const tokens of tokenise(folded.slice(0, end))) {
      const value = evaluate(tokens);
      if (value !== null && value <= MAX_NUMBER) return { value, tokens, length: end };
    }
  }
  return null;
}

function card(value: number, ordinal: boolean, fromDigits: boolean, ending?: string): NumberCard {
  const parts = numberParts(value);
  return {
    value,
    ordinal,
    fromDigits,
    digits: digitGroups(value),
    hungarian: hungarianNumber(value),
    hungarianOrdinal: hungarianOrdinal(value),
    english: englishNumber(value),
    englishOrdinal: englishOrdinal(value),
    parts,
    ...(ending ? { ending } : {}),
    lastWords: lastWords(value, ordinal),
  };
}

/** hatvan, ezerszázhatvan for 1160; hatvanadik, ezerszázhatvanadik for 1160th. */
function lastWords(n: number, ordinal: boolean): string[] {
  const group = (ordinal ? hungarianOrdinal(n) : hungarianNumber(n)).split('-').at(-1)!;
  const tokens = hungarianGroups(n).at(-1)!;
  let last = tokens.at(-1)!;
  if (ordinal) last = n === 1 ? 'első' : n === 2 ? 'második' : ORDINAL_LAST[last];
  // kettő, két: the word is kettő on its own (huszonkettő → kettő + -ben is kettőben).
  return [...new Set([last, group])];
}

/**
 * A number typed as digits (1160, 1 160, 1.160, "5." for 5th, 1160-ban) or as words of at least two
 * parts (ezerszázhatvan, huszonkettedik, ezerszázhatvanban). Single number words (hat, száz) are
 * ordinary searches. Null when the text isn't a number.
 */
export function parseNumber(raw: string): NumberCard | null {
  const text = raw.normalize('NFC').trim();
  const digits = text.match(/^(\d{1,3}(?:[  .]\d{3})+|\d{1,12})(\.)?(?:-(\p{L}{1,8}))?$/u);
  if (digits) {
    const value = Number(digits[1].replace(/[  .]/g, ''));
    if (!Number.isSafeInteger(value) || value > MAX_NUMBER) return null;
    return card(value, !!digits[2], true, digits[3] ? fold(digits[3]) : undefined);
  }
  const folded = fold(text).replace(/-/g, '');
  if (!/^[a-z]+$/.test(folded)) return null;
  const read = readWords(folded);
  if (!read || read.tokens.length < 2) return null;
  const ordinal = !!read.tokens.at(-1)!.ordinal;
  const ending = folded.slice(read.length) || undefined;
  return card(read.value, ordinal, false, ending);
}
