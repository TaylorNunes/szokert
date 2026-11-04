<script lang="ts">
  import type { NumberResult } from '../lib/search';
  import Breakdown from './Breakdown.svelte';

  let { number }: { number: NumberResult } = $props();

  const card = $derived(number.card);
  const hungarian = $derived(card.ordinal ? card.hungarianOrdinal : card.hungarian);
  const english = $derived(card.ordinal ? card.englishOrdinal : card.english);
  const searchHref = (w: string) => `#/w/${encodeURIComponent(w)}`;
</script>

<section class="number" aria-label={`The number ${card.digits}`}>
  <p class="digits">{card.digits}{card.ordinal ? '.' : ''}</p>
  <p class="hu" lang="hu">
    <a href={searchHref(hungarian)}>{hungarian}</a>{#if card.ending && number.ending}<span class="ending">{number.ending.pieces.filter((p) => p.kind === 'suffix').map((p) => p.text).join('')}</span>{/if}
  </p>
  <p class="en" lang="en">{number.english ?? english}</p>

  <p class="parts">
    {#each card.parts as part, i}
      {#if i}<span class="plus">+</span>{/if}
      <a href={searchHref(part.text)} lang="hu">{part.text}</a>
      <small>{part.value.toLocaleString('en')}</small>
    {/each}
  </p>

  {#if number.ending}
    <Breakdown analyses={[number.ending]} searched={number.ending.pieces.map((p) => p.text).join('')} />
  {/if}

  <p class="other">
    {#if card.ordinal}
      Number: <a href={searchHref(card.hungarian)} lang="hu">{card.hungarian}</a> · {card.english}
    {:else}
      Ordinal ({card.digits}.): <a href={searchHref(card.hungarianOrdinal)} lang="hu">{card.hungarianOrdinal}</a> · {card.englishOrdinal}
    {/if}
  </p>
</section>

<style>
  .number {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: var(--shadow);
    padding: 14px 16px 12px;
    margin-bottom: 18px;
    overflow-wrap: anywhere;
  }
  p {
    margin: 0;
  }
  .digits {
    font-size: 1.9rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    font-variant-numeric: tabular-nums;
  }
  .hu {
    font-size: 1.25rem;
    font-weight: 650;
    margin-top: 2px;
  }
  .hu a {
    color: var(--text);
    text-decoration: none;
  }
  .hu a:hover {
    text-decoration: underline;
  }
  .ending {
    color: var(--accent);
  }
  .en {
    color: var(--muted);
    margin-top: 2px;
  }
  .parts {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 6px;
    margin-top: 10px;
  }
  .parts a {
    font-weight: 600;
  }
  .parts small {
    color: var(--faint);
    font-size: 0.8rem;
  }
  .plus {
    color: var(--faint);
  }
  .other {
    color: var(--muted);
    font-size: 0.9rem;
    margin-top: 10px;
  }
</style>
