/** Routes for the word page: #/entry/<word>/<pos>?id=<lemmaId>&from=<searched form>. */
import { describeLabel, guideHref } from './glossary';
import type { LemmaInfo, Piece } from './morph';
import type { Lemma } from './types';

export interface EntryRoute {
  word: string;
  pos: string;
  /** Lemma id in the data version the link was made with; only a hint, since ids can shift. */
  id?: number;
  /** The form that was searched, when different from the headword (for the breakdown). */
  from?: string;
}

export function entryHref(lemma: Pick<Lemma, 'w' | 'pos'>, lemmaId: number, from?: string): string {
  const params = new URLSearchParams({ id: String(lemmaId) });
  if (from && from.toLowerCase() !== lemma.w.toLowerCase()) params.set('from', from);
  return `#/entry/${encodeURIComponent(lemma.w)}/${encodeURIComponent(lemma.pos)}?${params}`;
}

/** Where a breakdown piece links: a word to its word page, a suffix or prefix to its entry. Null for unknown words. */
export function pieceHref(piece: Piece, info: LemmaInfo[] | null, from?: string): string | null {
  if (piece.kind === 'word' && piece.lemmaId !== undefined) {
    const pos = info?.[piece.lemmaId]?.pos;
    if (!pos) return `#/w/${encodeURIComponent(piece.base ?? piece.text)}`;
    const word = piece.tag ? piece.text : (piece.base ?? piece.text);
    const params = new URLSearchParams({ id: String(piece.lemmaId) });
    if (from && from.toLowerCase() !== word.toLowerCase()) params.set('from', from);
    return `#/entry/${encodeURIComponent(word)}/${encodeURIComponent(pos)}?${params}`;
  }
  if ((piece.kind === 'suffix' || piece.kind === 'prefix') && piece.entry) {
    const pos = piece.entry.startsWith('-') ? 'suffix' : piece.entry.endsWith('-') ? 'prefix' : 'adv';
    return `#/entry/${encodeURIComponent(piece.entry)}/${pos}`;
  }
  if (piece.kind === 'grammar' && piece.entry) return `#/entry/${encodeURIComponent(piece.entry)}/suffix`;
  if (piece.kind === 'grammar' && piece.label && describeLabel(piece.label)) return guideHref.label(piece.label);
  return null;
}

export function parseEntryHash(hash: string): EntryRoute | null {
  const m = hash.replace(/^#\/?/, '').match(/^entry\/([^/?]+)\/([^/?]+)(?:\?(.*))?$/);
  if (!m) return null;
  const params = new URLSearchParams(m[3] ?? '');
  const id = Number(params.get('id'));
  return {
    word: decodeURIComponent(m[1]),
    pos: decodeURIComponent(m[2]),
    id: params.has('id') && Number.isInteger(id) && id >= 0 ? id : undefined,
    from: params.get('from') || undefined,
  };
}
