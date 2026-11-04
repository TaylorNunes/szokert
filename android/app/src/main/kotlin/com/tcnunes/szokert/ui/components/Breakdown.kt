package com.tcnunes.szokert.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tcnunes.szokert.core.Analysis
import com.tcnunes.szokert.core.Piece
import com.tcnunes.szokert.core.PieceKind
import com.tcnunes.szokert.ui.theme.Szokert

/**
 * How a searched form is built and what it means: "magyarórám = magyar + óra + -m my" (Breakdown.svelte).
 * Each piece opens its own page through [onPiece]: a word its word page, a suffix or prefix its entry.
 * [compact]: one line without hints for the results list; otherwise every analysis with hints.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Breakdown(analyses: List<Analysis>, searched: String, guessed: Boolean, compact: Boolean, onPiece: (Piece) -> Unit) {
    if (analyses.isEmpty()) return
    val c = Szokert.colors
    val shown = if (compact) analyses.take(1) else analyses
    val size = if (compact) 14.sp else 15.sp
    Column(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(vertical = if (compact) 4.dp else 8.dp)) {
        for (a in shown) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                verticalArrangement = Arrangement.spacedBy(2.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
                modifier = if (compact) Modifier else Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).background(c.accentSoft).padding(horizontal = 10.dp, vertical = 6.dp),
            ) {
                Text(searched, fontStyle = FontStyle.Italic, color = if (compact) c.muted else c.text, fontSize = size)
                Text("=", color = c.faint, fontSize = size)
                a.pieces.forEachIndexed { i, p ->
                    if (i > 0) Text("+", color = c.faint, fontSize = size)
                    PieceChip(p, compact, size.value, onPiece)
                }
                a.english?.let { Text("“$it”", color = c.text, fontSize = size) }
                if (compact && analyses.size > 1) Text("+${analyses.size - 1} more", color = c.faint, fontSize = 13.sp)
                if (guessed) Text("guess", color = c.secondary, fontSize = 12.sp)
            }
        }
    }
}

@Composable
private fun PieceChip(p: Piece, compact: Boolean, size: Float, onPiece: (Piece) -> Unit) {
    val c = Szokert.colors
    val linked = when (p.kind) {
        PieceKind.WORD -> p.lemmaId != null
        PieceKind.SUFFIX, PieceKind.PREFIX -> p.entry != null
        PieceKind.GRAMMAR -> p.entry != null || p.label != null
        PieceKind.UNKNOWN -> false
    }
    val text = buildAnnotatedString {
        val label = when (p.kind) {
            PieceKind.SUFFIX -> "-${p.text}"
            PieceKind.PREFIX -> "${p.text}-"
            PieceKind.WORD -> p.base ?: p.text
            else -> p.text
        }
        val style = when (p.kind) {
            PieceKind.WORD -> SpanStyle(fontWeight = FontWeight.SemiBold, color = c.text, localeList = LocaleList("hu"))
            PieceKind.SUFFIX, PieceKind.PREFIX -> SpanStyle(fontWeight = FontWeight.SemiBold, color = c.accent, localeList = LocaleList("hu"))
            PieceKind.GRAMMAR -> SpanStyle(color = c.muted)
            PieceKind.UNKNOWN -> SpanStyle(fontStyle = FontStyle.Italic, color = c.muted)
        }
        withStyle(style) { append(label) }
        if (!compact && p.hint != null && p.kind != PieceKind.GRAMMAR) withStyle(SpanStyle(color = c.muted, fontSize = 13.sp)) { append(" ${p.hint}") }
    }
    Text(
        text,
        fontSize = size.sp,
        modifier = if (linked) Modifier.clip(RoundedCornerShape(4.dp)).clickable { onPiece(p) } else Modifier,
    )
}
