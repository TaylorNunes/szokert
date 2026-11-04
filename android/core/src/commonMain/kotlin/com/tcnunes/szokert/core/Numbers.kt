package com.tcnunes.szokert.core

/**
 * Numbers: reads number words (ezerszázhatvan, kétezer-tizenhat; accents optional) and digits
 * (1160, 1 160, "5." for 5th, 1160-ban), and writes them out in Hungarian and English.
 * A line-for-line port of src/lib/numbers.ts; core_cases.json ("numbers") checks both.
 */

data class NumberPart(val text: String, val value: Long)

data class NumberCard(
    val value: Long,
    val ordinal: Boolean,
    val fromDigits: Boolean,
    val digits: String,
    val hungarian: String,
    val hungarianOrdinal: String,
    val english: String,
    val englishOrdinal: String,
    val parts: List<NumberPart>,
    /** An ending after the number, folded; explained by the word analyser. */
    val ending: String? = null,
    /** The number's last word (hatvan), then its last group (ezerszázhatvan). */
    val lastWords: List<String>,
)

const val MAX_NUMBER = 999_999_999_999L
private const val MAX_ENDING = 8

private val UNITS = listOf("", "egy", "kettő", "három", "négy", "öt", "hat", "hét", "nyolc", "kilenc")
private val UNITS_BEFORE = listOf("", "egy", "két", "három", "négy", "öt", "hat", "hét", "nyolc", "kilenc")
private val TENS = listOf("", "tíz", "húsz", "harminc", "negyven", "ötven", "hatvan", "hetven", "nyolcvan", "kilencven")
private val TENS_BEFORE = listOf("", "tizen", "huszon", "harminc", "negyven", "ötven", "hatvan", "hetven", "nyolcvan", "kilencven")
private val SCALES = listOf(1_000_000_000L to "milliárd", 1_000_000L to "millió", 1_000L to "ezer")

private fun groupWords(n: Int, before: Boolean): List<String> {
    val out = mutableListOf<String>()
    val h = n / 100
    val t = (n % 100) / 10
    val u = n % 10
    if (h != 0) {
        if (h > 1) out.add(UNITS_BEFORE[h])
        out.add("száz")
    }
    if (t != 0) out.add(if (u != 0) TENS_BEFORE[t] else TENS[t])
    if (u != 0) out.add((if (before) UNITS_BEFORE else UNITS)[u])
    return out
}

private fun hungarianGroups(n: Long): List<MutableList<String>> {
    if (n == 0L) return listOf(mutableListOf("nulla"))
    val groups = mutableListOf<MutableList<String>>()
    var rest = n
    for ((scale, word) in SCALES) {
        val g = (rest / scale).toInt()
        rest %= scale
        if (g == 0) continue
        groups.add(if (g == 1 && scale == 1_000L) mutableListOf(word) else (groupWords(g, true) + word).toMutableList())
    }
    if (rest != 0L) groups.add(groupWords(rest.toInt(), false).toMutableList())
    return groups
}

private fun joinGroups(groups: List<List<String>>, n: Long): String = groups.joinToString(if (n > 2000) "-" else "") { it.joinToString("") }

fun hungarianNumber(n: Long): String = joinGroups(hungarianGroups(n), n)

private val ORDINAL_LAST = linkedMapOf(
    "nulla" to "nulladik", "egy" to "egyedik", "kettő" to "kettedik", "két" to "kettedik", "három" to "harmadik",
    "négy" to "negyedik", "öt" to "ötödik", "hat" to "hatodik", "hét" to "hetedik", "nyolc" to "nyolcadik",
    "kilenc" to "kilencedik", "tíz" to "tizedik", "húsz" to "huszadik", "harminc" to "harmincadik",
    "negyven" to "negyvenedik", "ötven" to "ötvenedik", "hatvan" to "hatvanadik", "hetven" to "hetvenedik",
    "nyolcvan" to "nyolcvanadik", "kilencven" to "kilencvenedik", "száz" to "századik", "ezer" to "ezredik",
    "millió" to "milliomodik", "milliárd" to "milliárdodik",
)

fun hungarianOrdinal(n: Long): String {
    if (n == 1L) return "első"
    if (n == 2L) return "második"
    val groups = hungarianGroups(n)
    val last = groups.last()
    last[last.size - 1] = ORDINAL_LAST.getValue(last.last())
    return joinGroups(groups, n)
}

private val EN_UNITS = listOf("", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen")
private val EN_TENS = listOf("", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety")
private val EN_SCALES = listOf(1_000_000_000L to "billion", 1_000_000L to "million", 1_000L to "thousand")

private fun englishGroup(n: Int): List<String> {
    val out = mutableListOf<String>()
    val h = n / 100
    val r = n % 100
    if (h != 0) out.addAll(listOf(EN_UNITS[h], "hundred"))
    if (r >= 20) out.add(EN_TENS[r / 10] + (if (r % 10 != 0) "-" + EN_UNITS[r % 10] else ""))
    else if (r != 0) out.add(EN_UNITS[r])
    return out
}

fun englishNumber(n: Long): String {
    if (n == 0L) return "zero"
    val out = mutableListOf<String>()
    var rest = n
    for ((scale, word) in EN_SCALES) {
        val g = (rest / scale).toInt()
        rest %= scale
        if (g != 0) {
            out.addAll(englishGroup(g))
            out.add(word)
        }
    }
    out.addAll(englishGroup(rest.toInt()))
    return out.joinToString(" ")
}

private val EN_ORDINAL = mapOf("one" to "first", "two" to "second", "three" to "third", "five" to "fifth", "eight" to "eighth", "nine" to "ninth", "twelve" to "twelfth")

fun englishOrdinal(n: Long): String =
    Regex("[a-z]+$").replace(englishNumber(n)) { m ->
        val w = m.value
        EN_ORDINAL[w] ?: if (w.endsWith("y")) w.dropLast(1) + "ieth" else w + "th"
    }

private fun digitGroups(n: Long): String {
    val s = n.toString()
    return if (s.length <= 4) s else s.reversed().chunked(3).joinToString(" ").reversed()
}

fun numberParts(n: Long): List<NumberPart> {
    if (n == 0L) return listOf(NumberPart("nulla", 0))
    val parts = mutableListOf<NumberPart>()
    var rest = n
    for ((scale, word) in SCALES) {
        val g = (rest / scale).toInt()
        rest %= scale
        if (g != 0) parts.add(NumberPart(if (g == 1 && scale == 1_000L) word else groupWords(g, true).joinToString("") + word, g * scale))
    }
    val h = (rest / 100).toInt()
    if (h != 0) parts.add(NumberPart(groupWords(h * 100, false).joinToString(""), h * 100L))
    if (rest % 100 != 0L) parts.add(NumberPart(groupWords((rest % 100).toInt(), false).joinToString(""), rest % 100))
    return parts
}

// ----------------------------------------------------------------------------- reading

private enum class TokenKind { UNIT, TEEN, TEN, HUNDRED, SCALE, ZERO }

private class Token(val folded: String, val value: Long, val kind: TokenKind, val needsUnit: Boolean = false, val ordinal: Boolean = false, val alone: Boolean = false)

private val TOKENS: List<Token> = buildList {
    fun tok(word: String, value: Long, kind: TokenKind, needsUnit: Boolean = false, ordinal: Boolean = false, alone: Boolean = false) =
        add(Token(fold(word), value, kind, needsUnit, ordinal, alone))
    tok("nulla", 0, TokenKind.ZERO)
    tok("nulladik", 0, TokenKind.ZERO, ordinal = true)
    UNITS.forEachIndexed { i, w -> if (i != 0) tok(w, i.toLong(), TokenKind.UNIT) }
    tok("két", 2, TokenKind.UNIT)
    tok("első", 1, TokenKind.UNIT, ordinal = true, alone = true)
    tok("második", 2, TokenKind.UNIT, ordinal = true, alone = true)
    val unitValues = mapOf("egy" to 1, "kettő" to 2, "két" to 2, "három" to 3, "négy" to 4, "öt" to 5, "hat" to 6, "hét" to 7, "nyolc" to 8, "kilenc" to 9)
    for ((w, ord) in ORDINAL_LAST) unitValues[w]?.let { tok(ord, it.toLong(), TokenKind.UNIT, ordinal = true) }
    tok("tizen", 10, TokenKind.TEEN, needsUnit = true)
    tok("huszon", 20, TokenKind.TEEN, needsUnit = true)
    tok("tíz", 10, TokenKind.TEN)
    tok("tizedik", 10, TokenKind.TEN, ordinal = true)
    tok("húsz", 20, TokenKind.TEN)
    tok("huszadik", 20, TokenKind.TEN, ordinal = true)
    TENS.forEachIndexed { i, w ->
        if (i >= 3) {
            tok(w, i * 10L, TokenKind.TEN)
            tok(ORDINAL_LAST.getValue(w), i * 10L, TokenKind.TEN, ordinal = true)
        }
    }
    tok("száz", 100, TokenKind.HUNDRED)
    tok("századik", 100, TokenKind.HUNDRED, ordinal = true)
    for ((scale, word) in SCALES) {
        tok(word, scale, TokenKind.SCALE)
        tok(ORDINAL_LAST.getValue(word), scale, TokenKind.SCALE, ordinal = true)
    }
}
private val MAX_TOKEN = TOKENS.maxOf { it.folded.length }

private fun evaluate(tokens: List<Token>): Long? {
    if (tokens.isEmpty()) return null
    if (tokens.withIndex().any { (i, t) -> (t.ordinal && i < tokens.size - 1) || ((t.alone || t.kind == TokenKind.ZERO) && tokens.size > 1) }) return null
    var total = 0L
    var group = 0L
    var lastScale = Long.MAX_VALUE
    var stage = 0
    var pending = false
    for (t in tokens) {
        if (pending && t.kind != TokenKind.UNIT) return null
        when (t.kind) {
            TokenKind.ZERO -> return 0
            TokenKind.UNIT -> {
                if (stage >= 3) return null
                group += t.value
                stage = 3
                pending = false
            }
            TokenKind.TEEN, TokenKind.TEN -> {
                if (stage >= 2) return null
                group += t.value
                stage = 2
                pending = t.needsUnit
            }
            TokenKind.HUNDRED -> {
                if (stage >= 1 && !(stage == 3 && group < 10)) return null
                group = (if (group != 0L) group else 1L) * 100
                stage = 1
            }
            TokenKind.SCALE -> {
                if (t.value >= lastScale) return null
                total += (if (group != 0L) group else 1L) * t.value
                lastScale = t.value
                group = 0
                stage = 0
            }
        }
    }
    if (pending) return null
    return total + group
}

private fun tokenise(s: String, from: Int = 0, acc: List<Token> = emptyList(), out: MutableList<List<Token>> = mutableListOf()): List<List<Token>> {
    if (from == s.length) {
        out.add(acc)
        return out
    }
    for (n in minOf(MAX_TOKEN, s.length - from) downTo 1) {
        val piece = s.substring(from, from + n)
        for (t in TOKENS) if (t.folded == piece) tokenise(s, from + n, acc + t, out)
    }
    return out
}

private class Read(val value: Long, val tokens: List<Token>, val length: Int)

private fun readWords(folded: String): Read? {
    for (end in folded.length downTo 1) {
        if (folded.length - end > MAX_ENDING) break
        for (tokens in tokenise(folded.substring(0, end))) {
            val value = evaluate(tokens)
            if (value != null && value <= MAX_NUMBER) return Read(value, tokens, end)
        }
    }
    return null
}

private fun lastWords(n: Long, ordinal: Boolean): List<String> {
    val group = (if (ordinal) hungarianOrdinal(n) else hungarianNumber(n)).split("-").last()
    val tokens = hungarianGroups(n).last()
    var last = tokens.last()
    if (ordinal) last = if (n == 1L) "első" else if (n == 2L) "második" else ORDINAL_LAST.getValue(last)
    return listOf(last, group).distinct()
}

private fun card(value: Long, ordinal: Boolean, fromDigits: Boolean, ending: String?): NumberCard = NumberCard(
    value = value,
    ordinal = ordinal,
    fromDigits = fromDigits,
    digits = digitGroups(value),
    hungarian = hungarianNumber(value),
    hungarianOrdinal = hungarianOrdinal(value),
    english = englishNumber(value),
    englishOrdinal = englishOrdinal(value),
    parts = numberParts(value),
    ending = ending,
    lastWords = lastWords(value, ordinal),
)

private val DIGITS = Regex("^(\\d{1,3}(?:[  .]\\d{3})+|\\d{1,12})(\\.)?(?:-(\\p{L}{1,8}))?$")
private val GROUP_SEPARATORS = Regex("[  .]")
private val ASCII_LETTERS = Regex("^[a-z]+$")

/**
 * A number typed as digits or as words of at least two parts; single number words (hat, száz)
 * are ordinary searches. Null when the text isn't a number.
 */
fun parseNumber(raw: String): NumberCard? {
    val text = nfc(raw).trim()
    val digits = DIGITS.find(text)
    if (digits != null) {
        val value = GROUP_SEPARATORS.replace(digits.groupValues[1], "").toLongOrNull() ?: return null
        if (value > MAX_NUMBER) return null
        val ending = digits.groupValues[3].takeIf { it.isNotEmpty() }?.let { fold(it) }
        return card(value, digits.groupValues[2].isNotEmpty(), true, ending)
    }
    val folded = fold(text).replace("-", "")
    if (!ASCII_LETTERS.matches(folded)) return null
    val read = readWords(folded) ?: return null
    if (read.tokens.size < 2) return null
    val ordinal = read.tokens.last().ordinal
    val ending = folded.substring(read.length).takeIf { it.isNotEmpty() }
    return card(read.value, ordinal, false, ending)
}
