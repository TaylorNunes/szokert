import { defineConfig } from 'vitest/config';

// Measures the word analyser (src/lib/morph.ts) against the built data: accuracy on Wiktionary's
// compounds and derived words with their entries hidden, made-up breakdowns, coverage of subtitle
// words the dictionary lacks. Not part of `npm test`; run by hand after changing the analyser:
//   npx vitest run --config vitest.morph.config.ts
//   MORPH_WORDS=magyarórám,bizonytalanságainkról npx vitest run --config vitest.morph.config.ts
export default defineConfig({
  test: {
    include: ['scripts/morph_eval.test.ts'],
    testTimeout: 3_600_000,
  },
});
