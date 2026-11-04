package com.tcnunes.szokert.core

import com.ibm.icu.text.Collator
import com.ibm.icu.util.ULocale
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** The cases in scripts/fixtures/core_cases.json, generated from the TypeScript functions. */
class CoreCasesTest {
    private val cases = Fixtures.json("core_cases.json").jsonObject

    @BeforeTest
    fun useIcu() {
        val icu = Collator.getInstance(ULocale("hu"))
        hungarianOrder = Comparator { a, b -> icu.compare(a, b) }
    }

    private fun group(name: String) = cases.getValue(name).jsonArray.map { it.jsonObject }

    private val JsonElement.str: String get() = jsonPrimitive.content
    private val JsonElement.strOrNull: String? get() = if (this is JsonNull) null else jsonPrimitive.content

    private fun partsJson(parts: List<Part>) = parts.map { listOf(it.label, it.hint) }

    private fun expectedParts(e: JsonElement) = e.jsonArray.map { p -> p.jsonArray.let { listOf(it[0].str, it[1].strOrNull) } }

    /** The analyser over scripts/fixtures/morph_source.json, as core_cases.test.ts builds it. */
    private fun morphAnalyser(): Analyser {
        val fixture = Fixtures.json("morph_source.json").jsonObject
        val tagSets = fixture.getValue("tags").jsonArray.map { t -> t.str.let { if (it.isEmpty()) emptyList() else it.split(' ') } }
        val lemmas = fixture.getValue("lemmas").jsonArray.map { it.jsonArray }
        val byFolded = LinkedHashMap<String, MutableList<FormRow>>()
        for (r in fixture.getValue("forms").jsonArray) {
            val a = r.jsonArray
            byFolded.getOrPut(fold(a[0].str)) { mutableListOf() }.add(FormRow(a[0].str, a[1].jsonPrimitive.int, a[2].jsonPrimitive.int))
        }
        return Analyser(object : MorphSource {
            override suspend fun forms(folded: String) = byFolded[folded] ?: emptyList()
            override fun info(lemmaId: Int) = lemmas.getOrNull(lemmaId)?.let { LemmaInfo(it[1].str, it[2].jsonPrimitive.int, it[3].jsonPrimitive.int == 1) }
            override val tags = tagSets
        })
    }

    private fun JsonElement.intOrNull(): Int? = if (this is JsonNull) null else jsonPrimitive.int

    @Test
    fun morph() = kotlinx.coroutines.runBlocking {
        val analyser = morphAnalyser()
        for (c in group("morph")) {
            val input = c.getValue("input").str
            val expected = c.getValue("analyses").jsonArray.map { a ->
                val o = a.jsonObject
                Triple(o.getValue("score").jsonPrimitive.double, o.getValue("source").str, o.getValue("pieces").jsonArray.map { p ->
                    val x = p.jsonArray
                    listOf(x[0].str, x[1].str, x[2].strOrNull, x[3].intOrNull()?.toString(), x[4].intOrNull()?.toString(), x[5].strOrNull, x[6].strOrNull)
                })
            }
            val actual = analyser.analyse(input).map { a ->
                Triple(a.score, a.source.json, a.pieces.map { listOf(it.kind.json, it.text, it.base, it.lemmaId?.toString(), it.tag?.toString(), it.label, it.entry) })
            }
            assertEquals(expected.map { it.second to it.third }, actual.map { it.second to it.third }, input)
            expected.zip(actual).forEach { (e, a) -> assertEquals(e.first, a.first, 1e-9, input) }
        }
        for (c in group("tableSplits")) {
            val form = c.getValue("form").str
            val expected = c.getValue("pieces").jsonArray.map { a -> a.jsonArray.map { p -> p.jsonArray.let { listOf(it[0].str, it[1].str, it[2].strOrNull) } } }
            val actual = analyser.analyse(form, AnalyseOptions(lemmaId = c.getValue("lemmaId").jsonPrimitive.int, maxWords = 1, strictAccents = true))
                .map { a -> a.pieces.map { listOf(it.kind.json, it.text, it.label) } }
            assertEquals(expected, actual, form)
        }
    }

    @Test
    fun numbers() {
        for (c in group("numbers")) {
            val input = c.getValue("input").str
            val expected = c.getValue("output")
            val actual = parseNumber(input)
            if (expected is JsonNull) {
                assertEquals(null, actual, input)
                continue
            }
            val o = expected.jsonObject
            assertEquals(
                listOf(
                    o.getValue("value").jsonPrimitive.content, o.getValue("ordinal").jsonPrimitive.boolean.toString(),
                    o.getValue("fromDigits").jsonPrimitive.boolean.toString(), o.getValue("digits").str, o.getValue("hungarian").str,
                    o.getValue("hungarianOrdinal").str, o.getValue("english").str, o.getValue("englishOrdinal").str,
                    o["ending"]?.strOrNull, o.getValue("lastWords").jsonArray.map { it.str }.toString(),
                    o.getValue("parts").jsonArray.map { p -> p.jsonObject.let { it.getValue("text").str + ":" + it.getValue("value").jsonPrimitive.content } }.toString(),
                ),
                listOf(
                    actual!!.value.toString(), actual.ordinal.toString(), actual.fromDigits.toString(), actual.digits, actual.hungarian,
                    actual.hungarianOrdinal, actual.english, actual.englishOrdinal, actual.ending, actual.lastWords.toString(),
                    actual.parts.map { it.text + ":" + it.value }.toString(),
                ),
                input,
            )
        }
    }

    @Test
    fun english() {
        for (c in group("deinflect")) {
            assertEquals(c.getValue("output").jsonArray.map { it.str }, deinflect(c.getValue("input").str), c.toString())
        }
        for (c in group("normalizeEnglish")) {
            assertEquals(c.getValue("output").str, normalizeEnglish(c.getValue("input").str), c.toString())
        }
    }

    @Test
    fun queries() {
        for (c in group("cleanQuery")) {
            assertEquals(c.getValue("output").str, cleanQuery(c.getValue("input").str), c.toString())
        }
        for (c in group("partialKey")) {
            assertEquals(c.getValue("output").strOrNull, partialKey(c.getValue("input").str), c.toString())
        }
    }

    @Test
    fun frequency() {
        for (c in group("frequency")) {
            val rank = c.getValue("rank").jsonPrimitive.int
            assertEquals(c.getValue("bonus").jsonPrimitive.double, frequencyBonus(rank), "bonus $rank")
            val expected = (c.getValue("commonness") as? JsonObject)?.let { o ->
                Commonness(o.getValue("label").str, o.getValue("tag").str, o.getValue("title").str)
            }
            assertEquals(expected, commonness(rank), "commonness $rank")
        }
    }

    @Test
    fun describeTagSets() {
        for (c in group("describe")) {
            val tags = c.getValue("tags").str.let { if (it.isEmpty()) emptyList() else it.split(" ") }
            assertEquals(expectedParts(c.getValue("parts")), partsJson(describe(tags)), tags.toString())
            assertEquals(c.getValue("base").jsonPrimitive.boolean, isBaseForm(tags), tags.toString())
        }
    }

    @Test
    fun glossaryText() {
        for (c in group("emphasisRuns")) {
            val expected = c.getValue("output").jsonArray.map { r ->
                Run(r.jsonObject.getValue("text").str, r.jsonObject.getValue("em").jsonPrimitive.boolean)
            }
            assertEquals(expected, emphasisRuns(c.getValue("input").str), c.toString())
        }
        for (c in group("labelName")) {
            assertEquals(c.getValue("output").str, labelName(c.getValue("input").str))
        }
    }

    @Test
    fun partialRanking() {
        fun rows(e: JsonElement) = e.jsonArray.map { r ->
            val a = r.jsonArray
            HeadRow(a[0].str, a[1].jsonPrimitive.int, a[2].str, a[3].jsonPrimitive.int, a[4].str)
        }
        for (c in group("rankPartial")) {
            val expected = c.getValue("output").jsonArray.map { m ->
                val a = m.jsonArray
                Triple(a[0].jsonPrimitive.int, a[1].jsonPrimitive.boolean, a[2].jsonPrimitive.boolean)
            }
            val exclude = c.getValue("exclude").jsonArray.map { it.jsonPrimitive.int }.toSet()
            val actual = rankPartial(c.getValue("query").str, rows(c.getValue("starts")), rows(c.getValue("ends")), exclude)
                .map { Triple(it.lemmaId, it.start, it.end) }
            assertEquals(expected, actual, c.getValue("query").str)
        }
    }

    @Test
    fun englishInflection() {
        for (c in group("inflectVerbs")) {
            val v = c.getValue("input").str
            val expected = c.getValue("output").jsonArray.map { it.strOrNull }
            assertEquals(expected, listOf(thirdPerson(v), past(v), pastParticiple(v), ing(v)), v)
        }
        for (c in group("plural")) assertEquals(c.getValue("output").str, plural(c.getValue("input").str))
        for (c in group("compare")) {
            val a = c.getValue("input").str
            assertEquals(c.getValue("output").jsonArray.map { it.str }, listOf(comparative(a), superlative(a)), a)
        }
        for (c in group("article")) assertEquals(c.getValue("output").str, article(c.getValue("input").str))
    }

    @Test
    fun glossHeads() {
        for (c in group("glossHead")) {
            val gloss = c.getValue("gloss").str
            assertEquals(c.getValue("output").strOrNull, glossHead(gloss, c.getValue("kind").str), gloss)
        }
    }

    @Test
    fun renderEveryTagSet() {
        val tagSets = group("describe").map { d -> d.getValue("tags").str.let { if (it.isEmpty()) emptyList() else it.split(' ') } }
        for (c in group("render")) {
            val lemma = DictionaryJson.decodeFromJsonElement(Lemma.serializer(), c.getValue("lemma"))
            val outputs = c.getValue("outputs").jsonArray
            tagSets.forEachIndexed { i, tags ->
                assertEquals(outputs[i].strOrNull, renderEnglish(lemma, tags, lemma.w), "${lemma.w} $tags")
            }
        }
    }

    @Test
    fun renderWithAddedTags() {
        val lemmas = group("render").map { DictionaryJson.decodeFromJsonElement(Lemma.serializer(), it.getValue("lemma")) }
        for (c in group("renderTags")) {
            val tags = c.getValue("tags").str.let { if (it.isEmpty()) emptyList() else it.split(' ') }
            val form = c.getValue("form").str
            val lemma = lemmas[c.getValue("lemma").jsonPrimitive.int]
            assertEquals(c.getValue("output").strOrNull, renderEnglish(lemma, tags, form), form)
        }
    }

    @Test
    fun ankiExport() {
        val o = cases.getValue("ankiTsv").jsonObject
        val saved = o.getValue("saved").jsonArray.map { DictionaryJson.decodeFromJsonElement(SavedWord.serializer(), it) }
        assertEquals(o.getValue("output").str, ankiTsv(saved))
    }
}
