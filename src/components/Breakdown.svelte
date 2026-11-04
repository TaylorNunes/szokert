<script lang="ts">
  import { lemmaInfoNow } from '../lib/data';
  import { pieceHref } from '../lib/entry';
  import type { Analysis, Piece } from '../lib/morph';

  let {
    analyses,
    searched,
    guessed = false,
    compact = false,
  }: {
    analyses: Analysis[];
    /** What the user typed, shown on the left: magyarórám = magyar + óra + -m. */
    searched: string;
    /** Worked out by the word analyser rather than found as a form in the dictionary. */
    guessed?: boolean;
    /** One line without hints (results list); otherwise every analysis with hints (word page). */
    compact?: boolean;
  } = $props();

  const shown = $derived(compact ? analyses.slice(0, 1) : analyses);
  const info = $derived(lemmaInfoNow());

  function chipText(p: Piece): string {
    if (p.kind === 'suffix') return `-${p.text}`;
    if (p.kind === 'prefix') return `${p.text}-`;
    if (p.kind === 'word') return p.base ?? p.text;
    return p.text;
  }

  function title(p: Piece): string | undefined {
    if (p.kind === 'suffix' || p.kind === 'prefix' || p.kind === 'grammar') return [p.label, p.hint].filter((x) => x && x !== chipText(p)).join(': ') || undefined;
    if (p.kind === 'word' && p.base && p.base !== p.text) return `${p.text}- is ${p.base}`;
    if (p.kind === 'unknown') return 'Not in the dictionary (a name or foreign word?)';
    return undefined;
  }
</script>

{#if shown.length}
  <ul class="analyses" class:compact>
    {#each shown as a}
      <li>
        <span class="form" lang="hu">{searched}</span>
        <span class="eq">=</span>
        {#each a.pieces as p, i}
          {#if i}<span class="plus">+</span>{/if}
          {@const href = pieceHref(p, info, p.kind === 'word' ? searched : undefined)}
          <svelte:element
            this={href ? 'a' : 'span'}
            {href}
            class="piece {p.kind}"
            lang={p.kind === 'grammar' ? 'en' : 'hu'}
            title={title(p)}
          >
            {chipText(p)}{#if p.hint && p.kind !== 'grammar'}<small lang="en">{p.hint}</small>{/if}
          </svelte:element>
        {/each}
        {#if a.english}<span class="en" lang="en">“{a.english}”</span>{/if}
        {#if compact && analyses.length > 1}<span class="more">+{analyses.length - 1} more</span>{/if}
        {#if guessed}<span class="guessed" title="Worked out from its parts">guess</span>{/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .analyses {
    list-style: none;
    padding: 0;
    margin: 10px 0 6px;
    display: grid;
    gap: 6px;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 6px;
    background: var(--accent-soft);
    border-radius: 8px;
    padding: 6px 10px;
    font-size: 0.95rem;
  }
  .compact {
    margin: 6px 0 4px;
  }
  .compact li {
    background: none;
    padding: 0;
    font-size: 0.92rem;
    color: var(--muted);
  }
  .form {
    font-style: italic;
  }
  .eq,
  .plus {
    color: var(--faint);
  }
  /* Above the card's whole-card link (WordHeader's .stretched), so each piece opens its own page. */
  .piece {
    position: relative;
    z-index: 1;
    color: var(--text);
    text-decoration: none;
    border-radius: 6px;
  }
  a.piece:hover,
  a.piece:focus-visible {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .word {
    font-weight: 650;
  }
  .suffix,
  .prefix {
    color: var(--accent);
    font-weight: 600;
  }
  .grammar {
    color: var(--muted);
  }
  .unknown {
    font-style: italic;
    color: var(--muted);
  }
  .piece small {
    color: var(--muted);
    font-size: 0.85em;
    font-weight: 400;
    margin-left: 0.3em;
  }
  .compact .piece small {
    display: none;
  }
  .en {
    color: var(--text);
    margin-left: 4px;
  }
  .more {
    color: var(--faint);
    font-size: 0.85em;
  }
  .guessed {
    margin-left: auto;
    font-size: 0.75rem;
    color: var(--secondary);
    background: var(--secondary-soft);
    border-radius: 999px;
    padding: 1px 8px;
  }
  .compact .guessed {
    margin-left: 4px;
  }
</style>
