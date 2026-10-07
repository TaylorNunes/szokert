package com.tcnunes.szokert.core

/**
 * English inflection for the renderings in Render.kt: verb forms, noun plurals and adjective
 * comparison. A line-for-line port of inflect.ts; CoreCasesTest checks both give the same results.
 */

/** [base, past, past participle]. */
val IRREGULAR_VERBS: List<List<String>> = listOf(
    listOf("arise", "arose", "arisen"), listOf("awake", "awoke", "awoken"), listOf("bear", "bore", "borne"),
    listOf("beat", "beat", "beaten"), listOf("become", "became", "become"), listOf("begin", "began", "begun"),
    listOf("bend", "bent", "bent"), listOf("bet", "bet", "bet"), listOf("bid", "bid", "bid"),
    listOf("bind", "bound", "bound"), listOf("bite", "bit", "bitten"), listOf("bleed", "bled", "bled"),
    listOf("blow", "blew", "blown"), listOf("break", "broke", "broken"), listOf("breed", "bred", "bred"),
    listOf("bring", "brought", "brought"), listOf("broadcast", "broadcast", "broadcast"), listOf("build", "built", "built"),
    listOf("burst", "burst", "burst"), listOf("buy", "bought", "bought"), listOf("cast", "cast", "cast"),
    listOf("catch", "caught", "caught"), listOf("choose", "chose", "chosen"), listOf("cling", "clung", "clung"),
    listOf("come", "came", "come"), listOf("cost", "cost", "cost"), listOf("creep", "crept", "crept"),
    listOf("cut", "cut", "cut"), listOf("deal", "dealt", "dealt"), listOf("dig", "dug", "dug"),
    listOf("do", "did", "done"), listOf("draw", "drew", "drawn"), listOf("drink", "drank", "drunk"),
    listOf("drive", "drove", "driven"), listOf("eat", "ate", "eaten"), listOf("fall", "fell", "fallen"),
    listOf("feed", "fed", "fed"), listOf("feel", "felt", "felt"), listOf("fight", "fought", "fought"),
    listOf("find", "found", "found"), listOf("flee", "fled", "fled"), listOf("fling", "flung", "flung"),
    listOf("fly", "flew", "flown"), listOf("forbid", "forbade", "forbidden"), listOf("forecast", "forecast", "forecast"),
    listOf("foresee", "foresaw", "foreseen"), listOf("forget", "forgot", "forgotten"), listOf("forgive", "forgave", "forgiven"),
    listOf("freeze", "froze", "frozen"), listOf("get", "got", "gotten"), listOf("give", "gave", "given"),
    listOf("go", "went", "gone"), listOf("grind", "ground", "ground"), listOf("grow", "grew", "grown"),
    listOf("hang", "hung", "hung"), listOf("have", "had", "had"), listOf("hear", "heard", "heard"),
    listOf("hide", "hid", "hidden"), listOf("hit", "hit", "hit"), listOf("hold", "held", "held"),
    listOf("hurt", "hurt", "hurt"), listOf("keep", "kept", "kept"), listOf("kneel", "knelt", "knelt"),
    listOf("know", "knew", "known"), listOf("lay", "laid", "laid"), listOf("lead", "led", "led"),
    listOf("leap", "leapt", "leapt"), listOf("leave", "left", "left"), listOf("lend", "lent", "lent"),
    listOf("let", "let", "let"), listOf("light", "lit", "lit"), listOf("lose", "lost", "lost"),
    listOf("make", "made", "made"), listOf("mean", "meant", "meant"), listOf("meet", "met", "met"),
    listOf("mislead", "misled", "misled"), listOf("mistake", "mistook", "mistaken"), listOf("misunderstand", "misunderstood", "misunderstood"),
    listOf("overcome", "overcame", "overcome"), listOf("oversee", "oversaw", "overseen"), listOf("overtake", "overtook", "overtaken"),
    listOf("overthrow", "overthrew", "overthrown"), listOf("pay", "paid", "paid"), listOf("put", "put", "put"),
    listOf("quit", "quit", "quit"), listOf("read", "read", "read"), listOf("rid", "rid", "rid"),
    listOf("ride", "rode", "ridden"), listOf("ring", "rang", "rung"), listOf("rise", "rose", "risen"),
    listOf("run", "ran", "run"), listOf("say", "said", "said"), listOf("see", "saw", "seen"),
    listOf("seek", "sought", "sought"), listOf("sell", "sold", "sold"), listOf("send", "sent", "sent"),
    listOf("set", "set", "set"), listOf("sew", "sewed", "sewn"), listOf("shake", "shook", "shaken"),
    listOf("shed", "shed", "shed"), listOf("shine", "shone", "shone"), listOf("shoot", "shot", "shot"),
    listOf("show", "showed", "shown"), listOf("shrink", "shrank", "shrunk"), listOf("shut", "shut", "shut"),
    listOf("sing", "sang", "sung"), listOf("sink", "sank", "sunk"), listOf("sit", "sat", "sat"),
    listOf("sleep", "slept", "slept"), listOf("slide", "slid", "slid"), listOf("sling", "slung", "slung"),
    listOf("speak", "spoke", "spoken"), listOf("speed", "sped", "sped"), listOf("spend", "spent", "spent"),
    listOf("spin", "spun", "spun"), listOf("spit", "spat", "spat"), listOf("split", "split", "split"),
    listOf("spread", "spread", "spread"), listOf("spring", "sprang", "sprung"), listOf("stand", "stood", "stood"),
    listOf("steal", "stole", "stolen"), listOf("stick", "stuck", "stuck"), listOf("sting", "stung", "stung"),
    listOf("stink", "stank", "stunk"), listOf("stride", "strode", "stridden"), listOf("strike", "struck", "struck"),
    listOf("string", "strung", "strung"), listOf("strive", "strove", "striven"), listOf("swear", "swore", "sworn"),
    listOf("sweep", "swept", "swept"), listOf("swell", "swelled", "swollen"), listOf("swim", "swam", "swum"),
    listOf("swing", "swung", "swung"), listOf("take", "took", "taken"), listOf("teach", "taught", "taught"),
    listOf("tear", "tore", "torn"), listOf("tell", "told", "told"), listOf("think", "thought", "thought"),
    listOf("throw", "threw", "thrown"), listOf("thrust", "thrust", "thrust"), listOf("tread", "trod", "trodden"),
    listOf("undergo", "underwent", "undergone"), listOf("understand", "understood", "understood"), listOf("undertake", "undertook", "undertaken"),
    listOf("undo", "undid", "undone"), listOf("uphold", "upheld", "upheld"), listOf("upset", "upset", "upset"),
    listOf("wake", "woke", "woken"), listOf("wear", "wore", "worn"), listOf("weave", "wove", "woven"),
    listOf("weep", "wept", "wept"), listOf("win", "won", "won"), listOf("wind", "wound", "wound"),
    listOf("withdraw", "withdrew", "withdrawn"), listOf("withhold", "withheld", "withheld"), listOf("withstand", "withstood", "withstood"),
    listOf("write", "wrote", "written"),
)
private val VERB_TABLE = IRREGULAR_VERBS.associateBy { it[0] }

/** Verbs whose past depends on the meaning (lie: lay/lied); their past forms are left unrendered. */
private val AMBIGUOUS_PAST = setOf("lie")

/** Two-syllable verbs stressed on the last syllable, which double it: prefer → preferred. */
private val DOUBLING = setOf(
    "admit", "commit", "compel", "control", "deter", "emit", "equip", "excel", "expel", "incur",
    "occur", "omit", "patrol", "permit", "prefer", "propel", "rebel", "recur", "refer", "regret",
    "submit", "transfer", "transmit",
)

private val PLURAL_TABLE = mapOf(
    "child" to "children", "person" to "people", "foot" to "feet", "tooth" to "teeth", "goose" to "geese",
    "mouse" to "mice", "louse" to "lice", "ox" to "oxen", "sheep" to "sheep", "fish" to "fish",
    "deer" to "deer", "series" to "series", "species" to "species", "aircraft" to "aircraft", "knife" to "knives",
    "wife" to "wives", "life" to "lives", "leaf" to "leaves", "half" to "halves", "wolf" to "wolves",
    "shelf" to "shelves", "thief" to "thieves", "loaf" to "loaves", "calf" to "calves", "potato" to "potatoes",
    "tomato" to "tomatoes", "hero" to "heroes", "echo" to "echoes", "crisis" to "crises", "thesis" to "theses",
    "analysis" to "analyses", "phenomenon" to "phenomena", "criterion" to "criteria", "nucleus" to "nuclei", "fungus" to "fungi",
    "bacterium" to "bacteria",
)
/** Words ending in -man that aren't compounds of man. */
private val NOT_MAN = setOf("human", "german", "roman", "shaman", "talisman", "caiman", "ottoman")

/** [positive, comparative, superlative]. */
private val ADJECTIVE_TABLE = listOf(
    listOf("good", "better", "best"), listOf("well", "better", "best"), listOf("bad", "worse", "worst"),
    listOf("ill", "worse", "worst"), listOf("far", "farther", "farthest"), listOf("many", "more", "most"),
    listOf("much", "more", "most"), listOf("little", "smaller", "smallest"),
).associateBy { it[0] }

private const val VOWELS = "aeiou"
private val VOWEL_GROUP = Regex("[aeiouy]+")

private fun isVowel(c: Char?): Boolean = c != null && c in VOWELS

/** Vowel groups, counting y and ignoring a silent final e: big 1, nice 1, happy 2, visit 2. */
fun syllables(word: String): Int {
    val w = if (word.length > 3 && word.endsWith("e") && !word.endsWith("ee")) word.dropLast(1) else word
    return VOWEL_GROUP.findAll(w).count()
}

/** Consonant-vowel-consonant ending of a one-syllable word (stop, big), whose consonant doubles. */
private fun doubles(word: String): Boolean {
    if (word in DOUBLING) return true
    val n = word.length
    if (n < 3 || syllables(word) != 1) return false
    val a = word[n - 3]
    val b = word[n - 2]
    val c = word[n - 1]
    return !isVowel(a) && isVowel(b) && !isVowel(c) && c !in "wxy"
}

private fun consonantY(word: String): Boolean =
    word.length > 1 && word.endsWith("y") && !isVowel(word[word.length - 2])

private fun String.endsWithAny(vararg endings: String) = endings.any { endsWith(it) }

/** he/she form: sees, watches, tries, goes. */
fun thirdPerson(verb: String): String = when {
    verb == "have" -> "has"
    verb.endsWithAny("s", "x", "z", "ch", "sh", "o") -> verb + "es"
    consonantY(verb) -> verb.dropLast(1) + "ies"
    else -> verb + "s"
}

private fun regularPast(verb: String): String = when {
    verb.endsWith("e") -> verb + "d"
    consonantY(verb) -> verb.dropLast(1) + "ied"
    doubles(verb) -> verb + verb.last() + "ed"
    else -> verb + "ed"
}

fun past(verb: String): String? =
    if (verb in AMBIGUOUS_PAST) null else VERB_TABLE[verb]?.get(1) ?: regularPast(verb)

fun pastParticiple(verb: String): String? =
    if (verb in AMBIGUOUS_PAST) null else VERB_TABLE[verb]?.get(2) ?: regularPast(verb)

/** seeing, making, dying, stopping. */
fun ing(verb: String): String = when {
    verb.endsWith("ie") -> verb.dropLast(2) + "ying"
    verb.endsWith("e") && verb != "be" && !verb.endsWithAny("ee", "ye", "oe") -> verb.dropLast(1) + "ing"
    doubles(verb) -> verb + verb.last() + "ing"
    else -> verb + "ing"
}

/** houses, children, cities, boxes; firemen. Inflects the last word of a phrase. */
fun plural(noun: String): String {
    val i = noun.lastIndexOf(' ')
    return noun.substring(0, i + 1) + pluralWord(noun.substring(i + 1))
}

private fun pluralWord(word: String): String {
    PLURAL_TABLE[word]?.let { return it }
    return when {
        word.endsWith("man") && word !in NOT_MAN -> word.dropLast(3) + "men"
        word.endsWithAny("s", "x", "z", "ch", "sh") -> word + "es"
        consonantY(word) -> word.dropLast(1) + "ies"
        else -> word + "s"
    }
}

private fun compare(adjective: String, which: Int): String {
    ADJECTIVE_TABLE[adjective]?.let { return it[which] }
    val suffix = if (which == 1) "er" else "est"
    val word = if (which == 1) "more" else "most"
    val n = syllables(adjective)
    if (n == 1) {
        if (adjective.endsWith("e")) return adjective + suffix.substring(1)
        if (doubles(adjective)) return adjective + adjective.last() + suffix
        return adjective + suffix
    }
    if (n == 2 && consonantY(adjective)) return adjective.dropLast(1) + "i" + suffix
    return "$word $adjective"
}

/** bigger, nicer, happier, more beautiful, better. */
fun comparative(adjective: String): String = compare(adjective, 1)

/** biggest, nicest, happiest, most beautiful, best. */
fun superlative(adjective: String): String = compare(adjective, 2)

/** "a" or "an" for a word, by its first sound as far as the spelling shows. */
fun article(word: String): String = when {
    listOf("hour", "honest", "honor", "honour", "heir").any { word.startsWith(it) } -> "an"
    listOf("uni", "use", "usu", "eu", "one", "once").any { word.startsWith(it) } -> "a"
    isVowel(word.firstOrNull()) -> "an"
    else -> "a"
}
