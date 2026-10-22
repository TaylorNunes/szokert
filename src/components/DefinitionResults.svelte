<script lang="ts">
  import Result from './Result.svelte';
  import { loadDefinitions, type DefinitionMatch, type Result as Found } from '../lib/search';

  const PAGE = 12;

  let {
    matches,
    query,
    shown = PAGE,
    onshow,
  }: {
    /** Entries whose definitions contain every query word, best first; loaded a page at a time. */
    matches: DefinitionMatch[];
    query: string;
    /** How many are visible; kept by the caller so going back restores it. */
    shown?: number;
    onshow: (n: number) => void;
  } = $props();

  let results = $state<Found[]>([]);
  let failed = $state(false);
  let loaded = 0; // matches fetched so far (some may have failed to load)
  let busy = false;

  const target = () => Math.min(shown, matches.length);

  async function load() {
    if (busy) return;
    busy = true;
    try {
      while (loaded < target()) {
        const from = loaded;
        const count = target() - from;
        const page = await loadDefinitions(matches, from, count);
        loaded = from + count;
        results = [...results, ...page];
      }
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }

  $effect(() => {
    if (target() > loaded) load();
  });
</script>

{#if results.length}
  <ol class="definitions">
    {#each results as r (r.lemmaId)}
      <li><Result result={r} {query} /></li>
    {/each}
  </ol>
{/if}
{#if failed}
  <p class="failed">Couldn't load more entries.</p>
{:else if matches.length > shown}
  <button class="more" onclick={() => onshow(shown + PAGE)}>
    Show {Math.min(PAGE, matches.length - shown)} more
  </button>
{/if}

<style>
  .definitions {
    list-style: none;
    margin: 14px 0 0;
    padding: 0;
    display: grid;
    gap: 14px;
  }
  .failed {
    color: var(--muted);
    font-size: 0.9rem;
    margin: 12px 2px 0;
  }
  .more {
    display: block;
    margin: 14px auto 0;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--accent);
    border-radius: 999px;
    padding: 7px 18px;
    font: inherit;
    font-size: 0.92rem;
    cursor: pointer;
  }
  .more:hover {
    border-color: var(--accent);
  }
</style>
