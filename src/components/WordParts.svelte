<script lang="ts">
  import { getLemma } from '../lib/data';
  import type { Analysis } from '../lib/morph';
  import type { Result as Found } from '../lib/search';
  import Breakdown from './Breakdown.svelte';
  import Result from './Result.svelte';

  let { analyses, query }: { analyses: Analysis[]; query: string } = $props();

  /** The analysis shown in full: the best one until another row is tapped. */
  let open = $state(0);
  let cards = $state<Found[]>([]);

  const SOURCE: Record<Analysis['source'], string> = {
    wiktionary: 'from Wiktionary',
    tables: 'guess',
    rules: 'guess',
    unknown: 'unknown word',
  };

  const current = $derived(analyses[Math.min(open, analyses.length - 1)]);

  // The entries of the open analysis's words, as cards below it.
  $effect(() => {
    const a = current;
    let cancelled = false;
    const ids = [...new Set(a.pieces.filter((p) => p.kind === 'word' && p.lemmaId !== undefined).map((p) => p.lemmaId!))];
    Promise.all(ids.map(async (id) => ({ id, lemma: await getLemma(id).catch(() => undefined) }))).then((loaded) => {
      if (cancelled) return;
      cards = loaded.filter((x) => x.lemma).map(({ id, lemma }) => ({ lemmaId: id, lemma: lemma!, analyses: [], exact: true, guessed: false }));
    });
    return () => {
      cancelled = true;
    };
  });
</script>

<section class="results-section parts" aria-label={`Parts of ${query}`}>
  <h2 class="section-head">Parts of <span lang="hu">{query}</span></h2>
  <p class="status">
    {SOURCE[current.source] === 'guess' ? 'Worked out from the dictionary’s words and endings' : SOURCE[current.source] === 'unknown word' ? 'Not in the dictionary: perhaps a name or foreign word with a Hungarian ending' : 'As Wiktionary lists its parts'}
  </p>
  <Breakdown analyses={[current]} searched={query} />
  {#if current.trail && current.trail.length > 1}
    <p class="trail">Built from: <span lang="hu">{current.trail.join(' → ')}</span></p>
  {/if}
  {#if cards.length}
    <ol class="results">
      {#each cards as r (r.lemmaId)}
        <li><Result result={r} query={r.lemma.w} /></li>
      {/each}
    </ol>
  {/if}
  {#if analyses.length > 1}
    <h3 class="other-head">Other ways to split it</h3>
    <ol class="others">
      {#each analyses as a, i}
        {#if i !== open}
          <li>
            <button class="row" onclick={() => (open = i)} aria-label={`Show this way of splitting ${query}`}></button>
            <Breakdown analyses={[a]} searched={query} compact />
            <span class="source">{SOURCE[a.source]}</span>
          </li>
        {/if}
      {/each}
    </ol>
  {/if}
</section>

<style>
  .trail {
    color: var(--muted);
    font-size: 0.9rem;
    margin: 4px 2px 0;
  }
  .results {
    list-style: none;
    margin: 14px 0 0;
    padding: 0;
    display: grid;
    gap: 14px;
  }
  .other-head {
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--faint);
    margin: 18px 2px 6px;
    font-weight: 600;
  }
  .others {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  .others li {
    position: relative;
    display: flex;
    align-items: baseline;
    gap: 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 2px 10px;
    background: var(--surface);
  }
  .others li:hover {
    border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  }
  /* The whole row opens the analysis; the pieces inside stay links of their own. */
  .row {
    position: absolute;
    inset: 0;
    border: 0;
    background: none;
    cursor: pointer;
    border-radius: 8px;
  }
  .source {
    margin-left: auto;
    font-size: 0.75rem;
    color: var(--faint);
    white-space: nowrap;
  }
</style>
