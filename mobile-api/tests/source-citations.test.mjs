import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';

const { citeSources, UNKNOWN_SOURCE } = await loadTsWithPackages('lib/source-citations.ts', ['lib/document-style.ts', 'lib/document-cover.ts', 'lib/document-render.ts', 'lib/citation-style.ts']);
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

test('source de la bibliographie → citation marquée ; document de l’étudiant → en mots', () => {
  const id = '11111111-0000-4000-8000-000000000000';
  const works = [{ label: 1, title: 'Mon journal', page: 2 }, { label: 2, title: 'Béton', page: 3, referenceId: id }];
  const tag = (page) => `<cite class="doc-cite ref-${id}${page ? ` page-${page}` : ''}" contenteditable="false">`;
  assert.equal(citeSources('<p>A [Source 2, p.3].</p>', works), `<p>A ${tag(3)}(Béton, p. 3)</cite>.</p>`);
  assert.equal(citeSources('[Source 2, p.99]', works), `${tag()}(Béton)</cite>`);
  assert.equal(citeSources('[Source 1, p.2 ; Source 2, p.3]', works), `${tag(3)}(Béton, p. 3)</cite> (Mon journal, p. 2)`);
  assert.equal(citeSources('[Source 2]', works, false), '(Béton)');
});
