import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';

const { citeSources, UNKNOWN_SOURCE } = await loadTs('lib/source-citations.ts');
const sources = [{ label: 1, title: 'Cours <RH>', page: null }, { label: 2, title: 'Rapport [2024]', page: 3 }];

test('étiquette connue → titre et page ; inconnue → repère ; page inventée → titre seul', () => {
  assert.equal(citeSources('<p>A [Source 2, p.3].</p>', sources), '<p>A (Rapport (2024), p. 3).</p>');
  assert.equal(citeSources('[source 1]', sources), '(Cours &lt;RH&gt;)');
  assert.equal(citeSources('[Source 2, p.99]', sources), '(Rapport (2024))');
  assert.equal(citeSources('[Source 1 ; Source 2, page 3]', sources), '(Cours &lt;RH&gt; ; Rapport (2024), p. 3)');
  assert.equal(citeSources('[Sources 1, 2]', sources), '(Cours &lt;RH&gt; ; Rapport (2024))');
  assert.equal(citeSources('[Source 9]', sources), UNKNOWN_SOURCE);
  assert.equal(citeSources('[À COMPLÉTER : source] [1]', sources), '[À COMPLÉTER : source] [1]');
});
