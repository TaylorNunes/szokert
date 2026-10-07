/**
 * English inflection for the renderings in render.ts: verb forms, noun plurals and adjective
 * comparison. Deliberately small and rule-based; Inflect.kt in android/core is a line-for-line port.
 * (english.ts goes the other way, from inflected English back to a base form, for search.)
 */

/** [base, past, past participle]. */
export const IRREGULAR_VERBS: [string, string, string][] = [
  ['arise', 'arose', 'arisen'], ['awake', 'awoke', 'awoken'], ['bear', 'bore', 'borne'],
  ['beat', 'beat', 'beaten'], ['become', 'became', 'become'], ['begin', 'began', 'begun'],
  ['bend', 'bent', 'bent'], ['bet', 'bet', 'bet'], ['bid', 'bid', 'bid'], ['bind', 'bound', 'bound'],
  ['bite', 'bit', 'bitten'], ['bleed', 'bled', 'bled'], ['blow', 'blew', 'blown'],
  ['break', 'broke', 'broken'], ['breed', 'bred', 'bred'], ['bring', 'brought', 'brought'],
  ['broadcast', 'broadcast', 'broadcast'], ['build', 'built', 'built'], ['burst', 'burst', 'burst'],
  ['buy', 'bought', 'bought'], ['cast', 'cast', 'cast'], ['catch', 'caught', 'caught'],
  ['choose', 'chose', 'chosen'], ['cling', 'clung', 'clung'], ['come', 'came', 'come'],
  ['cost', 'cost', 'cost'], ['creep', 'crept', 'crept'], ['cut', 'cut', 'cut'], ['deal', 'dealt', 'dealt'],
  ['dig', 'dug', 'dug'], ['do', 'did', 'done'], ['draw', 'drew', 'drawn'], ['drink', 'drank', 'drunk'],
  ['drive', 'drove', 'driven'], ['eat', 'ate', 'eaten'], ['fall', 'fell', 'fallen'], ['feed', 'fed', 'fed'],
  ['feel', 'felt', 'felt'], ['fight', 'fought', 'fought'], ['find', 'found', 'found'], ['flee', 'fled', 'fled'],
  ['fling', 'flung', 'flung'], ['fly', 'flew', 'flown'], ['forbid', 'forbade', 'forbidden'],
  ['forecast', 'forecast', 'forecast'], ['foresee', 'foresaw', 'foreseen'], ['forget', 'forgot', 'forgotten'],
  ['forgive', 'forgave', 'forgiven'], ['freeze', 'froze', 'frozen'], ['get', 'got', 'gotten'],
  ['give', 'gave', 'given'], ['go', 'went', 'gone'], ['grind', 'ground', 'ground'], ['grow', 'grew', 'grown'],
  ['hang', 'hung', 'hung'], ['have', 'had', 'had'], ['hear', 'heard', 'heard'], ['hide', 'hid', 'hidden'],
  ['hit', 'hit', 'hit'], ['hold', 'held', 'held'], ['hurt', 'hurt', 'hurt'], ['keep', 'kept', 'kept'],
  ['kneel', 'knelt', 'knelt'], ['know', 'knew', 'known'], ['lay', 'laid', 'laid'], ['lead', 'led', 'led'],
  ['leap', 'leapt', 'leapt'], ['leave', 'left', 'left'], ['lend', 'lent', 'lent'], ['let', 'let', 'let'],
  ['light', 'lit', 'lit'], ['lose', 'lost', 'lost'], ['make', 'made', 'made'], ['mean', 'meant', 'meant'],
  ['meet', 'met', 'met'], ['mislead', 'misled', 'misled'], ['mistake', 'mistook', 'mistaken'],
  ['misunderstand', 'misunderstood', 'misunderstood'], ['overcome', 'overcame', 'overcome'],
  ['oversee', 'oversaw', 'overseen'], ['overtake', 'overtook', 'overtaken'],
  ['overthrow', 'overthrew', 'overthrown'], ['pay', 'paid', 'paid'], ['put', 'put', 'put'],
  ['quit', 'quit', 'quit'], ['read', 'read', 'read'], ['rid', 'rid', 'rid'], ['ride', 'rode', 'ridden'],
  ['ring', 'rang', 'rung'], ['rise', 'rose', 'risen'], ['run', 'ran', 'run'], ['say', 'said', 'said'],
  ['see', 'saw', 'seen'], ['seek', 'sought', 'sought'], ['sell', 'sold', 'sold'], ['send', 'sent', 'sent'],
  ['set', 'set', 'set'], ['sew', 'sewed', 'sewn'], ['shake', 'shook', 'shaken'], ['shed', 'shed', 'shed'],
  ['shine', 'shone', 'shone'], ['shoot', 'shot', 'shot'], ['show', 'showed', 'shown'],
  ['shrink', 'shrank', 'shrunk'], ['shut', 'shut', 'shut'], ['sing', 'sang', 'sung'], ['sink', 'sank', 'sunk'],
  ['sit', 'sat', 'sat'], ['sleep', 'slept', 'slept'], ['slide', 'slid', 'slid'], ['sling', 'slung', 'slung'],
  ['speak', 'spoke', 'spoken'], ['speed', 'sped', 'sped'], ['spend', 'spent', 'spent'], ['spin', 'spun', 'spun'],
  ['spit', 'spat', 'spat'], ['split', 'split', 'split'], ['spread', 'spread', 'spread'],
  ['spring', 'sprang', 'sprung'], ['stand', 'stood', 'stood'], ['steal', 'stole', 'stolen'],
  ['stick', 'stuck', 'stuck'], ['sting', 'stung', 'stung'], ['stink', 'stank', 'stunk'],
  ['stride', 'strode', 'stridden'], ['strike', 'struck', 'struck'], ['string', 'strung', 'strung'],
  ['strive', 'strove', 'striven'], ['swear', 'swore', 'sworn'], ['sweep', 'swept', 'swept'],
  ['swell', 'swelled', 'swollen'], ['swim', 'swam', 'swum'], ['swing', 'swung', 'swung'],
  ['take', 'took', 'taken'], ['teach', 'taught', 'taught'], ['tear', 'tore', 'torn'], ['tell', 'told', 'told'],
  ['think', 'thought', 'thought'], ['throw', 'threw', 'thrown'], ['thrust', 'thrust', 'thrust'],
  ['tread', 'trod', 'trodden'], ['undergo', 'underwent', 'undergone'], ['understand', 'understood', 'understood'],
  ['undertake', 'undertook', 'undertaken'], ['undo', 'undid', 'undone'], ['uphold', 'upheld', 'upheld'],
  ['upset', 'upset', 'upset'], ['wake', 'woke', 'woken'], ['wear', 'wore', 'worn'], ['weave', 'wove', 'woven'],
  ['weep', 'wept', 'wept'], ['win', 'won', 'won'], ['wind', 'wound', 'wound'],
  ['withdraw', 'withdrew', 'withdrawn'], ['withhold', 'withheld', 'withheld'],
  ['withstand', 'withstood', 'withstood'], ['write', 'wrote', 'written'],
];
const VERB_TABLE = new Map(IRREGULAR_VERBS.map((v) => [v[0], v]));

/** Verbs whose past depends on the meaning (lie: lay/lied); their past forms are left unrendered. */
const AMBIGUOUS_PAST = new Set(['lie']);

/** Two-syllable verbs stressed on the last syllable, which double it: prefer → preferred. */
const DOUBLING = new Set([
  'admit', 'commit', 'compel', 'control', 'deter', 'emit', 'equip', 'excel', 'expel', 'incur', 'occur',
  'omit', 'patrol', 'permit', 'prefer', 'propel', 'rebel', 'recur', 'refer', 'regret', 'submit',
  'transfer', 'transmit',
]);

export const IRREGULAR_PLURALS: [string, string][] = [
  ['child', 'children'], ['person', 'people'], ['foot', 'feet'], ['tooth', 'teeth'], ['goose', 'geese'],
  ['mouse', 'mice'], ['louse', 'lice'], ['ox', 'oxen'], ['sheep', 'sheep'], ['fish', 'fish'], ['deer', 'deer'],
  ['series', 'series'], ['species', 'species'], ['aircraft', 'aircraft'], ['knife', 'knives'],
  ['wife', 'wives'], ['life', 'lives'], ['leaf', 'leaves'], ['half', 'halves'], ['wolf', 'wolves'],
  ['shelf', 'shelves'], ['thief', 'thieves'], ['loaf', 'loaves'], ['calf', 'calves'], ['potato', 'potatoes'],
  ['tomato', 'tomatoes'], ['hero', 'heroes'], ['echo', 'echoes'], ['crisis', 'crises'], ['thesis', 'theses'],
  ['analysis', 'analyses'], ['phenomenon', 'phenomena'], ['criterion', 'criteria'], ['nucleus', 'nuclei'],
  ['fungus', 'fungi'], ['bacterium', 'bacteria'],
];
const PLURAL_TABLE = new Map(IRREGULAR_PLURALS);
/** Words ending in -man that aren't compounds of man. */
const NOT_MAN = new Set(['human', 'german', 'roman', 'shaman', 'talisman', 'caiman', 'ottoman']);

/** [positive, comparative, superlative]. */
export const IRREGULAR_ADJECTIVES: [string, string, string][] = [
  ['good', 'better', 'best'], ['well', 'better', 'best'], ['bad', 'worse', 'worst'], ['ill', 'worse', 'worst'],
  ['far', 'farther', 'farthest'], ['many', 'more', 'most'], ['much', 'more', 'most'],
  ['little', 'smaller', 'smallest'],
];
const ADJECTIVE_TABLE = new Map(IRREGULAR_ADJECTIVES.map((a) => [a[0], a]));

const VOWELS = 'aeiou';

function isVowel(c: string | undefined): boolean {
  return c !== undefined && VOWELS.includes(c);
}

/** Vowel groups, counting y and ignoring a silent final e: big 1, nice 1, happy 2, visit 2. */
export function syllables(word: string): number {
  const w = word.length > 3 && word.endsWith('e') && !word.endsWith('ee') ? word.slice(0, -1) : word;
  return w.match(/[aeiouy]+/g)?.length ?? 0;
}

/** Consonant-vowel-consonant ending of a one-syllable word (stop, big), whose consonant doubles. */
function doubles(word: string): boolean {
  if (DOUBLING.has(word)) return true;
  const n = word.length;
  if (n < 3 || syllables(word) !== 1) return false;
  const [a, b, c] = [word[n - 3], word[n - 2], word[n - 1]];
  return !isVowel(a) && isVowel(b) && !isVowel(c) && !'wxy'.includes(c);
}

function consonantY(word: string): boolean {
  return word.length > 1 && word.endsWith('y') && !isVowel(word[word.length - 2]);
}

/** he/she form: sees, watches, tries, goes. */
export function thirdPerson(verb: string): string {
  if (verb === 'have') return 'has';
  if (/(s|x|z|ch|sh|o)$/.test(verb)) return verb + 'es';
  if (consonantY(verb)) return verb.slice(0, -1) + 'ies';
  return verb + 's';
}

function regularPast(verb: string): string {
  if (verb.endsWith('e')) return verb + 'd';
  if (consonantY(verb)) return verb.slice(0, -1) + 'ied';
  if (doubles(verb)) return verb + verb[verb.length - 1] + 'ed';
  return verb + 'ed';
}

export function past(verb: string): string | null {
  if (AMBIGUOUS_PAST.has(verb)) return null;
  return VERB_TABLE.get(verb)?.[1] ?? regularPast(verb);
}

export function pastParticiple(verb: string): string | null {
  if (AMBIGUOUS_PAST.has(verb)) return null;
  return VERB_TABLE.get(verb)?.[2] ?? regularPast(verb);
}

/** seeing, making, dying, stopping. */
export function ing(verb: string): string {
  if (verb.endsWith('ie')) return verb.slice(0, -2) + 'ying';
  if (verb.endsWith('e') && verb !== 'be' && !/(ee|ye|oe)$/.test(verb)) return verb.slice(0, -1) + 'ing';
  if (doubles(verb)) return verb + verb[verb.length - 1] + 'ing';
  return verb + 'ing';
}

/** houses, children, cities, boxes; firemen. Inflects the last word of a phrase. */
export function plural(noun: string): string {
  const i = noun.lastIndexOf(' ');
  const head = noun.slice(0, i + 1);
  const word = noun.slice(i + 1);
  return head + pluralWord(word);
}

function pluralWord(word: string): string {
  const irregular = PLURAL_TABLE.get(word);
  if (irregular) return irregular;
  if (word.endsWith('man') && !NOT_MAN.has(word)) return word.slice(0, -3) + 'men';
  if (/(s|x|z|ch|sh)$/.test(word)) return word + 'es';
  if (consonantY(word)) return word.slice(0, -1) + 'ies';
  return word + 's';
}

function compare(adjective: string, which: 1 | 2): string {
  const irregular = ADJECTIVE_TABLE.get(adjective);
  if (irregular) return irregular[which];
  const [suffix, word] = which === 1 ? ['er', 'more'] : ['est', 'most'];
  const n = syllables(adjective);
  if (n === 1) {
    if (adjective.endsWith('e')) return adjective + suffix.slice(1);
    if (doubles(adjective)) return adjective + adjective[adjective.length - 1] + suffix;
    return adjective + suffix;
  }
  if (n === 2 && consonantY(adjective)) return adjective.slice(0, -1) + 'i' + suffix;
  return word + ' ' + adjective;
}

/** bigger, nicer, happier, more beautiful, better. */
export function comparative(adjective: string): string {
  return compare(adjective, 1);
}

/** biggest, nicest, happiest, most beautiful, best. */
export function superlative(adjective: string): string {
  return compare(adjective, 2);
}

/** "a" or "an" for a word, by its first sound as far as the spelling shows. */
export function article(word: string): string {
  if (/^(hour|honest|honor|honour|heir)/.test(word)) return 'an';
  if (/^(uni|use|usu|eu|one|once)/.test(word)) return 'a';
  return isVowel(word[0]) ? 'an' : 'a';
}
