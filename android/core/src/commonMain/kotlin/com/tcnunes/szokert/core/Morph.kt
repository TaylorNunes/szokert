package com.tcnunes.szokert.core

import kotlin.math.roundToLong

/**
 * The word analyser: explains a Hungarian word as dictionary words plus prefixes and suffixes, in
 * the order Hungarian builds them (magyarórám = magyar + órám, kutyátlanság = kutya + -tlan + -ság).
 * A line-for-line port of src/lib/morph.ts; core_cases.json ("morph") and the golden parity test
 * check that both give the same analyses.
 */

/** N: noun-like; V: verb; O: other (adverbs…); F: a finished verb form. */
enum class WordClass { N, V, O, F }

data class LemmaInfo(val pos: String, /** Frequency rank, 0 when unranked. */ val rank: Int, /** Never one word of a compound. */ val noPart: Boolean)

interface MorphSource {
    /** Form rows whose folded spelling is [folded]. */
    suspend fun forms(folded: String): List<FormRow>
    fun info(lemmaId: Int): LemmaInfo?
    /** Tag sets by index. */
    val tags: List<List<String>>
}

enum class PieceKind(val json: String) { WORD("word"), PREFIX("prefix"), SUFFIX("suffix"), GRAMMAR("grammar"), UNKNOWN("unknown") }

data class Piece(
    val kind: PieceKind,
    /** As written in the word (with accents as typed, or as the dictionary has them). */
    val text: String,
    /** Word pieces whose dictionary form differs from the stem in the word: öltöz- is öltözik. */
    val base: String? = null,
    val lemmaId: Int? = null,
    /** The inflection table's tag set index (0: the headword itself). */
    val tag: Int? = null,
    val label: String? = null,
    val hint: String? = null,
    /** Suffix and prefix pieces: the headword of its dictionary entry ("-ról", "meg-"). */
    val entry: String? = null,
    /** Suffix pieces: the tags it adds (for rendering English). */
    val tags: List<String>? = null,
    /** Suffix pieces: 2 derivational, 3 plural/possessive, 4 -é, 5 case, 9 verb ending. */
    val slot: Int? = null,
)

enum class AnalysisSource(val json: String) { TABLES("tables"), RULES("rules"), WIKTIONARY("wiktionary"), UNKNOWN("unknown") }

data class Analysis(
    val pieces: List<Piece>,
    val score: Double,
    val source: AnalysisSource,
    /** What the whole form means, when it can be worked out ("in my house"). */
    val english: String? = null,
    /** Words expanded through Wiktionary's parts, outermost first. */
    val trail: List<String>? = null,
)

data class AnalyseOptions(
    /** Only analyses whose single word is this entry's headword (splitting a table form). */
    val lemmaId: Int? = null,
    /** At most this many word pieces (default 3; 1 turns compounds off). */
    val maxWords: Int? = null,
    /** Accents must match as typed. */
    val strictAccents: Boolean = false,
)

// ----------------------------------------------------------------------------- suffixes

internal enum class Harmony { B, F, R }
internal enum class Sound { V, C }

class Suffix internal constructor(
    val text: String,
    val folded: String,
    internal val harmony: Harmony?,
    internal val sound: Sound?,
    val label: String,
    val hint: String,
    val slot: Int,
    val from: WordClass,
    val to: WordClass,
    val entry: String,
    val tags: List<String>,
    val inner: Boolean,
    val lengthens: Boolean,
)

private class Variant(val text: String, val harmony: Harmony? = null, val sound: Sound? = null)

private fun v(text: String, harmony: Harmony? = null, sound: Sound? = null) = Variant(text, harmony, sound)
private val B = Harmony.B
private val F = Harmony.F
private val R = Harmony.R
private val SV = Sound.V
private val SC = Sound.C

/** Suffix spellings without a dictionary entry of their own link to a close one instead. */
private val ENTRY_FALLBACK = mapOf("-otlan" to "-atlan", "-lás" to "-ás", "-lés" to "-és")
/** Suffixes after which a final a/e stays short. */
private val NO_LENGTHENING = setOf("essive-formal", "temporal", "-i", "-ság", "-beli", "-nyi", "-ka", "-né", "-ista", "-izmus", "-szor", "-ék")

private val suffixList = mutableListOf<Suffix>()

private fun add(slot: Int, label: String, hint: String, from: WordClass, to: WordClass, tags: List<String>, variants: List<Variant>, inner: Boolean = false) {
    for (x in variants) {
        val entry = ENTRY_FALLBACK["-" + x.text] ?: ("-" + x.text)
        suffixList.add(Suffix(x.text, fold(x.text), x.harmony, x.sound, label, hint, slot, from, to, entry, tags, inner, label !in NO_LENGTHENING))
    }
}

private val N = WordClass.N
private val VB = WordClass.V
private val O = WordClass.O
private val FIN = WordClass.F

private fun poss(person: String, number: String, many: Boolean = false) =
    listOf("possessive", if (many) "possessed-many" else "possessed-single", person, number)

private val VERB_PERSONS = listOf(
    "first-person" to "singular", "second-person" to "singular", "third-person" to "singular",
    "first-person" to "plural", "second-person" to "plural", "third-person" to "plural",
)
private val PRONOUNS = listOf("I", "you", "he/she", "we", "you all", "they")

private fun verbEndings(mood: String, tense: String, def: String, label: String, rows: List<List<Variant>>) {
    rows.forEachIndexed { i, variants ->
        if (variants.isEmpty()) return@forEachIndexed
        val (person, number) = VERB_PERSONS[i]
        add(9, "$label, ${PRONOUNS[i]}", "$label, ${PRONOUNS[i]}", VB, FIN, listOf(mood, tense, def, person, number), variants)
    }
}

val SUFFIXES: List<Suffix> = run {
    // Cases (slot 5).
    val cases = listOf(
        Triple("inessive", "in", listOf(v("ban", B), v("ben", F))),
        Triple("illative", "into", listOf(v("ba", B), v("be", F))),
        Triple("elative", "out of", listOf(v("ból", B), v("ből", F))),
        Triple("superessive", "on", listOf(v("on", B, SC), v("en", F, SC), v("ön", R, SC), v("n", null, SV))),
        Triple("sublative", "onto", listOf(v("ra", B), v("re", F))),
        Triple("delative", "about, off", listOf(v("ról", B), v("ről", F))),
        Triple("adessive", "at, by", listOf(v("nál", B), v("nél", F))),
        Triple("allative", "to (towards)", listOf(v("hoz", B), v("hez", F), v("höz", R))),
        Triple("ablative", "from", listOf(v("tól", B), v("től", F))),
        Triple("dative", "to, for", listOf(v("nak", B), v("nek", F))),
        Triple("instrumental", "with", listOf(v("val", B), v("vel", F))),
        Triple("translative", "into (becoming)", listOf(v("vá", B), v("vé", F))),
        Triple("causal-final", "for, because of", listOf(v("ért"))),
        Triple("terminative", "as far as, until", listOf(v("ig"))),
        Triple("essive-formal", "as, in the role of", listOf(v("ként"))),
        Triple("temporal", "at (time)", listOf(v("kor"))),
        Triple("essive-modal", "as, -ly; in (a language)", listOf(v("ul", B), v("ül", F))),
        Triple("accusative", "direct object", listOf(v("at", B, SC), v("ot", B, SC), v("et", F, SC), v("öt", R, SC), v("t", null, SV))),
    )
    for ((label, hint, variants) in cases) add(5, label, hint, N, N, listOf(label), variants)

    add(4, "-é", "…'s (belonging to)", N, N, listOf("possessor"), listOf(v("é")))
    add(4, "-éi", "…'s (several things)", N, N, listOf("possessor", "possessed-many"), listOf(v("éi")))

    data class P(val label: String, val hint: String, val tags: List<String>, val variants: List<Variant>)
    for (p in listOf(
        P("my", "my", poss("first-person", "singular"), listOf(v("om", B, SC), v("am", B, SC), v("em", F, SC), v("öm", R, SC), v("m", null, SV))),
        P("your", "your", poss("second-person", "singular"), listOf(v("od", B, SC), v("ad", B, SC), v("ed", F, SC), v("öd", R, SC), v("d", null, SV))),
        P("his/her", "his, her, its", poss("third-person", "singular"), listOf(v("a", B, SC), v("e", F, SC), v("ja", B), v("je", F))),
        P("our", "our", poss("first-person", "plural"), listOf(v("unk", B, SC), v("ünk", F, SC), v("nk", null, SV))),
        P("your (pl.)", "your (you all)", poss("second-person", "plural"), listOf(v("otok", B, SC), v("atok", B, SC), v("etek", F, SC), v("ötök", R, SC), v("tok", B, SV), v("tek", F, SV), v("tök", R, SV))),
        P("their", "their", poss("third-person", "plural"), listOf(v("uk", B, SC), v("ük", F, SC), v("juk", B), v("jük", F))),
        P("my (several)", "my …s", poss("first-person", "singular", true), listOf(v("aim", B, SC), v("eim", F, SC), v("jaim", B), v("jeim", F), v("im", null, SV))),
        P("your (several)", "your …s", poss("second-person", "singular", true), listOf(v("aid", B, SC), v("eid", F, SC), v("jaid", B), v("jeid", F), v("id", null, SV))),
        P("his/her (several)", "his/her …s", poss("third-person", "singular", true), listOf(v("ai", B, SC), v("ei", F, SC), v("jai", B), v("jei", F), v("i", null, SV))),
        P("our (several)", "our …s", poss("first-person", "plural", true), listOf(v("aink", B, SC), v("eink", F, SC), v("jaink", B), v("jeink", F), v("ink", null, SV))),
        P("your (pl., several)", "your …s (you all)", poss("second-person", "plural", true), listOf(v("aitok", B, SC), v("eitek", F, SC), v("jaitok", B), v("jeitek", F), v("itok", B, SV), v("itek", F, SV))),
        P("their (several)", "their …s", poss("third-person", "plural", true), listOf(v("aik", B, SC), v("eik", F, SC), v("jaik", B), v("jeik", F), v("ik", null, SV))),
        P("plural", "more than one", listOf("plural"), listOf(v("ok", B, SC), v("ak", B, SC), v("ek", F, SC), v("ök", R, SC), v("k", null, SV))),
    )) add(3, p.label, p.hint, N, N, p.tags, p.variants)

    data class D(val label: String, val hint: String, val from: WordClass, val to: WordClass, val variants: List<Variant>)
    for (d in listOf(
        D("-ság", "-ness, -ship (noun)", N, N, listOf(v("ság", B), v("ség", F))),
        D("-talan", "without, -less", N, N, listOf(v("talan", B, SC), v("telen", F, SC), v("tlan", B, SV), v("tlen", F, SV), v("atlan", B, SC), v("otlan", B, SC), v("etlen", F, SC))),
        D("-atlan", "un-…-ed", VB, N, listOf(v("atlan", B, SC), v("otlan", B, SC), v("etlen", F, SC), v("tlan", B, SV), v("tlen", F, SV))),
        D("-s", "having, with", N, N, listOf(v("os", B, SC), v("as", B, SC), v("es", F, SC), v("ös", R, SC), v("s", null, SV))),
        D("-i", "of, from (adjective)", N, N, listOf(v("i"))),
        D("-ú", "having (…-ed)", N, N, listOf(v("ú", B, SC), v("ű", F, SC), v("jú", B), v("jű", F))),
        D("-beli", "in/of the …", N, N, listOf(v("beli"))),
        D("-nyi", "an amount of", N, N, listOf(v("nyi"))),
        D("-ka", "little (diminutive)", N, N, listOf(v("cska", B), v("cske", F), v("ka", B), v("ke", F))),
        D("-ás", "the act of …ing", VB, N, listOf(v("ás", B, SC), v("és", F, SC))),
        D("-lás", "the act of …ing", VB, N, listOf(v("lás", B), v("lés", F))),
        D("-ó", "…ing; one who …", VB, N, listOf(v("ó", B), v("ő", F))),
        D("-andó", "to be …ed", VB, N, listOf(v("andó", B), v("endő", F))),
        D("-hat", "can, may", VB, VB, listOf(v("hat", B), v("het", F))),
        D("-ható", "-able", VB, N, listOf(v("ható", B), v("hető", F))),
        D("-hatatlan", "un-…-able", VB, N, listOf(v("hatatlan", B), v("hetetlen", F))),
        D("-va", "…ing, having …ed", VB, O, listOf(v("va", B), v("ve", F), v("ván", B), v("vén", F))),
        D("-z", "turns a noun into a verb", N, VB, listOf(v("oz", B, SC), v("az", B, SC), v("ez", F, SC), v("öz", R, SC), v("z", null, SV))),
        D("-ít", "make …", N, VB, listOf(v("ít"))),
        D("-l", "turns a noun into a verb", N, VB, listOf(v("ol", B, SC), v("el", F, SC), v("öl", R, SC), v("l", null, SV))),
        D("-odik", "become …", N, VB, listOf(v("odik", B, SC), v("edik", F, SC), v("ödik", R, SC))),
        D("-kodik", "act as, do …", N, VB, listOf(v("kodik", B), v("kedik", F), v("ködik", R))),
        D("-ul", "become …", N, VB, listOf(v("ul", B), v("ül", F))),
        D("-an", "-ly (adverb)", N, O, listOf(v("an", B, SC), v("en", F, SC), v("ul", B), v("ül", F))),
        D("-lag", "-ly (adverb)", N, O, listOf(v("lag", B), v("leg", F))),
        D("-gat", "keep …ing", VB, VB, listOf(v("gat", B), v("get", F))),
        D("-kod", "keep …ing (again and again)", VB, VB, listOf(v("kod", B), v("ked", F), v("köd", R))),
        D("-tat", "make (someone) …", VB, VB, listOf(v("tat", B), v("tet", F), v("at", B, SC), v("et", F, SC))),
        D("-ista", "-ist", N, N, listOf(v("ista"))),
        D("-izmus", "-ism", N, N, listOf(v("izmus"))),
        D("-ék", "… and family", N, N, listOf(v("ék"))),
        D("-né", "Mrs …, wife of …", N, N, listOf(v("né"))),
        D("-abb", "more, -er", N, N, listOf(v("abb", B, SC), v("ebb", F, SC), v("bb", null, SV))),
        D("-szor", "times", N, O, listOf(v("szor", B), v("szer", F), v("ször", R))),
    )) add(2, d.label, d.hint, d.from, d.to, if (d.label == "-abb") listOf("comparative") else emptyList(), d.variants)
    add(2, "-odik", "become …", N, VB, emptyList(), listOf(v("od", B, SC), v("ed", F, SC), v("öd", R, SC)), inner = true)
    add(2, "-kodik", "act as, do …", N, VB, emptyList(), listOf(v("kod", B), v("ked", F), v("köd", R)), inner = true)

    val ind = "indicative"
    val cond = "conditional"
    val subj = "subjunctive"
    verbEndings(ind, "present", "indefinite", "present", listOf(
        listOf(v("ok", B, SC), v("ek", F, SC), v("ök", R, SC), v("om", B), v("em", F), v("öm", R)),
        listOf(v("sz"), v("asz", B, SC), v("esz", F, SC), v("ol", B, SC), v("el", F, SC), v("öl", R, SC)),
        listOf(v("ik")),
        listOf(v("unk", B), v("ünk", F)),
        listOf(v("tok", B, SV), v("tek", F, SV), v("tök", R, SV), v("otok", B, SC), v("etek", F, SC), v("ötök", R, SC)),
        listOf(v("nak", B), v("nek", F), v("anak", B, SC), v("enek", F, SC)),
    ))
    verbEndings(ind, "present", "definite", "present (definite)", listOf(
        listOf(v("om", B), v("em", F), v("öm", R)),
        listOf(v("od", B), v("ed", F), v("öd", R)),
        listOf(v("ja", B), v("i", F)),
        listOf(v("juk", B), v("jük", F)),
        listOf(v("játok", B), v("itek", F)),
        listOf(v("ják", B), v("ik", F)),
    ))
    verbEndings(ind, "past", "indefinite", "past", listOf(
        listOf(v("tam", B), v("tem", F), v("ottam", B, SC), v("ettem", F, SC), v("öttem", R, SC)),
        listOf(v("tál", B), v("tél", F), v("ottál", B, SC), v("ettél", F, SC), v("öttél", R, SC)),
        listOf(v("t"), v("ott", B, SC), v("ett", F, SC), v("ött", R, SC)),
        listOf(v("tunk", B), v("tünk", F), v("ottunk", B, SC), v("ettünk", F, SC), v("öttünk", R, SC)),
        listOf(v("tatok", B), v("tetek", F), v("ottatok", B, SC), v("ettetek", F, SC), v("öttetek", R, SC)),
        listOf(v("tak", B), v("tek", F), v("ottak", B, SC), v("ettek", F, SC), v("öttek", R, SC)),
    ))
    verbEndings(ind, "past", "definite", "past (definite)", listOf(
        listOf(v("tam", B), v("tem", F), v("ottam", B, SC), v("ettem", F, SC), v("öttem", R, SC)),
        listOf(v("tad", B), v("ted", F), v("ottad", B, SC), v("etted", F, SC), v("ötted", R, SC)),
        listOf(v("ta", B), v("te", F), v("otta", B, SC), v("ette", F, SC), v("ötte", R, SC)),
        listOf(v("tuk", B), v("tük", F), v("ottuk", B, SC), v("ettük", F, SC), v("öttük", R, SC)),
        listOf(v("tátok", B), v("tétek", F), v("ottátok", B, SC), v("ettétek", F, SC), v("öttétek", R, SC)),
        listOf(v("ták", B), v("ték", F), v("ották", B, SC), v("ették", F, SC), v("ötték", R, SC)),
    ))
    verbEndings(cond, "present", "indefinite", "would", listOf(
        listOf(v("nék"), v("anék", B, SC), v("enék", F, SC)),
        listOf(v("nál", B), v("nél", F), v("anál", B, SC), v("enél", F, SC)),
        listOf(v("na", B), v("ne", F), v("ana", B, SC), v("ene", F, SC)),
        listOf(v("nánk", B), v("nénk", F), v("anánk", B, SC), v("enénk", F, SC)),
        listOf(v("nátok", B), v("nétek", F), v("anátok", B, SC), v("enétek", F, SC)),
        listOf(v("nának", B), v("nének", F), v("anának", B, SC), v("enének", F, SC)),
    ))
    verbEndings(cond, "present", "definite", "would (definite)", listOf(
        listOf(v("nám", B), v("ném", F), v("anám", B, SC), v("eném", F, SC)),
        listOf(v("nád", B), v("néd", F), v("anád", B, SC), v("enéd", F, SC)),
        listOf(v("ná", B), v("né", F), v("aná", B, SC), v("ené", F, SC)),
        emptyList(),
        emptyList(),
        listOf(v("nák", B), v("nék", F), v("anák", B, SC), v("enék", F, SC)),
    ))
    verbEndings(subj, "present", "indefinite", "let, should", listOf(
        listOf(v("jak", B), v("jek", F)),
        listOf(v("j"), v("jál", B), v("jél", F)),
        listOf(v("jon", B), v("jen", F), v("jön", R)),
        listOf(v("junk", B), v("jünk", F)),
        listOf(v("jatok", B), v("jetek", F)),
        listOf(v("janak", B), v("jenek", F)),
    ))
    verbEndings(subj, "present", "definite", "let, should (definite)", listOf(
        listOf(v("jam", B), v("jem", F)),
        listOf(v("d"), v("jad", B), v("jed", F)),
        listOf(v("ja", B), v("je", F)),
        emptyList(),
        listOf(v("játok", B), v("jétek", F)),
        listOf(v("ják", B), v("jék", F)),
    ))
    add(9, "I … you", "I … you", VB, FIN, listOf("indicative", "present", "object-second-person", "first-person", "singular"), listOf(v("lak", B), v("lek", F), v("alak", B, SC), v("elek", F, SC)))
    add(9, "I … you (past)", "I … you (past)", VB, FIN, listOf("indicative", "past", "object-second-person", "first-person", "singular"), listOf(v("talak", B), v("telek", F), v("ottalak", B, SC), v("ettelek", F, SC), v("öttelek", R, SC)))
    add(9, "infinitive", "to …", VB, FIN, listOf("infinitive"), listOf(v("ni"), v("ani", B, SC), v("eni", F, SC)))
    add(2, "past participle", "…ed", VB, N, listOf("past", "participle"), listOf(v("t"), v("tt"), v("ott", B, SC), v("ett", F, SC), v("ött", R, SC)))
    suffixList.toList()
}

private val SUFFIX_BY_ENTRY: Map<String, Suffix> = LinkedHashMap<String, Suffix>().also { m ->
    for (s in SUFFIXES.filter { it.slot == 2 } + SUFFIXES.filter { it.slot != 2 }) m.getOrPut(s.entry) { s }
}

/** The suffix with this dictionary headword ("-ság"), for labelling Wiktionary's parts. */
fun suffixByEntry(entry: String): Suffix? = SUFFIX_BY_ENTRY[entry]

val PREVERBS: List<Pair<String, String>> = listOf(
    "meg" to "completed action", "el" to "away; completed", "ki" to "out", "be" to "in", "fel" to "up",
    "föl" to "up", "le" to "down", "át" to "across, over", "rá" to "onto", "össze" to "together",
    "vissza" to "back", "oda" to "there", "ide" to "here", "szét" to "apart", "túl" to "over, beyond",
    "végig" to "all the way", "hozzá" to "to", "bele" to "into", "alá" to "under", "elő" to "forth",
    "fölé" to "above", "mellé" to "beside", "körül" to "around", "keresztül" to "through", "haza" to "home",
    "újra" to "again", "abba" to "stop", "agyon" to "to death, excessively", "tovább" to "on, further",
    "félre" to "aside", "közbe" to "in between", "utána" to "after", "neki" to "against, at",
    "szembe" to "facing", "fenn" to "up there", "fent" to "up there", "lent" to "down there", "lenn" to "down there",
    "ellen" to "against", "benn" to "inside", "bent" to "inside", "hátra" to "backwards", "előre" to "forward",
    "helyre" to "into place", "tönkre" to "to ruin", "végbe" to "to completion", "rendbe" to "in order",
    "jóvá" to "good (make up for)",
)
private val PREVERB_FOLDED = PREVERBS.map { (p, hint) -> Triple(fold(p), p, hint) }
private val PREVERB_AS_ADVERB = setOf("fölé", "fent", "lent", "lenn", "benn", "bent", "tönkre", "végbe", "rendbe", "jóvá")
private val PREVERB_SET = PREVERB_FOLDED.map { it.first }.toSet()
private val SUPERLATIVE = Piece(PieceKind.PREFIX, "leg", label = "leg-", hint = "most, -est (superlative)", entry = "leg-", tags = listOf("superlative"))

// ----------------------------------------------------------------------------- sounds

private val VOWELS = "aáeéiíoóöőuúüű".toSet()
private val BACK = "aáoóuú".toSet()
private val ROUNDED = "öőüű".toSet()
private val BARE_T = listOf("j", "l", "ly", "n", "ny", "r", "s", "sz", "z", "zs")
private val DIGRAPHS = listOf("sz", "zs", "cs", "gy", "ly", "ny", "ty", "dz")

private fun harmonyOf(text: String): Harmony? {
    for (i in text.indices.reversed()) {
        val c = text[i]
        if (c in BACK) return Harmony.B
        if (c in ROUNDED) return Harmony.R
        if (c == 'e' || c == 'é') return Harmony.F
    }
    return null
}

private fun harmonyFits(text: String, h: Harmony?): Boolean {
    if (h == null) return true
    val own = harmonyOf(text) ?: return true
    return when (h) {
        Harmony.B -> own == Harmony.B || text.any { it in BACK }
        Harmony.F -> own == Harmony.F || own == Harmony.R
        Harmony.R -> own == Harmony.R
    }
}

private fun soundFits(stem: String, sound: Sound?, text: String): Boolean {
    if (stem.isEmpty()) return false
    val vowel = stem.last() in VOWELS
    return when (sound) {
        Sound.V -> vowel || (text == "t" && BARE_T.any { stem.endsWith(it) })
        Sound.C -> !vowel
        null -> true
    }
}

// ----------------------------------------------------------------------------- scoring

private const val UNRANKED = 200_000
private const val EXTRA_WORD = 3.0
private const val RULE_SUFFIX = 1.5
private const val ONE_LETTER = 0.5
private const val SHORT_WORD = 2.5
private const val PREVERB = 1.0
private const val BARE_SINGULAR = 0.5
private const val VOWEL_DROP = 0.5
private const val QUESTION = 0.5
private const val ACCENT_GUESS = 0.7
private val NAME_SUFFIXES = setOf("-i", "-ék", "-né", "-s", "-beli", "-ista", "-izmus", "-ka")
private const val UNKNOWN_SCORE = -12.0
private val FOREIGN = Regex("[qwx]|(?<![glnt])y|ck|th|ph|sh|ee|oo|ou|ea|aa")
private const val MIN_COMPOUND_SCORE = -15.0
private const val MAX_WORDS = 3
private const val MAX_RULES = 5
private const val MAX_STATES = 20_000
private const val MAX_RESULTS = 10
private const val SHORT_PART_RANK = 3000
private val LETTERS = Regex("^\\p{L}+$")
private val QUESTION_RE = Regex("^(\\p{L}{2,})-e$")

private fun wordScore(info: LemmaInfo?, text: String): Double {
    val rank = info?.rank?.takeIf { it != 0 } ?: UNRANKED
    return -log10Exact(rank.toDouble()) - (if (text.length <= 2) SHORT_WORD else 0.0)
}

private val CLASS = mapOf("noun" to N, "adj" to N, "num" to N, "pron" to N, "name" to N, "verb" to VB, "adv" to O, "postp" to O)
private val NOT_WORDS = setOf("character", "suffix", "prefix", "infix", "interfix", "phrase", "proverb", "punct", "symbol", "intj", "abbrev", "particle", "det", "article", "conj")
private val CASE_TAGS = SUFFIXES.filter { it.slot == 5 }.map { it.label }.toSet()
private val VERB_TAGS = setOf("infinitive", "first-person", "second-person", "third-person", "indicative", "conditional", "subjunctive", "imperative")
private val DEVERBAL = Regex("(?:ás|és|ó|ő|andó|endő|ható|hető|hatatlan|hetetlen|atlan|etlen|otlan|tlan|tlen)$")

/** How far out a table form already is: suffixes of a higher slot may still follow it. 9: a finished verb form. */
fun tagSlot(tags: List<String>): Int {
    if (tags.isEmpty() || tags.all { it == "nominative" || it == "singular" || it == "canonical" }) return 0
    if (tags.any { it in CASE_TAGS }) return 5
    if ("possessive" in tags || "plural" in tags) return 3
    if ("comparative" in tags || "superlative" in tags) return 2
    if ("participle" in tags || "noun-from-verb" in tags) return 1
    if (tags.any { it in VERB_TAGS } || "past" in tags || "present" in tags) return 9
    return 0
}

private fun round(x: Double): Double = (x * 1000).let { kotlin.math.floor(it + 0.5) } / 1000

// ----------------------------------------------------------------------------- the search

private class Step(val suffix: Suffix, val start: Int, val end: Int, val assimilated: String)

private data class State(
    val stem: String,
    val offset: Int,
    val steps: List<Step>,
    val slot: Int,
    val need: WordClass?,
    val prefix: Piece? = null,
    val prefixNeed: WordClass? = null,
)

private class Explained(val pieces: List<Piece>, val score: Double, val tables: Boolean)

private class Scored(var score: Double, val pieces: List<Piece>, val source: AnalysisSource)

class Analyser(private val src: MorphSource) {
    private val rows = HashMap<String, List<FormRow>>()

    internal suspend fun get(folded: String): List<FormRow> = rows[folded] ?: src.forms(folded).also { rows[folded] = it }

    /** Every analysis of the word, best first (at most 10). Empty when nothing explains it. */
    suspend fun analyse(word: String, opts: AnalyseOptions = AnalyseOptions()): List<Analysis> {
        val question = QUESTION_RE.find(word.trim())
        if (question != null) {
            val base = question.groupValues[1]
            val particle = Piece(PieceKind.SUFFIX, "e", label = "question -e", hint = "whether …?", entry = "-e", tags = emptyList(), slot = 10)
            val own = get(fold(base)).filter { r -> r.form.lowercase() == base.lowercase() && src.info(r.lemmaId)?.let { it.pos !in NOT_WORDS } == true }
            val direct = own.map { r ->
                Analysis(listOf(Piece(PieceKind.WORD, r.form, lemmaId = r.lemmaId, tag = r.tag)), round(wordScore(src.info(r.lemmaId), r.form)), if (r.tag != 0) AnalysisSource.TABLES else AnalysisSource.RULES)
            }
            val inner = if (direct.isNotEmpty()) emptyList() else analyse(base, opts)
            return (direct + inner).map { it.copy(pieces = it.pieces + particle, score = round(it.score - QUESTION)) }.take(MAX_RESULTS)
        }
        val typed = normaliseText(nfc(word).trim())
        val original = typed.lowercase()
        val folded = fold(original)
        if (folded.isEmpty() || folded.length != original.length || !LETTERS.matches(folded)) return emptyList()
        val name = typed[0].toString() != typed[0].toString().lowercase() && opts.lemmaId == null
        if (opts.strictAccents) return AnalysisRun(this, src, original, folded, opts, "exact", name).go()
        if (original == folded) return AnalysisRun(this, src, original, folded, opts, "none", name).go()
        val found = AnalysisRun(this, src, original, folded, opts, "exact", name).go()
        return found.ifEmpty { AnalysisRun(this, src, original, folded, opts, "hint", name).go() }
    }
}

private fun normaliseText(s: String): String = s.replace('û', 'ű').replace('õ', 'ő').replace('ô', 'ő').replace('ũ', 'ű')

private class AnalysisRun(
    private val analyser: Analyser,
    private val src: MorphSource,
    original: String,
    private val folded: String,
    private val opts: AnalyseOptions,
    mode: String,
    private val name: Boolean,
) {
    private val memo = HashMap<String, List<Explained>>()
    private val accents = mode == "exact"
    private val hasAccents = mode != "none"
    private val chars = original

    private fun typed(start: Int, end: Int): String = chars.substring(start.coerceAtMost(chars.length), end.coerceAtMost(chars.length))
    private fun info(id: Int): LemmaInfo? = src.info(id)

    private fun accentsFit(form: String, start: Int): Boolean {
        if (!hasAccents) return true
        val f = form.lowercase()
        for (i in f.indices) {
            val at = start + i
            if (at >= chars.length || fold(f[i].toString()) != fold(chars[at].toString())) continue
            if (f[i] == chars[at]) continue
            if (!accents && fold(chars[at].toString()) == chars[at].toString()) continue
            val lengthened = i == f.length - 1 && ((f[i] == 'a' && chars[at] == 'á') || (f[i] == 'e' && chars[at] == 'é'))
            if (!lengthened) return false
        }
        return true
    }

    private fun accentGuesses(form: String, start: Int): Int {
        if (accents) return 0
        val f = form.lowercase()
        var n = 0
        for (i in f.indices) {
            val at = start + i
            if (at < chars.length && fold(f[i].toString()) == chars[at].toString() && f[i] != chars[at]) n++
        }
        return n
    }

    private suspend fun rowsFor(folded: String, start: Int, trim: Int = 0): List<FormRow> =
        analyser.get(folded).filter { r ->
            val info = info(r.lemmaId)
            if (info == null || info.pos in NOT_WORDS) return@filter false
            if (opts.lemmaId != null && r.lemmaId != opts.lemmaId) return@filter false
            accentsFit(if (trim > 0) r.form.dropLast(trim) else r.form, start)
        }

    suspend fun go(): List<Analysis> {
        val results = mutableListOf<Scored>()
        var frontier = listOf(State(folded, 0, emptyList(), 99, null))
        val seen = HashSet<String>()
        val maxWords = opts.maxWords ?: MAX_WORDS
        var depth = 0
        while (depth <= MAX_RULES && frontier.isNotEmpty()) {
            frontier = frontier + frontier.flatMap { takePreverb(it) }
            for (st in frontier) {
                val next = st.steps.firstOrNull()?.suffix?.folded?.take(1) ?: ""
                val explained = explain(st.stem, st.offset, st.need, st.slot, maxWords, st.steps.isNotEmpty(), false, next)
                for (f in explained) {
                    if (st.steps.isEmpty() && st.prefix == null && f.pieces.size == 1) continue
                    if (st.prefix != null && !prefixFits(st, f)) continue
                    val inner = st.steps.firstOrNull()?.suffix
                    val last = f.pieces.last()
                    if (inner?.slot == 2 && last.kind == PieceKind.WORD && info(last.lemmaId!!)?.pos == "name" && inner.label !in NAME_SUFFIXES) continue
                    val pieces = finish(if (st.prefix != null) listOf(st.prefix) + f.pieces else f.pieces, st.steps) ?: continue
                    val rules = st.steps.size * RULE_SUFFIX + st.steps.count { it.suffix.text.length == 1 && it.suffix.label != "-i" } * ONE_LETTER
                    val score = f.score - rules - (if (st.prefix != null) PREVERB else 0.0)
                    if (f.pieces.size > 1 && score < MIN_COMPOUND_SCORE) continue
                    results.add(Scored(score, pieces, if (f.tables) AnalysisSource.TABLES else AnalysisSource.RULES))
                }
            }
            if (depth == MAX_RULES) break
            val nextFrontier = mutableListOf<State>()
            outer@ for (st in frontier) {
                for (s in SUFFIXES) {
                    if (s.slot > st.slot || (s.slot == st.slot && s.slot != 2)) continue
                    if (st.need != null && s.to != st.need) continue
                    if (s.inner && st.steps.isEmpty()) continue
                    for (cand in strip(st, s)) {
                        val key = "${cand.stem}|${cand.offset}|${s.slot}|${s.from}|${s.label}|${cand.steps.size}|${cand.prefix?.text ?: ""}"
                        if (!seen.add(key)) continue
                        nextFrontier.add(cand)
                    }
                }
                if (seen.size > MAX_STATES) break@outer
            }
            frontier = nextFrontier
            depth++
        }

        val unknown = if (opts.lemmaId == null && maxWords > 1 && (results.isEmpty() || name)) unknownWord() else emptyList()
        if (name && results.isNotEmpty()) {
            val top = results.maxOf { it.score }
            for (u in unknown) u.score = top + 0.001 + (u.score - UNKNOWN_SCORE)
        }
        results.addAll(unknown)

        val best = LinkedHashMap<String, Scored>()
        for (r in results) {
            val key = r.pieces.joinToString("+") { "${it.kind.json}:${it.text}:${it.label ?: ""}" }
            val old = best[key]
            if (old == null || old.score < r.score) best[key] = r
        }
        return best.values
            .sortedWith(compareByDescending<Scored> { it.score }.thenBy { it.pieces.size })
            .take(MAX_RESULTS)
            .map { Analysis(it.pieces, round(it.score), it.source) }
    }

    private fun takePreverb(st: State): List<State> {
        if (st.prefix != null || st.offset != 0 || st.need == O || st.need == FIN) return emptyList()
        val out = mutableListOf<State>()
        for ((pf, p, hint) in PREVERB_FOLDED) {
            val n = pf.length
            if (!st.stem.startsWith(pf) || st.stem.length - n < 2) continue
            if (!spellingFits(p, typed(0, n))) continue
            out.add(st.copy(
                stem = st.stem.substring(n),
                offset = n,
                prefix = Piece(PieceKind.PREFIX, p, label = "$p-", hint = "verbal prefix: $hint", entry = if (p in PREVERB_AS_ADVERB) p else "$p-"),
                prefixNeed = st.need,
            ))
        }
        if (st.stem.startsWith("leg") && st.stem.length > 4 && spellingFits("leg", typed(0, 3)) && st.need != VB) {
            out.add(st.copy(stem = st.stem.substring(3), offset = 3, prefix = SUPERLATIVE, prefixNeed = st.need))
        }
        return out
    }

    private fun prefixFits(st: State, f: Explained): Boolean {
        if (f.pieces.size != 1) return false
        val w = f.pieces[0]
        if (st.prefix === SUPERLATIVE) {
            return st.steps.any { it.suffix.label == "-abb" } || "comparative" in (src.tags.getOrNull(w.tag ?: 0) ?: emptyList())
        }
        if (st.steps.any { it.suffix.from == VB || it.suffix.to == VB }) return true
        val cls = formClass(w.lemmaId!!, w.tag ?: 0)
        if (cls == VB || cls == FIN || cls == O) return st.prefixNeed != N || cls != FIN
        return cls == N && (DEVERBAL.containsMatchIn(w.text) || formClass(w.lemmaId, 0) == VB)
    }

    private fun formClass(id: Int, tag: Int): WordClass? {
        val cls = CLASS[info(id)?.pos ?: ""]
        if (tag == 0) return cls
        val tags = src.tags.getOrNull(tag) ?: emptyList()
        if ("adverbial" in tags) return O
        if ("noun-from-verb" in tags || "participle" in tags) return N
        if (tagSlot(tags) == 9) return FIN
        return cls
    }

    private fun strip(st: State, s: Suffix): List<State> {
        val out = mutableListOf<State>()
        val stem = st.stem
        val n = s.folded.length
        fun push(base: String, assimilated: String) {
            if (base.length < 2) return
            if (assimilated.isEmpty() && !soundFits(base, s.sound, s.folded)) return
            out.add(st.copy(
                stem = base,
                steps = listOf(Step(s, st.offset + base.length, st.offset + base.length + n, assimilated)) + st.steps,
                slot = s.slot,
                need = s.from,
            ))
        }
        if (stem.endsWith(s.folded)) push(stem.substring(0, stem.length - n), "")
        if ((s.label == "instrumental" || s.label == "translative") && stem.endsWith(s.folded.substring(1))) {
            val rest = stem.substring(0, stem.length - (n - 1))
            val digraph = DIGRAPHS.firstOrNull { rest.endsWith(it[0] + it) }
            if (digraph != null) push(rest.substring(0, rest.length - digraph.length - 1) + digraph, digraph)
            else if (rest.length >= 3 && rest[rest.length - 1] == rest[rest.length - 2] && rest.last() !in VOWELS) push(rest.dropLast(1), rest.last().toString())
        }
        return out
    }

    private suspend fun explain(stem: String, start: Int, need: WordClass?, maxSlot: Int, words: Int, suffixed: Boolean, part: Boolean, next: String = ""): List<Explained> {
        val key = "$stem|$start|$need|$maxSlot|$words|$suffixed|$part|$next"
        memo[key]?.let { return it }
        val found = explainUncached(stem, start, need, maxSlot, words, suffixed, part, next)
        memo[key] = found
        return found
    }

    private suspend fun explainUncached(stem: String, start: Int, need: WordClass?, maxSlot: Int, words: Int, suffixed: Boolean, part: Boolean, next: String): List<Explained> {
        val out = mutableListOf<Explained>()
        val len = stem.length
        val restrict = opts.lemmaId != null

        fun single(rows: List<FormRow>, ik: Boolean) {
            for (r in rows) {
                val info = info(r.lemmaId)!!
                val cls = formClass(r.lemmaId, r.tag)
                if (cls == null || (need != null && cls != need)) continue
                if (ik && (info.pos != "verb" || r.tag != 0)) continue
                if (restrict && r.tag != 0) continue
                val tags = src.tags.getOrNull(r.tag) ?: emptyList()
                val slot = if (r.tag != 0) tagSlot(tags) else 0
                if (slot == 9 && maxSlot < 99) continue
                if (slot != 0 && slot >= maxSlot) continue
                val text = if (ik) r.form.dropLast(2) else r.form
                if (part && !partOk(info, text)) continue
                val bareSingular = if (tags.size == 1 && tags[0] == "singular") BARE_SINGULAR else 0.0
                if (ik) {
                    out.add(Explained(listOf(Piece(PieceKind.WORD, text, base = r.form, lemmaId = r.lemmaId, tag = r.tag)), wordScore(info, text) - accentGuesses(text, start) * ACCENT_GUESS, false))
                    continue
                }
                val guess = accentGuesses(text, start) * ACCENT_GUESS
                out.add(Explained(listOf(Piece(PieceKind.WORD, text, lemmaId = r.lemmaId, tag = r.tag)), wordScore(info, text) - bareSingular - guess, r.tag != 0))
            }
        }
        single(rowsFor(stem, start), false)
        if (need == VB && suffixed) single(rowsFor(stem + "ik", start, 2), true)
        if (suffixed && next.isNotEmpty() && next[0] in VOWELS && len >= 3 && stem[len - 1] !in VOWELS && stem[len - 2] !in VOWELS) {
            for (v in "oeau") {
                val full = stem.dropLast(1) + v + stem.last()
                for (r in analyser.get(full)) {
                    val info = info(r.lemmaId)
                    if (info == null || r.tag != 0 || info.pos in NOT_WORDS || (opts.lemmaId != null && r.lemmaId != opts.lemmaId)) continue
                    val cls = CLASS[info.pos]
                    if (cls == null || (need != null && cls != need) || !accentsFit(r.form.take(len - 1), start)) continue
                    if (part && !partOk(info, r.form)) continue
                    out.add(Explained(listOf(Piece(PieceKind.WORD, stem, base = r.form, lemmaId = r.lemmaId, tag = 0)), wordScore(info, r.form) - VOWEL_DROP, false))
                }
            }
        }

        if (words > 1) {
            for (j in 2..len - 2) {
                val head = stem.substring(0, j)
                if (head in PREVERB_SET) continue
                val rows = rowsFor(head, start).filter { r -> r.tag == 0 && CLASS[info(r.lemmaId)!!.pos] != null && partOk(info(r.lemmaId)!!, r.form) }
                if (rows.isEmpty()) continue
                val chosen = rows.reduce { a, b -> if (wordScore(info(b.lemmaId), b.form) > wordScore(info(a.lemmaId), a.form)) b else a }
                val text = chosen.form
                val headScore = wordScore(info(chosen.lemmaId), text) - EXTRA_WORD - accentGuesses(text, start) * ACCENT_GUESS
                val headClass = CLASS[info(chosen.lemmaId)!!.pos]
                for (r in explain(stem.substring(j), start + j, need, maxSlot, words - 1, suffixed, true, next)) {
                    val last = r.pieces.last()
                    if (last.tag != null && last.tag != 0 && tagSlot(src.tags.getOrNull(last.tag) ?: emptyList()) == 9 && headClass != O) continue
                    out.add(Explained(listOf(Piece(PieceKind.WORD, text, lemmaId = chosen.lemmaId, tag = 0)) + r.pieces, r.score + headScore, r.tables))
                }
            }
        }
        return out
    }

    private fun partOk(info: LemmaInfo, text: String): Boolean {
        val length = text.length
        if (info.noPart) return false
        if (info.pos == "pron" && fold(text) != "on") return false
        if (info.pos == "adv" && length <= 2) return false
        if (length <= 2 && !(info.rank != 0 && info.rank <= SHORT_PART_RANK)) return false
        return true
    }

    private fun finish(words: List<Piece>, steps: List<Step>): List<Piece>? {
        val out = words.toMutableList()
        var sofar = words.filter { it.kind == PieceKind.WORD }.joinToString("") { it.text }
        for (step in steps) {
            val typed = typed(step.start, step.end)
            if (accents && step.assimilated.isEmpty() && (sofar.endsWith("a") || sofar.endsWith("e"))) {
                val before = chars.getOrNull(step.start - 1)
                if (before != null && fold(before.toString()) == before.toString() && step.suffix.lengthens && (before == 'a' || before == 'e')) return null
                if (before != null && fold(before.toString()) != before.toString() && !step.suffix.lengthens && (before == 'á' || before == 'é') && !(sofar.endsWith("á") || sofar.endsWith("é"))) return null
            }
            val options = SUFFIXES.filter { it.folded == step.suffix.folded && it.label == step.suffix.label && it.slot == step.suffix.slot }
            val fits = options.filter { harmonyFits(sofar, it.harmony) && (step.assimilated.isNotEmpty() || spellingFits(it.text, typed)) }
            val s = fits.firstOrNull() ?: return null
            val text = if (step.assimilated.isNotEmpty()) step.assimilated + s.text.substring(1) else s.text
            out.add(Piece(PieceKind.SUFFIX, text, label = s.label, hint = s.hint, entry = s.entry, tags = s.tags, slot = s.slot))
            sofar += text
        }
        return out
    }

    private fun spellingFits(text: String, typed: String): Boolean {
        if (!hasAccents) return true
        if (accents) return text == typed
        return text.length == typed.length && text.indices.all { i -> text[i] == typed[i] || fold(typed[i].toString()) == typed[i].toString() }
    }

    private fun unknownWord(): List<Scored> {
        val out = mutableListOf<Scored>()
        val n = chars.length
        for (s in SUFFIXES) {
            if (!(s.slot == 5 || s.label == "-ék") || s.text.length < 2) continue
            if (!folded.endsWith(s.folded)) continue
            val len = n - s.folded.length
            if (len < 3) continue
            val stem = typed(0, len)
            val typedEnding = typed(len, n)
            if (!spellingFits(s.text, typedEnding)) continue
            if (!soundFits(fold(stem), s.sound, s.folded) || !harmonyFits(stem, s.harmony)) continue
            if (!name && s.text.length < 3 && !FOREIGN.containsMatchIn(fold(stem))) continue
            out.add(Scored(
                UNKNOWN_SCORE + s.text.length / 10.0,
                listOf(Piece(PieceKind.UNKNOWN, stem), Piece(PieceKind.SUFFIX, s.text, label = s.label, hint = s.hint, entry = s.entry, tags = s.tags, slot = s.slot)),
                AnalysisSource.UNKNOWN,
            ))
        }
        return out
    }
}

// ----------------------------------------------------------------------------- helpers for callers

/** The tags an analysis adds up to: the table form's own plus each suffix's (for rendering English). */
fun analysisTags(a: Analysis, tagSets: List<List<String>>): List<String> {
    val words = a.pieces.filter { it.kind == PieceKind.WORD }
    val own = if (words.isNotEmpty()) tagSets.getOrNull(words.last().tag ?: 0) ?: emptyList() else emptyList()
    return own + a.pieces.flatMap { it.tags ?: emptyList() }
}

/** The number of suffixes and prefixes found by rule (not from an inflection table). */
fun ruleSteps(a: Analysis): Int = a.pieces.count { it.kind == PieceKind.SUFFIX || it.kind == PieceKind.PREFIX }

fun wordPieces(a: Analysis): List<Piece> = a.pieces.filter { it.kind == PieceKind.WORD }
