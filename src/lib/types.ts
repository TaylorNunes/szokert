export type Example = [hungarian: string, english: string];

export interface Sense {
  /** English gloss. */
  g: string;
  /** Parent gloss, for sub-senses. */
  p?: string;
  /** Usage labels (transitive, archaic…). */
  t?: string[];
  ex?: Example[];
}

export interface Lemma {
  w: string;
  pos: string;
  ipa?: string;
  s: Sense[];
  /** Inflection table: [form, tag set index]. */
  t?: [string, number][];
  /** Example sentences from Tatoeba. */
  ex?: Example[];
  /** Frequency rank in subtitles (1 = most common); absent for words not seen there. */
  fr?: number;
  /** The parts Wiktionary says the word is built from: [headword, lemma id or -1]. */
  c?: [word: string, lemmaId: number][];
}

/** lemmainfo.json: rows by lemma id of [index into pos, frequency rank or 0, flags (1: never a compound part)]. */
export interface LemmaInfoFile {
  pos: string[];
  rows: [pos: number, rank: number, flags: number][];
}

/** One row in a form shard: [form, lemma id, tag set index]. */
export type FormRow = [form: string, lemmaId: number, tagIdx: number];

/** One row in an English shard: [lemma id, matching sense index, 0 if the term leads its gloss else 1]. */
export type EnglishRow = [lemmaId: number, senseIndex: number, position: number];

/** One row in a words shard: [lemma id, index of a sense whose gloss contains the word]. */
export type WordRow = [lemmaId: number, senseIndex: number];

/**
 * One row in a headword shard (starts/ keyed by folded headword, ends/ by the same reversed):
 * [headword, lemma id, part of speech, frequency rank or 0, first meaning cut short].
 */
export type HeadRow = [word: string, lemmaId: number, pos: string, rank: number, gloss: string];

export interface Manifest {
  version: string;
  built: string;
  lemmaCount: number;
  /** Entries per part of speech. */
  posCounts?: Record<string, number>;
  formCount: number;
  lemmasPerShard: number;
  lemmaShards: number;
  formShards: string[];
  englishTermCount: number;
  enShards: string[];
  /** Every word in the definitions, for matching several English words; absent in older data. */
  wordCount?: number;
  wordShards?: string[];
  /** Headword indexes for partial search; absent in data built before them. */
  startShards?: string[];
  endShards?: string[];
  /** Path of lemmainfo.json in the version directory; absent in older data. */
  lemmaInfo?: string;
  /** Entries listing the parts they are built from. */
  lemmaPartsCount?: number;
  bytes: number;
  partial?: boolean;
}
