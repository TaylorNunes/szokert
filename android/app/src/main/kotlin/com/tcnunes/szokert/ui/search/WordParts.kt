package com.tcnunes.szokert.ui.search

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tcnunes.szokert.core.Analysis
import com.tcnunes.szokert.core.AnalysisSource
import com.tcnunes.szokert.core.NumberResult
import com.tcnunes.szokert.core.Piece
import com.tcnunes.szokert.core.PieceKind
import com.tcnunes.szokert.core.Result
import com.tcnunes.szokert.ui.components.Breakdown
import com.tcnunes.szokert.ui.components.SzokertCard
import com.tcnunes.szokert.ui.theme.Szokert

private fun sourceLabel(s: AnalysisSource) = when (s) {
    AnalysisSource.WIKTIONARY -> "from Wiktionary"
    AnalysisSource.UNKNOWN -> "unknown word"
    else -> "guess"
}

/**
 * "Parts of …" (WordParts.svelte): the best way the word is built, with each word's entry below it,
 * then the other ways it can be split. Tapping one of those opens it instead.
 */
@Composable
fun WordParts(
    analyses: List<Analysis>,
    query: String,
    loadCards: suspend (List<Int>) -> List<Result>,
    card: @Composable (Result, String) -> Unit,
    onPiece: (Piece) -> Unit,
) {
    val c = Szokert.colors
    var open by rememberSaveable(query) { mutableIntStateOf(0) }
    val current = analyses[open.coerceAtMost(analyses.size - 1)]
    val ids = current.pieces.filter { it.kind == PieceKind.WORD && it.lemmaId != null }.map { it.lemmaId!! }.distinct()
    val cards by produceState(emptyList<Result>(), ids) { value = runCatching { loadCards(ids) }.getOrDefault(emptyList()) }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
        Text("Parts of $query", color = c.text, fontSize = 19.sp, fontWeight = FontWeight.SemiBold)
        Text(
            when (current.source) {
                AnalysisSource.WIKTIONARY -> "As Wiktionary lists its parts"
                AnalysisSource.UNKNOWN -> "Not in the dictionary: perhaps a name or foreign word with a Hungarian ending"
                else -> "Worked out from the dictionary’s words and endings"
            },
            color = c.muted,
            fontSize = 14.sp,
        )
        Breakdown(listOf(current), query, guessed = false, compact = false, onPiece = onPiece)
        current.trail?.takeIf { it.size > 1 }?.let { Text("Built from: ${it.joinToString(" → ")}", color = c.muted, fontSize = 14.sp) }
        for (r in cards) card(r, r.lemma.w)
        if (analyses.size > 1) {
            Text("OTHER WAYS TO SPLIT IT", color = c.faint, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.6.sp, modifier = Modifier.padding(top = 8.dp))
            analyses.forEachIndexed { i, a ->
                if (i == open) return@forEachIndexed
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).border(1.dp, c.border, RoundedCornerShape(8.dp))
                        .clickable { open = i }.padding(horizontal = 10.dp, vertical = 2.dp),
                ) {
                    Column(Modifier.weight(1f)) { Breakdown(listOf(a), query, guessed = false, compact = true, onPiece = onPiece) }
                    Text(sourceLabel(a.source), color = c.faint, fontSize = 12.sp)
                }
            }
        }
    }
}

/** The number card (NumberCard.svelte): digits, Hungarian, English, parts by place value, the ordinal. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NumberCardView(number: NumberResult, onWord: (String) -> Unit, onPiece: (Piece) -> Unit) {
    val c = Szokert.colors
    val card = number.card
    val hungarian = if (card.ordinal) card.hungarianOrdinal else card.hungarian
    val english = if (card.ordinal) card.englishOrdinal else card.english
    val ending = number.ending?.pieces?.filter { it.kind == PieceKind.SUFFIX }?.joinToString("") { it.text }.orEmpty()
    SzokertCard(onClick = { onWord(hungarian) }) {
        Text(card.digits + if (card.ordinal) "." else "", color = c.text, fontSize = 30.sp, fontWeight = FontWeight.Bold)
        Text(hungarian + ending, color = c.text, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
        Text(number.english ?: english, color = c.muted, fontSize = 15.sp)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 8.dp)) {
            card.parts.forEachIndexed { i, p ->
                if (i > 0) Text("+", color = c.faint)
                Text(p.text, color = c.accent, fontWeight = FontWeight.SemiBold, modifier = Modifier.clickable { onWord(p.text) })
                Text("%,d".format(p.value), color = c.faint, fontSize = 13.sp)
            }
        }
        number.ending?.let { e -> Breakdown(listOf(e), e.pieces.joinToString("") { it.text }, guessed = false, compact = false, onPiece = onPiece) }
        Text(
            if (card.ordinal) "Number: ${card.hungarian} · ${card.english}" else "Ordinal (${card.digits}.): ${card.hungarianOrdinal} · ${card.englishOrdinal}",
            color = c.muted,
            fontSize = 14.sp,
            modifier = Modifier.padding(top = 8.dp).clickable { onWord(if (card.ordinal) card.hungarian else card.hungarianOrdinal) },
        )
    }
}
