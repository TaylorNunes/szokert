package com.tcnunes.szokert.core

/**
 * A short English rendering of an inflected form, built from its tags and the lemma's first
 * suitable gloss: láttalak → "I saw you", házamban → "in my house", nagyobb → "bigger".
 * Returns null whenever the result would be a guess. A line-for-line port of render.ts;
 * CoreCasesTest checks both give the same results for every tag set.
 */

/** Forms these tags appear on are too unusual to render (passives, -é possessor forms, suffix entries…). */
private val BLOCKED = setOf(
    "passive", "impersonal", "predicative", "diminutive", "demonstrative", "morpheme", "in-compounds",
    "clitic", "misspelling", "formal", "informal", "second-person-semantically", "not-comparable",
)

/** Senses with these labels are skipped when choosing the gloss. */
private val SKIPPED_SENSES = setOf("obsolete", "archaic", "rare", "dialectal", "proscribed", "nonstandard", "slang")

private val SUBJECTS = listOf("I", "you", "he/she", "we", "you all", "they")
private val OBJECTS = listOf("me", "you", "him/her", "us", "you all", "them")
private val POSSESSORS = listOf("my", "your", "his/her", "our", "your", "their")
private val BE_PRESENT = listOf("am", "are", "is", "are", "are", "are")
private val BE_PAST = listOf("was", "were", "was", "were", "were", "were")
private val IMPERATIVE = listOf("let me #", "#!", "let him/her #", "let's #", "#! (you all)", "let them #")

/** A head ending in one of these takes "something" when the form has no definite object. */
private val PREPOSITIONS = setOf("at", "for", "to", "on", "about", "with", "after", "into", "of", "from", "in")

/** Phrasal-verb particles: the object goes before them (give it up). */
private val PARTICLES = setOf("up", "down", "out", "off", "away", "back")
private val OBJECT_WORDS = listOf(" someone or something", " something or someone", " someone", " somebody", " something")

/** "(at something …", "(for)": a preposition that belongs to the verb. */
private val PREPOSITION_NOTE = Regex("^\\((at|for|to|on|about|with|after|into|of|from)( something| someone| somebody|\\))")
private val VALID_HEAD = Regex("[a-z]+(?:[ -][a-z]+)*")
private val QUOTED = Regex("“([^”]+)”")
private val LEADING_NOTE = Regex("^\\([^)]*\\) *")
private val ARTICLE = Regex("^(a|an|the) ")
private val MAX_WORDS = mapOf("verb" to 4, "noun" to 3, "adj" to 1)
private val DELIMITERS = listOf(",", ";", "(", ":", " or ")

/** {definite} is "the house" / "my houses"; {indefinite} is "a house" / "houses". */
private val CASE_PHRASES = mapOf(
    "accusative" to "{definite} (object)",
    "dative" to "to/for {definite}",
    "instrumental" to "with {definite}",
    "causal-final" to "for {definite}",
    "translative" to "becoming {indefinite}",
    "terminative" to "as far as {definite}",
    "essive-formal" to "as {indefinite}",
    "inessive" to "in {definite}",
    "superessive" to "on {definite}",
    "adessive" to "at {definite}",
    "illative" to "into {definite}",
    "sublative" to "onto {definite}",
    "allative" to "to {definite}",
    "elative" to "out of {definite}",
    "delative" to "about {definite}",
    "ablative" to "from {definite}",
)
private val CASE_TAGS = CASES.map { it.tag }.filter { it != "nominative" }.toSet()

/** The gloss behind "alternative form of gyermek (“(ones') child”)", or the gloss itself. */
private fun resolveFormOf(gloss: String): String? {
    if (!gloss.contains("form of")) return gloss
    val quoted = QUOTED.find(gloss) ?: return null
    return LEADING_NOTE.replaceFirst(quoted.groupValues[1], "")
}

/** The word or phrase a gloss is rendered from: "to look (at something…)" → "look at", "house, building" → "house". */
fun glossHead(gloss: String, kind: String): String? {
    val g = resolveFormOf(gloss) ?: return null
    if (g.startsWith("to ") != (kind == "verb")) return null
    var end = g.length
    for (d in DELIMITERS) {
        val i = g.indexOf(d)
        if (i >= 0 && i < end) end = i
    }
    var head = g.substring(0, end).jsTrim()
    if (kind == "verb") {
        head = head.drop(3)
        var changed = true
        while (changed) {
            changed = false
            for (w in OBJECT_WORDS) {
                if (head.endsWith(w)) {
                    head = head.dropLast(w.length)
                    changed = true
                }
            }
        }
        val note = PREPOSITION_NOTE.find(g.substring(end))
        if (note != null && !head.contains(' ')) head += " " + note.groupValues[1]
    } else if (ARTICLE.containsMatchIn(head)) {
        // "an important person": a description rather than a noun, usually an adjective used as one (nagy).
        return null
    }
    return if (VALID_HEAD.matches(head) && head.split(' ').size <= MAX_WORDS.getValue(kind)) head else null
}

private class Head(val head: String, val sense: Sense)

/** The first sense of the right kind (verbs: "to …"), and its head; null if that head isn't usable. */
private fun headOf(lemma: Lemma, kind: String): Head? {
    for (sense in lemma.s) {
        if (sense.t?.any { it in SKIPPED_SENSES } == true) continue
        val g = resolveFormOf(sense.g) ?: continue
        if (g.startsWith("to ") != (kind == "verb")) continue
        val head = glossHead(sense.g, kind)
        return if (head != null) Head(head, sense) else null
    }
    return null
}

/** Applies an inflection to the first word of a verb phrase: "look at" → "looked at". */
private fun inflectFirst(head: String, inflect: (String) -> String?): String? {
    val i = head.indexOf(' ')
    val first = if (i < 0) head else head.substring(0, i)
    val done = inflect(first) ?: return null
    return done + head.substring(first.length)
}

private fun withObject(phrase: String?, obj: String): String? {
    if (phrase == null || obj.isEmpty()) return phrase
    val words = phrase.split(' ')
    if (words.size > 1 && words.last() in PARTICLES) {
        return (words.dropLast(1) + obj + words.last()).joinToString(" ")
    }
    return "$phrase $obj"
}

private fun isBe(head: String) = head == "be" || head.startsWith("be ")

private fun transitive(sense: Sense): Boolean {
    val t = sense.t ?: emptyList()
    return "intransitive" !in t || "transitive" in t || "ambitransitive" in t
}

private fun renderVerb(head: String, sense: Sense, tags: List<String>): String? {
    val person = personIndex(tags)
    val potential = tags.has("potential")
    val be = isBe(head)
    val mood = listOf("indicative", "conditional", "subjunctive").find { it in tags }
    val tense = listOf("present", "past", "future").find { it in tags }

    if (mood != null && tense != null) {
        if (person < 0) return null
        var obj = ""
        if (!be) {
            obj = when {
                tags.has("object-second-person") -> "you"
                tags.has("definite") -> "it"
                head.substring(head.lastIndexOf(' ') + 1) in PREPOSITIONS -> "something"
                else -> ""
            }
        }
        val base = withObject(head, obj)
        val subject = SUBJECTS[person] + " "
        val pp = withObject(inflectFirst(head, ::pastParticiple), obj)
        val key = "$mood $tense"
        if (potential) {
            return when (key) {
                "indicative present" -> subject + "can " + base
                "indicative past", "conditional present" -> subject + "could " + base
                "conditional past" -> pp?.let { subject + "could have " + it }
                else -> null
            }
        }
        return when (key) {
            "indicative present" -> {
                val verb = if (be) BE_PRESENT[person] + head.drop(2) else withObject(if (person == 2) inflectFirst(head, ::thirdPerson) else head, obj)
                verb?.let { subject + it }
            }
            "indicative past" -> {
                val verb = if (be) BE_PAST[person] + head.drop(2) else withObject(inflectFirst(head, ::past), obj)
                verb?.let { subject + it }
            }
            "indicative future" -> subject + "will " + base
            "conditional present" -> subject + "would " + base
            "conditional past" -> pp?.let { subject + "would have " + it }
            "subjunctive present" -> base?.let { IMPERATIVE[person].replaceFirst("#", it) }
            else -> null
        }
    }

    if (tags.has("infinitive")) {
        val verb = if (potential) "be able to $head" else head
        return if (person >= 0) "for ${OBJECTS[person]} to $verb" else "to $verb"
    }

    val pp = inflectFirst(head, ::pastParticiple)
    val passive = { phrase: String -> if (pp != null && !be && transitive(sense)) phrase + pp else null }
    if (tags.has("noun-from-verb")) return inflectFirst(head, ::ing)
    if (tags.has("causative")) return if (be) null else "make someone $head"
    if (tags.has("adverbial", "participle")) return if (potential) null else inflectFirst(head, ::ing)
    if (tags.has("privative")) return passive("that cannot be ")
    if (tags.has("participle")) {
        if (tags.has("present")) return if (potential) passive("that can be ") else inflectFirst(head, ::ing)
        if (tags.has("past")) return if (potential) null else pp
        if (tags.has("future")) return passive("to be ")
    }
    return null
}

private fun renderNoun(head: String, sense: Sense, tags: List<String>, form: String, stepCase: String?): String? {
    val possessive = tags.has("possessive")
    val person = personIndex(tags)
    if (possessive && person < 0) return null
    val many = if (possessive) tags.has("possessed-many") else tags.has("plural")
    val cases = tags.filter { it in CASE_TAGS }.toMutableList()
    if (stepCase != null) cases.add(stepCase)
    if (cases.size > 1) return null
    val t = sense.t ?: emptyList()
    val uncountable = "uncountable" in t && "countable" !in t
    if (many && uncountable) return null
    val word = if (many) plural(head) else head

    if (cases.isEmpty()) {
        if (possessive) return "${POSSESSORS[person]} $word"
        // The nominative singular is the dictionary form; bare "singular" and házaké are -é possessor forms.
        if (!many || form.endsWith("é") || form.endsWith("éi")) return null
        return word
    }
    val phrase = CASE_PHRASES[cases[0]] ?: return null
    val definite = "${if (possessive) POSSESSORS[person] else "the"} $word"
    val indefinite = if (possessive) definite else if (many || uncountable) word else "${article(word)} $word"
    return phrase.replaceFirst("{definite}", definite).replaceFirst("{indefinite}", indefinite)
}

private fun renderAdjective(head: String, tags: List<String>): String? {
    val grammar = tags.filter { it !in SKIPPED_SENSES }
    if (grammar.size != 1) return null
    return when (grammar[0]) {
        "comparative" -> comparative(head)
        "superlative" -> "the " + superlative(head)
        else -> null
    }
}

/**
 * English for one analysis of a search hit. `steps` are the suffix-stripper's steps; only a single
 * case ending on a noun is supported (házam + -ban → "in my house").
 */
fun renderEnglish(lemma: Lemma, tags: List<String>, form: String, steps: List<Step> = emptyList()): String? {
    if (steps.size > 1 || steps.any { it.tag == null }) return null
    if (tags.any { it in BLOCKED }) return null
    val kind = lemma.pos.takeIf { it == "verb" || it == "noun" || it == "adj" } ?: return null
    if (steps.isNotEmpty() && kind != "noun") return null
    val h = headOf(lemma, kind) ?: return null
    return when (kind) {
        "verb" -> renderVerb(h.head, h.sense, tags)
        "noun" -> renderNoun(h.head, h.sense, tags, form, steps.firstOrNull()?.tag)
        else -> renderAdjective(h.head, tags)
    }
}
