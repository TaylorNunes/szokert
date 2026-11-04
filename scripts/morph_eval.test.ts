/**
 * Measures the word analyser against the built data (public/data); see vitest.morph.config.ts.
 * With MORPH_WORDS set, only prints the analyses of those words.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { getLemma, getLemmaInfo, getManifest, getTags, lookupFolded } from '../src/lib/data';
import { fold, shardChars } from '../src/lib/fold';
import { Analyser, PREVERBS, SUFFIXES, suffixByEntry, type Analysis, type LemmaInfo, type MorphSource } from '../src/lib/morph';
import { partsFor } from '../src/lib/search';
import type { Lemma } from '../src/lib/types';

const ROOT = join(import.meta.dirname, '..');

vi.stubGlobal('fetch', async (url: string) => {
  const path = join(ROOT, 'public', decodeURIComponent(new URL(url, 'http://local/').pathname));
  try {
    return new Response(readFileSync(path), { status: 200 });
  } catch {
    return new Response('not found', { status: 404 });
  }
});

function show(a: Analysis): string {
  return a.pieces.map((p) => (p.kind === 'suffix' ? `-${p.text}(${p.hint})` : p.kind === 'prefix' ? `${p.text}-` : p.kind === 'unknown' ? `?${p.text}` : p.text)).join(' + ') + `  [${a.score}, ${a.source}]`;
}

/** A source that hides some entries, as if the dictionary didn't have them. */
function source(info: LemmaInfo[], tags: string[][], hidden: Set<number> = new Set()): MorphSource & { looked: Set<string> } {
  const looked = new Set<string>();
  return {
    looked,
    tags,
    info: (id) => (hidden.has(id) ? undefined : info[id]),
    forms: async (folded) => {
      looked.add(folded);
      return (await lookupFolded(folded)).filter(([, id]) => !hidden.has(id));
    },
  };
}

function rate(n: number, d: number): string {
  return `${((100 * n) / Math.max(d, 1)).toFixed(1)}%`;
}

/** A small seeded random generator, so every run measures the same words. */
function random(seed: number): () => number {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

function sample<T>(list: T[], n: number, rnd: () => number): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

it('measures the word analyser', async () => {
  const manifest = await getManifest();
  const info = await getLemmaInfo();
  expect(info).not.toBeNull();
  const tags = await getTags();

  const words = process.env.MORPH_WORDS;
  if (words) {
    const analyser = new Analyser(source(info!, tags));
    for (const w of words.split(',')) {
      const found = await analyser.analyse(w.trim());
      console.log(`${w}:\n${found.map((a) => '   ' + show(a)).join('\n') || '   -'}`);
    }
    return;
  }

  // Every entry, to build the test sets from Wiktionary's parts.
  const lemmas: Lemma[] = [];
  for (let n = 0; n < manifest.lemmaShards; n++) {
    const shard: Record<string, Lemma> = JSON.parse(readFileSync(join(ROOT, 'public/data', manifest.version, `lemmas/${n}.json`), 'utf8'));
    for (const [id, l] of Object.entries(shard)) lemmas[Number(id)] = l;
  }
  const idsOf = new Map<string, number[]>();
  lemmas.forEach((l, id) => idsOf.set(l.w, [...(idsOf.get(l.w) ?? []), id]));
  const plain = (w: string) => /^[a-záéíóöőúüű]+$/.test(w);

  const compounds: [string, string[]][] = [];
  const derived: [string, string, string][] = [];
  const roots: string[] = [];
  const seenWord = new Set<string>();
  lemmas.forEach((l) => {
    if (seenWord.has(l.w) || !plain(l.w)) return;
    seenWord.add(l.w);
    const c = l.c;
    if (c && c.every(([p]) => !p.startsWith('-') && !p.endsWith('-'))) compounds.push([l.w, c.map(([p]) => p.toLowerCase())]);
    else if (c && c.length === 2 && !c[0][0].startsWith('-') && c[1][0].startsWith('-') && suffixByEntry(c[1][0]) && c[0][1] >= 0) {
      derived.push([l.w, lemmas[c[0][1]].w, suffixByEntry(c[1][0])!.label]);
    } else if (!c && [...l.w].length >= 5 && ['noun', 'adj', 'verb'].includes(l.pos)) roots.push(l.w);
  });
  const rnd = random(11);
  const cs = sample(compounds, 500, rnd);
  const ds = sample(derived, 500, rnd);
  const rs = sample(roots, 500, rnd);

  const hiding = (w: string) => new Analyser(source(info!, tags, new Set(idsOf.get(w))));
  const words1 = (a: Analysis) => a.pieces.filter((p) => p.kind === 'word');

  let c1 = 0;
  let c3 = 0;
  const compoundMisses: string[] = [];
  const goodScores: number[] = [];
  for (const [w, parts] of cs) {
    const found = await hiding(w).analyse(w);
    const i = found.findIndex((a) => words1(a).map((p) => (p.base ?? p.text).toLowerCase()).join('|') === parts.join('|'));
    if (i === 0) goodScores.push(found[0].score);
    if (i === 0) c1++;
    if (i >= 0 && i < 3) c3++;
    if (i !== 0) compoundMisses.push(`${w} (${parts.join(' + ')}) => ${found[0] ? show(found[0]) : '-'}`);
  }
  let d1 = 0;
  let d3 = 0;
  const derivedMisses: string[] = [];
  for (const [w, base, label] of ds) {
    const found = await hiding(w).analyse(w);
    // Right when the pieces before the expected suffix spell the base (megtart + -ás, or meg- + tart + -ás),
    // or a table form of the base (or of its last part, meg- + tartás) stands for the suffix.
    const right = (a: Analysis) => {
      const i = a.pieces.findIndex((p) => p.kind === 'suffix' && p.label === label);
      const lemmaWord = (p: (typeof a.pieces)[number]) => (p.kind === 'word' && p.tag ? lemmas[p.lemmaId!].w : p.text);
      if (i > 0) return fold(a.pieces.slice(0, i).map((p) => p.base ?? p.text).join('')) === fold(base) || fold(a.pieces.slice(0, i).map((p) => p.text).join('')) === fold(base);
      const w = a.pieces.findIndex((p) => p.kind === 'word' && p.tag);
      return w >= 0 && fold(a.pieces.slice(0, w + 1).map(lemmaWord).join('')) === fold(base);
    };
    const i = found.findIndex(right);
    if (i === 0) d1++;
    if (i >= 0 && i < 3) d3++;
    if (i !== 0) derivedMisses.push(`${w} (${base} + ${label}) => ${found[0] ? show(found[0]) : '-'}`);
  }
  const fakes: string[] = [];
  const fakeScores: number[] = [];
  for (const w of rs) {
    const found = await hiding(w).analyse(w);
    if (found.length) fakes.push(`${w} => ${show(found[0])}`);
    if (found.length) fakeScores.push(found[0].score);
  }
  // What a minimum score would keep: real compounds found first vs made-up breakdowns.
  const sweep = [-8, -9, -10, -11, -12, -13, -14, -15]
    .map((cut) => `${cut}: compounds ${rate(goodScores.filter((x) => x >= cut).length, cs.length)}, made-up ${rate(fakeScores.filter((x) => x >= cut).length, rs.length)}`)
    .join('\n  ');
  // Words with an entry: would the Parts section show a (wrong) breakdown?
  const analyser = new Analyser(source(info!, tags));
  const extra: string[] = [];
  for (const w of rs) {
    const id = idsOf.get(w)![0];
    const parts = await partsFor(w, analyser, [{ lemmaId: id, lemma: lemmas[id], direct: true, exact: true }]);
    if (parts.length) extra.push(`${w} => ${show(parts[0])}`);
  }

  // Coverage of subtitle words the dictionary lacks, by distinct word and weighted by use.
  const freqPath = join(ROOT, 'data_cache/frequencywords-hu.txt');
  let coverage = '(no data_cache/frequencywords-hu.txt)';
  let shards = '';
  try {
    const rows = readFileSync(freqPath, 'utf8').split('\n').map((l) => l.split(' ')).filter(([w, c]) => w && Number(c) >= 3 && /^\p{L}+$/u.test(w));
    const pick = sample(rows, 6000, rnd);
    const missing: [string, number][] = [];
    for (const [w, c] of pick) {
      if (!(await lookupFolded(fold(w))).some(([f]) => f.toLowerCase() === w)) missing.push([w, Number(c)]);
      if (missing.length >= 600) break;
    }
    const keys = new Set(manifest.formShards);
    const maxKey = Math.max(...manifest.formShards.map((k) => k.length));
    const shardOf = (folded: string) => {
      const ch = shardChars(folded);
      for (let n = Math.min(ch.length, maxKey); n > 0; n--) if (keys.has(ch.slice(0, n))) return ch.slice(0, n);
      return null;
    };
    let typesCovered = 0;
    let tokens = 0;
    let tokensCovered = 0;
    const perWord: number[] = [];
    for (const [w, c] of missing) {
      const src = source(info!, tags);
      const found = await new Analyser(src).analyse(w);
      perWord.push(new Set([...src.looked].map(shardOf).filter(Boolean)).size);
      tokens += c;
      if (found.length) {
        typesCovered++;
        tokensCovered += c;
      }
    }
    perWord.sort((a, b) => a - b);
    coverage = `${rate(typesCovered, missing.length)} of distinct missing words, ${rate(tokensCovered, tokens)} weighted by use (${missing.length} words)`;
    shards = `forms shards per word: median ${perWord[perWord.length >> 1]}, 95th percentile ${perWord[Math.floor(perWord.length * 0.95)]}`;
  } catch {
    /* no frequency list */
  }

  // Every suffix and prefix links to a dictionary entry.
  const missingEntries: string[] = [];
  for (const entry of new Set([...SUFFIXES.map((s) => s.entry), ...PREVERBS.map(([p]) => `${p}-`)])) {
    const rows = await lookupFolded(fold(entry));
    if (!rows.some(([f, , t]) => f === entry && t === 0)) missingEntries.push(entry);
  }

  console.log(`
compounds (entry hidden): top-1 ${rate(c1, cs.length)}, top-3 ${rate(c3, cs.length)} of ${cs.length}
derived words (entry hidden): top-1 ${rate(d1, ds.length)}, top-3 ${rate(d3, ds.length)} of ${ds.length}
made-up breakdowns on hidden root words: ${rate(fakes.length, rs.length)}
minimum score sweep:
  ${sweep}
extra Parts section on root words with an entry: ${rate(extra.length, rs.length)}
coverage of missing subtitle words: ${coverage}
${shards}
suffix/prefix entries missing from the dictionary (${missingEntries.length}): ${missingEntries.join(' ')}

made-up breakdowns:
${fakes.map((f) => '  ' + f).join('\n')}

extra Parts sections:
${extra.map((f) => '  ' + f).join('\n')}

derived words missed (first 60):
${derivedMisses.slice(0, 60).map((f) => '  ' + f).join('\n')}

compounds missed (first 60):
${compoundMisses.slice(0, 60).map((f) => '  ' + f).join('\n')}
`);
  void getLemma;
});
