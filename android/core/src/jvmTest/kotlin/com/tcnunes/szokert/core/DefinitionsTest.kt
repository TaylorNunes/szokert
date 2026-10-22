package com.tcnunes.szokert.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive

/** Matching several English words in one definition; the same cases as english.test.ts and search.test.ts. */
class DefinitionsTest {
    @Test
    fun wordKeysMatchSharedFixture() {
        val cases = Fixtures.json("word_key_cases.json").jsonArray
        assertTrue(cases.isNotEmpty())
        for (case in cases) {
            val (text, expected) = case.jsonArray
            assertEquals(expected.jsonArray.map { it.jsonPrimitive.content }, textWordKeys(text.jsonPrimitive.content), text.toString())
        }
    }

    private fun rows(vararg pairs: Pair<Int, Int>) = pairs.map { WordRow(it.first, it.second) }

    @Test
    fun keepsSensesFoundInEveryListOncePerEntry() {
        val young = rows(5 to 0, 7 to 2, 7 to 3, 9 to 1, 3 to 0)
        val horse = rows(7 to 3, 7 to 2, 9 to 0, 3 to 0, 8 to 0)
        assertEquals(listOf(DefinitionMatch(7, 2), DefinitionMatch(3, 0)), intersectWordRows(listOf(young, horse)))
        assertEquals(emptyList(), intersectWordRows(listOf(rows(1 to 0), emptyList())))
        assertEquals(emptyList(), intersectWordRows(emptyList()))
        assertEquals(listOf(DefinitionMatch(4, 1), DefinitionMatch(2, 0)), intersectWordRows(listOf(rows(4 to 1, 2 to 0))))
    }

    private fun result(word: String, gloss: String, id: Int, exact: Boolean = true, guessed: Boolean = false) =
        Result(id, Lemma(w = word, pos = "noun", s = listOf(Sense(g = gloss))), emptyList(), exact, guessed)

    private fun hu(query: String, results: List<Result>) = SearchResponse(query, results, emptyList())
    private fun en(term: String, results: List<Result>, exact: Boolean = true, strong: Boolean = true) =
        EnglishResponse(term, results, exact, strong)

    @Test
    fun addsMatchesToTheEnglishSectionLeavingOutShownEntries() {
        val sections = rankSections(
            hu("house", listOf(result("kutya", "dog", 2))),
            en("house", listOf(result("ház", "house, building", 1))),
            listOf(DefinitionMatch(1, 0), DefinitionMatch(2, 0), DefinitionMatch(3, 1)),
        )
        val english = sections.first { it.lang == Lang.EN }
        assertEquals(listOf(1), english.results.map { it.lemmaId })
        assertEquals(listOf(DefinitionMatch(3, 1)), english.definitions)
        assertEquals(emptyList(), sections.first { it.lang == Lang.HU }.definitions)
    }

    @Test
    fun definitionMatchesAloneRankBelowHungarian() {
        val matches = listOf(DefinitionMatch(3, 0))
        val alone = rankSections(hu("young horse", emptyList()), en("young horse", emptyList(), strong = false), matches)
        assertEquals(listOf(Lang.EN to "young horse"), alone.map { it.lang to it.term })
        val guess = result("kutya", "dog", 9, exact = false, guessed = true)
        val both = rankSections(hu("kutyak", listOf(guess)), en("kutyak", emptyList(), exact = false, strong = false), matches)
        assertEquals(listOf(Lang.HU, Lang.EN), both.map { it.lang })
        assertEquals(listOf(Lang.HU), rankSections(hu("házat", listOf(result("ház", "house", 1))), null, matches).map { it.lang })
    }
}
