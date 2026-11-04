package com.tcnunes.szokert.core

/**
 * Hungarian and English lookup, and how the two are combined. A line-for-line port of search.ts:
 * android/db's GoldenParityTest checks both give the same results for hundreds of queries.
 */

data class Result(
    val lemmaId: Int,
    val lemma: Lemma,
    /** How the searched form breaks down into this entry plus endings. */
    val analyses: List<Analysis>,
    /** Matched with the accents exactly as typed. */
    val exact: Boolean,
    /** Found by the word analyser (or English de-inflection) rather than directly. */
    val guessed: Boolean,
    /** For English lookups: index of the sense whose gloss matched. */
    val sense: Int? = null,
)

data class SearchResponse(
    val query: String,
    val results: List<Result>,
    /** Words of a multi-word query, so each can be looked up. */
    val tokens: List<String>,
)

data class EnglishResponse(
    /** The English term that matched (after de-inflection), or the normalised query. */
    val term: String,
    val results: List<Result>,
    /** The query itself was in the index (not reached by de-inflection). */
    val exact: Boolean,
    /** The best match has the term leading its gloss ("house" in "house, building"). */
    val strong: Boolean,
)

enum class Lang { HU, EN }

data class ResultSection(
    val lang: Lang,
    /** For EN: the English term that matched. */
    val term: String,
    val results: List<Result>,
    /** For EN: more entries whose definitions contain every query word, shown after [results]. */
    val definitions: List<DefinitionMatch> = emptyList(),
)

/** An entry with a sense whose gloss contains every word of the query; loaded later with [loadDefinitions]. */
data class DefinitionMatch(val lemmaId: Int, val sense: Int)

data class NumberResult(
    val card: NumberCard,
    /** How the ending after the number breaks down (hatvan + -ban), when there is one. */
    val ending: Analysis? = null,
    /** What the number with its ending means: "in 1160", "1160 times". */
    val english: String? = null,
)

data class CombinedResponse(
    val query: String,
    val sections: List<ResultSection>,
    val tokens: List<String>,
    /** Other headwords starting or ending with the query, most common first. */
    val partial: List<PartialMatch>,
    /** The query as a number (1160, ezerszázhatvan), shown first. */
    val number: NumberResult? = null,
    /** How the word is built (compounds, derivations), best first. */
    val parts: List<Analysis> = emptyList(),
    /** Show the parts before the Hungarian section (it is empty or only has guesses). */
    val partsFirst: Boolean = false,
)

private const val MAX_RESULTS = 12
private val FORM_OF = Regex("(?<![A-Za-z0-9_])(form|spelling|misspelling) of(?![A-Za-z0-9_])")
private val AFFIX_POS = setOf("suffix", "prefix", "infix")

private class Hit(val row: FormRow, val analysis: Analysis? = null)

private class Group(var steps: Int) {
    val hits = mutableListOf<Hit>()
    var exact = false
    var head = false
}

private suspend fun DictionarySource.hitsFor(word: String, accentsTyped: Boolean): List<Hit> {
    val lower = word.lowercase()
    val rows = forms(fold(word))
    val exact = rows.filter { it.form.lowercase() == lower }
    val chosen = if (accentsTyped && exact.isNotEmpty()) exact else rows
    return chosen.map { Hit(it) }
}

/** The word analyser's view of the dictionary; null for a database without the info table. */
suspend fun DictionarySource.morphSource(): MorphSource? {
    val info = runCatching { lemmaInfo() }.getOrNull() ?: return null
    val tagSets = tags()
    val source = this
    return object : MorphSource {
        override suspend fun forms(folded: String): List<FormRow> = source.forms(folded)
        override fun info(lemmaId: Int): LemmaInfo? = info.getOrNull(lemmaId)
        override val tags: List<List<String>> = tagSets
    }
}

/** A fresh analyser (it caches lookups for one search), or null without lemma info. */
suspend fun DictionarySource.newAnalyser(): Analyser? = morphSource()?.let { Analyser(it) }

private val CASE_TAG_SET = CASES.map { it.tag }.filter { it != "nominative" }.toSet()
private val INFLECTION_TAGS = CASE_TAG_SET + setOf(
    "possessive", "possessed-single", "possessed-many", "first-person", "second-person", "third-person",
    "plural", "indicative", "conditional", "subjunctive", "past", "definite", "infinitive", "comparative", "object-second-person",
)

/** Does a rule split of a table form say what its tags say (órám: óra + -m "my" for first-person possessive)? */
private fun splitAgrees(a: Analysis, tags: List<String>): Boolean {
    val suffixes = a.pieces.filter { it.kind == PieceKind.SUFFIX }
    if (suffixes.isEmpty() || a.pieces.any { it.kind == PieceKind.PREFIX || it.kind == PieceKind.UNKNOWN }) return false
    if (suffixes.any { it.tags.isNullOrEmpty() }) return false
    val pieceTags = suffixes.flatMap { it.tags!! }.toSet()
    val own = tags.toSet()
    for (t in pieceTags) if (t !in own && t != "singular" && t != "present" && t != "indefinite") return false
    for (t in tags) if (t in INFLECTION_TAGS && t !in pieceTags) return false
    return true
}

/** The pieces of a dictionary form of an entry: órám → óra + -m "my". Forms the rules can't split stay one piece. */
suspend fun formAnalysis(analyser: Analyser?, form: String, lemma: Lemma, lemmaId: Int, tagIdx: Int, tagSets: List<List<String>>): Analysis? {
    val tags = tagSets.getOrNull(tagIdx) ?: emptyList()
    val word = Piece(PieceKind.WORD, form, lemmaId = lemmaId, tag = tagIdx)
    // A case label links to its suffix (inessive → -ban).
    fun grammar(parts: List<Part>): List<Piece> = parts.map { p ->
        val entry = SUFFIXES.firstOrNull { it.slot == 5 && it.label == p.label }?.entry
        Piece(PieceKind.GRAMMAR, p.label, label = p.label, hint = p.hint, entry = entry)
    }
    if (isBaseForm(tags)) {
        val labels = describe(tags).filter { it.hint == null }
        if (labels.isEmpty() && form == lemma.w) return null
        return Analysis(listOf(word.copy(tag = 0)) + grammar(labels), 0.0, AnalysisSource.TABLES)
    }
    val english = renderEnglish(lemma, tags, form)
    val split = analyser?.analyse(form, AnalyseOptions(lemmaId = lemmaId, maxWords = 1, strictAccents = true))?.firstOrNull { splitAgrees(it, tags) }
    val pieces = split?.pieces ?: (listOf(word) + grammar(describe(tags)))
    return Analysis(pieces, 0.0, AnalysisSource.TABLES, english)
}

/** The table-form word of an analysis split into pieces too (bizonytalanságaink → bizonytalanság + -aink). */
private suspend fun DictionarySource.expandTableForm(analyser: Analyser, a: Analysis, tagSets: List<List<String>>): Analysis {
    val i = a.pieces.indexOfFirst { it.kind == PieceKind.WORD && it.tag != null && it.tag != 0 }
    if (i < 0) return a
    val w = a.pieces[i]
    val lemma = lemma(w.lemmaId!!) ?: return a
    val inner = formAnalysis(analyser, w.text, lemma, w.lemmaId, w.tag!!, tagSets)
    if (inner == null || inner.pieces.any { it.kind == PieceKind.GRAMMAR }) return a
    return a.copy(pieces = a.pieces.subList(0, i) + inner.pieces + a.pieces.subList(i + 1, a.pieces.size))
}

/** English for an analysis of one entry: its tags plus the suffixes' ("in my house"). */
private fun analysisEnglish(a: Analysis, lemma: Lemma, tagSets: List<List<String>>): String? {
    if (a.pieces.any { it.kind == PieceKind.PREFIX || (it.kind == PieceKind.SUFFIX && it.tags.isNullOrEmpty()) }) return null
    val w = wordPieces(a)[0]
    return renderEnglish(lemma, analysisTags(a, tagSets), w.text)
}

suspend fun DictionarySource.search(raw: String): SearchResponse = search(raw, newAnalyser())

suspend fun DictionarySource.search(raw: String, analyser: Analyser?): SearchResponse {
    val query = cleanQuery(raw)
    val tokens = if (' ' in query) TOKEN.findAll(query).map { it.value }.distinct().toList() else emptyList()
    if (query.isEmpty()) return SearchResponse(query, emptyList(), tokens)

    val accentsTyped = hasAccents(query)
    var hits = hitsFor(query, accentsTyped)
    var guessed = false
    if (hits.isEmpty() && tokens.isEmpty() && analyser != null) {
        // Not a dictionary form: entries the word analyser explains it with (one word plus endings).
        val single = analyser.analyse(query).filter { a -> wordPieces(a).size == 1 && a.pieces.none { it.kind == PieceKind.UNKNOWN } }
        val fewest = single.minOfOrNull { ruleSteps(it) }
        hits = single.filter { ruleSteps(it) == fewest }.map { a ->
            val w = wordPieces(a)[0]
            Hit(FormRow(w.text, w.lemmaId!!, w.tag ?: 0), a)
        }
        guessed = hits.isNotEmpty()
    }

    val tagSets = tags()
    val lower = query.lowercase()

    // Group rows by lemma; rank before fetching lemma records.
    val byLemma = LinkedHashMap<Int, Group>()
    for (h in hits) {
        val steps = h.analysis?.let { ruleSteps(it) } ?: 0
        val g = byLemma.getOrPut(h.row.lemmaId) { Group(steps) }
        g.hits.add(h)
        if (h.analysis == null && h.row.form.lowercase() == lower) g.exact = true
        if (h.analysis == null && h.row.tag == 0) g.head = true
        g.steps = minOf(g.steps, steps)
    }
    val preRanked = byLemma.entries
        .sortedWith(compareBy<Map.Entry<Int, Group>> { it.value.steps }.thenByDescending { it.value.exact }.thenByDescending { it.value.head })
        .take(MAX_RESULTS * 2)

    val scored = mutableListOf<Pair<Result, Double>>()
    for ((lemmaId, g) in preRanked) {
        val lemma = lemma(lemmaId) ?: continue
        val analyses = mutableListOf<Analysis>()
        val seen = HashSet<String>()
        for (hit in g.hits) {
            val a: Analysis? = if (hit.analysis != null) {
                val expanded = if (analyser != null) expandTableForm(analyser, hit.analysis, tagSets) else hit.analysis
                analysisEnglish(hit.analysis, lemma, tagSets)?.let { expanded.copy(english = it) } ?: expanded
            } else {
                formAnalysis(analyser, hit.row.form, lemma, lemmaId, hit.row.tag, tagSets)
            }
            if (a == null) continue
            val key = a.pieces.joinToString("+") { "${it.kind.json}:${it.text}:${it.label ?: ""}" }
            if (!seen.add(key)) continue
            analyses.add(a)
        }
        var score = 0.0
        if (g.exact) score += 100
        if (g.head) score += 10
        score -= g.steps * 30
        score += minOf(lemma.s.size, 6) + (if (lemma.t != null) 3 else 0) + (if (lemma.ex != null) 2 else 0) + frequencyBonus(lemma.fr)
        if (lemma.pos == "name") score -= 6
        if (lemma.pos == "character") score -= 15
        if (lemma.pos in AFFIX_POS && !query.startsWith("-")) score -= 8
        if (lemma.s.all { FORM_OF.containsMatchIn(it.g) }) score -= 4
        scored.add(Result(lemmaId, lemma, analyses, g.exact, guessed) to score)
    }
    val results = scored.sortedWith(compareByDescending<Pair<Result, Double>> { it.second }.thenBy { it.first.lemmaId }).map { it.first }
    return SearchResponse(query, results.take(MAX_RESULTS), tokens)
}

// ----------------------------------------------------------------------------- word parts

/** How sure a split of a word that has its own entry must be to show. */
const val CONFIDENT_SCORE = -12.0
private const val CONFIDENT_COMPOUND = -11.0
private const val COMPOUND_VS_ENTRY = 6.5
private const val MAX_PARTS = 10
private const val MAX_EXPAND_DEPTH = 4

/** Is an analysis about how the word is built (compound, derivation, prefix), not just its endings? */
private fun buildsWord(a: Analysis): Boolean {
    if (wordPieces(a).size > 1) return true
    return a.pieces.any { it.kind == PieceKind.PREFIX || it.kind == PieceKind.UNKNOWN || (it.kind == PieceKind.SUFFIX && it.slot == 2 && it.tags?.contains("comparative") != true) }
}

private fun partsPieces(word: String, c: List<LemmaPart>): List<Piece>? {
    val bare = c.map { it.word.removePrefix("-").removeSuffix("-") }
    if (fold(bare.joinToString("")) != fold(word)) return null
    return c.mapIndexed { i, part ->
        when {
            part.word.startsWith("-") -> {
                val s = suffixByEntry(part.word)
                Piece(PieceKind.SUFFIX, bare[i], label = s?.label ?: part.word, hint = s?.hint, entry = part.word, slot = s?.slot ?: 2, tags = emptyList())
            }
            part.word.endsWith("-") -> Piece(PieceKind.PREFIX, bare[i], label = part.word, entry = part.word)
            part.lemmaId >= 0 -> Piece(PieceKind.WORD, part.word, lemmaId = part.lemmaId, tag = 0)
            else -> Piece(PieceKind.UNKNOWN, part.word)
        }
    }
}

private suspend fun DictionarySource.expandWiktionary(pieces: List<Piece>, trail: MutableList<String>, depth: Int = 0): List<Piece> {
    if (depth >= MAX_EXPAND_DEPTH) return pieces
    val out = mutableListOf<Piece>()
    for (p in pieces) {
        if (p.kind != PieceKind.WORD || (p.tag != null && p.tag != 0)) {
            out.add(p)
            continue
        }
        val lemma = runCatching { lemma(p.lemmaId!!) }.getOrNull()
        val parts = lemma?.c?.let { partsPieces(p.text, it) }
        if (parts == null) {
            out.add(p)
            continue
        }
        trail.add(p.text)
        out.addAll(expandWiktionary(parts, trail, depth + 1))
    }
    return out
}

data class Found(
    val lemmaId: Int,
    val lemma: Lemma,
    /** The query is this entry's own dictionary form (not reached by the analyser). */
    val direct: Boolean,
    /** …with the accents as typed (hat is not hát). */
    val exact: Boolean = false,
    /** How the query breaks down into this entry, from its result card. */
    val analysis: Analysis? = null,
)

/** The Parts section: the ways the word is built from smaller words and affixes, best first. */
suspend fun DictionarySource.partsFor(query: String, analyser: Analyser, found: List<Found>): List<Analysis> {
    val q = cleanQuery(query)
    if (q.isEmpty() || ' ' in q || parseNumber(q) != null) return emptyList()
    val hasEntry = found.any { it.direct }
    val tagSets = tags()
    val out = mutableListOf<Analysis>()

    for (f in found.filter { it.direct && it.exact && it.lemma.c != null }) {
        val base = f.analysis ?: Analysis(listOf(Piece(PieceKind.WORD, f.lemma.w, lemmaId = f.lemmaId, tag = 0)), 0.0, AnalysisSource.TABLES)
        val pieces = base.pieces.map { if (it.kind == PieceKind.WORD && it.lemmaId == f.lemmaId) it.copy(tag = 0, text = f.lemma.w) else it }.filter { it.kind != PieceKind.GRAMMAR }
        val trail = mutableListOf<String>()
        val expanded = expandWiktionary(pieces, trail)
        if (trail.isNotEmpty()) out.add(Analysis(expanded, 0.0, AnalysisSource.WIKTIONARY, trail = trail))
    }

    var analyses = analyser.analyse(q, AnalyseOptions(strictAccents = hasEntry)).filter { buildsWord(it) }
    if (hasEntry) {
        val own = found.filter { it.direct }.map { it.lemmaId }.toSet()
        val ownWords = found.filter { it.direct }.map { fold(it.lemma.w) }.toSet()
        val info = runCatching { lemmaInfo() }.getOrNull()
        val entryScore = found.filter { it.direct }.maxOf { -log10Exact((it.lemma.fr ?: 0).takeIf { r -> r != 0 }?.toDouble() ?: 200_000.0) }
        analyses = analyses.filter { a ->
            val words = wordPieces(a)
            if (words.size > 1 && (a.score < CONFIDENT_COMPOUND || a.score < entryScore - COMPOUND_VS_ENTRY)) return@filter false
            if (a.score < CONFIDENT_SCORE) return@filter false
            if (words.any { it.text.length <= 2 || info?.getOrNull(it.lemmaId!!)?.pos == "name" }) return@filter false
            if (words.size != 1) return@filter true
            val stem = fold(a.pieces.subList(0, a.pieces.indexOf(words[0]) + 1).joinToString("") { it.base ?: it.text })
            words[0].lemmaId !in own && stem !in ownWords
        }
    }
    analyses.forEachIndexed { i, original ->
        var a = expandTableForm(analyser, original, tagSets)
        if (i < 3) {
            val trail = mutableListOf<String>()
            val pieces = expandWiktionary(a.pieces, trail)
            if (trail.isNotEmpty()) a = a.copy(pieces = pieces, trail = trail, source = AnalysisSource.WIKTIONARY)
        }
        out.add(a)
    }

    val seen = HashSet<String>()
    return out.filter { a -> seen.add(a.pieces.joinToString("+") { "${it.kind.json}:${fold(it.text)}" }) }.take(MAX_PARTS)
}

// ----------------------------------------------------------------------------- English → Hungarian

suspend fun DictionarySource.searchEnglish(raw: String): EnglishResponse {
    val query = normalizeEnglish(cleanQuery(raw))
    val empty = EnglishResponse(query, emptyList(), exact = false, strong = false)
    if (query.isEmpty()) return empty

    var term = query
    var rows = english(fold(term))
    if (rows.isEmpty()) {
        for (base in deinflect(query)) {
            rows = english(fold(base))
            if (rows.isNotEmpty()) {
                term = base
                break
            }
        }
    }
    if (rows.isEmpty()) return empty

    val exact = term == query
    val results = rows.take(MAX_RESULTS).mapNotNull { row ->
        lemma(row.lemmaId)?.let { Result(row.lemmaId, it, emptyList(), exact, guessed = !exact, sense = row.sense) }
    }
    return EnglishResponse(term, results, exact, strong = exact && rows[0].position == 0)
}

// ----------------------------------------------------------------------------- words in definitions

private const val MAX_DEFINITIONS = 200

/**
 * Senses found in every list, one per lemma (its first, which is its best: rows are ordered by
 * frequency rank, then sense, then lemma id in every list).
 */
fun intersectWordRows(lists: List<List<WordRow>>): List<DefinitionMatch> {
    if (lists.isEmpty() || lists.any { it.isEmpty() }) return emptyList()
    val sorted = lists.sortedBy { it.size }
    val others = sorted.drop(1).map { l -> l.toHashSet() }
    val seen = HashSet<Int>()
    val out = mutableListOf<DefinitionMatch>()
    for (row in sorted[0]) {
        if (row.lemmaId in seen || !others.all { row in it }) continue
        seen.add(row.lemmaId)
        out.add(DefinitionMatch(row.lemmaId, row.sense))
    }
    return out
}

/** Entries with a sense containing every English word of the query ("young horse" → csikó). */
suspend fun DictionarySource.searchDefinitions(raw: String): List<DefinitionMatch> {
    val keys = textWordKeys(cleanQuery(raw))
    if (keys.isEmpty()) return emptyList()
    return intersectWordRows(keys.map { words(it) })
}

/** Load [count] definition matches starting at [from] as result cards with the matching sense marked. */
suspend fun DictionarySource.loadDefinitions(matches: List<DefinitionMatch>, from: Int, count: Int): List<Result> =
    matches.drop(from).take(count).mapNotNull { m ->
        lemma(m.lemmaId)?.let { Result(m.lemmaId, it, emptyList(), exact = false, guessed = false, sense = m.sense) }
    }

// ----------------------------------------------------------------------------- both directions

private fun glossMentions(lemma: Lemma, term: String): Boolean {
    val re = Regex("(^|[^\\p{L}])" + Regex.escape(term) + "($|[^\\p{L}])", setOf(RegexOption.IGNORE_CASE))
    return lemma.s.any { re.containsMatchIn(it.g) }
}

/**
 * Order the Hungarian and English sections: the stronger match goes first, Hungarian on a tie.
 * Hungarian is strong when the query is a dictionary form as typed, English when the query
 * leads a gloss. Definition matches join the English section after its own results, leaving out
 * entries already shown; an English section with nothing else ranks below any Hungarian match.
 */
fun rankSections(hu: SearchResponse, en: EnglishResponse?, definitions: List<DefinitionMatch> = emptyList()): List<ResultSection> {
    val huGuessed = hu.results.isNotEmpty() && hu.results[0].guessed
    val huExact = hu.results.any { it.exact && !it.guessed }
    // A Hungarian analyser guess is noise when the word is English ("houses").
    val keepHu = !(huGuessed && en?.results?.isNotEmpty() == true)
    // A Hungarian word glossed with the same English word is a loan ("house" = house music): English first.
    val loan = huExact && en?.strong == true && glossMentions(hu.results[0].lemma, normalizeEnglish(hu.query))
    // Exact Hungarian 3; accent-folded only (car → cár) 1.5, below an exact English term; analyser guess 1.
    val huScore = when {
        !keepHu || hu.results.isEmpty() -> 0.0
        huExact && !loan -> 3.0
        huGuessed -> 1.0
        else -> 1.5
    }
    val huSection = ResultSection(Lang.HU, hu.query, if (keepHu) hu.results else emptyList())
    val shown = (huSection.results + (en?.results ?: emptyList())).map { it.lemmaId }.toSet()
    val extra = if (en == null) emptyList() else definitions.filter { it.lemmaId !in shown }.take(MAX_DEFINITIONS)
    val enSection = ResultSection(Lang.EN, en?.term ?: "", en?.results ?: emptyList(), extra)
    val enScore = when {
        en != null && en.results.isNotEmpty() -> if (en.strong) 3.0 else if (en.exact) 2.0 else 1.0
        extra.isNotEmpty() -> 0.5
        else -> 0.0
    }
    val ordered = if (huScore >= enScore) listOf(huSection, enSection) else listOf(enSection, huSection)
    return ordered.filter { it.results.isNotEmpty() || it.definitions.isNotEmpty() }
}

/**
 * Look the query up as Hungarian and as English, like Takoboto does for Latin-script input.
 * Accented letters mean Hungarian, so English is only tried for unaccented queries.
 */
suspend fun DictionarySource.searchBoth(raw: String): CombinedResponse {
    val query = cleanQuery(raw)
    val card = parseNumber(raw)
    val analyser = runCatching { newAnalyser() }.getOrNull()
    // Digits are a number, not a word in either language.
    val english = !hasAccents(query) && card?.fromDigits != true
    val hu = if (card?.fromDigits == true) SearchResponse(query, emptyList(), emptyList()) else search(raw, analyser)
    val en = if (english) searchEnglish(raw) else null
    val definitions = if (english) definitionsOrEmpty(raw) else emptyList()
    val (starts, ends) = partialRows(raw)
    val sections = rankSections(hu, en, definitions)
    val shown = sections.flatMap { s -> s.results.map { it.lemmaId } }.toSet()
    // Extras: a failure must not hide the main results.
    val number = card?.let { extraOrNull { numberResult(it, analyser) } }
    var parts = emptyList<Analysis>()
    if (card == null && analyser != null) {
        val found = hu.results.map { Found(it.lemmaId, it.lemma, direct = !it.guessed, exact = it.exact, analysis = it.analyses.firstOrNull()) }
        parts = extraOrNull { partsFor(query, analyser, found) } ?: emptyList()
        // An English word (children) isn't an unknown word with a Hungarian ending (childr + -en).
        if (sections.firstOrNull()?.lang == Lang.EN) parts = parts.filter { it.source == AnalysisSource.WIKTIONARY }
    }
    val huSection = sections.firstOrNull { it.lang == Lang.HU }
    val partsFirst = huSection == null || huSection.results.firstOrNull()?.guessed == true
    return CombinedResponse(hu.query, sections, hu.tokens, rankPartial(hu.query, starts, ends, shown), number, parts, partsFirst)
}

private suspend fun <T> extraOrNull(block: suspend () -> T): T? =
    try {
        block()
    } catch (e: Exception) {
        if (e is kotlinx.coroutines.CancellationException) throw e
        null
    }

/** The number card, with its ending explained; null when the ending isn't a Hungarian ending. */
private suspend fun DictionarySource.numberResult(card: NumberCard, analyser: Analyser?): NumberResult? {
    val endingText = card.ending ?: return NumberResult(card)
    var ending: Analysis? = null
    for (word in card.lastWords) {
        val r = search(word + endingText, analyser)
        ending = r.results.flatMap { it.analyses }.firstOrNull { a -> a.pieces.any { it.kind == PieceKind.SUFFIX } }
        if (ending != null) break
    }
    if (ending == null) return null
    val last = ending.pieces.last { it.kind == PieceKind.SUFFIX }
    val n = if (card.ordinal) "the ${card.digits}${ordinalSuffix(card.value)}" else card.digits
    val hint = (last.hint ?: "").split(Regex("[,;(]"))[0].trim()
    val english = when {
        last.slot == 5 && last.label == "accusative" -> "$n (object)"
        last.slot == 5 && hint.isNotEmpty() -> "$hint $n"
        last.label == "-szor" -> "$n times"
        else -> null
    }
    return NumberResult(card, ending, english)
}

private fun ordinalSuffix(n: Long): String {
    if (n % 100 in 11..13) return "th"
    return listOf("th", "st", "nd", "rd").getOrNull((n % 10).toInt()) ?: "th"
}

/** An extra, like partial matches: a missing table (a database from before this index) must not hide the main results. */
private suspend fun DictionarySource.definitionsOrEmpty(raw: String): List<DefinitionMatch> =
    try {
        searchDefinitions(raw)
    } catch (e: Exception) {
        if (e is kotlinx.coroutines.CancellationException) throw e
        emptyList()
    }
