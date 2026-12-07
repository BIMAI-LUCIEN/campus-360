import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTs, loadTsWithPackages } from './helpers/load-ts.mjs';

const LOCAL = ['lib/document-style.ts', 'lib/document-cover.ts', 'lib/document-render.ts'];
const {
  autoCaptionHtml,
  stripAiSuggestions,
  findAiSuggestions,
  findTodoMarkers,
  fillTodoMarker,
  highlightTodoMarkers,
  numberDocument,
} = await loadTsWithPackages('lib/document-numbering.ts', LOCAL);
const { presetStyle } = await loadTs('lib/document-style.ts');
const { ACADEMIC_VISUALS_RULE, MISSING_INFO_RULE } = await loadTs('lib/writing-rules.ts');

test('un tableau sans légende reçoit le titre du sous-titre qui le précède', () => {
  const html = autoCaptionHtml('<h1>Planning du stage</h1><p>Voici le planning.</p><table><tr><td>a</td></tr></table>', 'Chapitre 2');
  assert.match(html, /<p class="doc-table-caption">Planning du stage<\/p><table>/);
});

test('une balise <caption> et un paragraphe « Tableau 3 : » deviennent des légendes', () => {
  const a = autoCaptionHtml('<table><caption>Budget</caption><tr><td>1</td></tr></table>', 'S');
  assert.match(a, /<p class="doc-table-caption">Budget<\/p><table>/);
  assert.doesNotMatch(a, /<caption>/);
  const b = autoCaptionHtml('<p>Tableau 3 : Effectifs</p><table><tr><td>1</td></tr></table>', 'S');
  assert.match(b, /<p class="doc-table-caption">Effectifs<\/p><table>/);
  const c = autoCaptionHtml('<table><tr><td>1</td></tr></table><p>Tableau 1 - Matériel</p>', 'S');
  assert.match(c, /^<p class="doc-table-caption">Matériel<\/p><table>/);
  assert.equal((c.match(/doc-table-caption/g) || []).length, 1);
});

test('une légende existante n’est pas doublée', () => {
  const src = '<p class="doc-table-caption">Déjà là</p><table><tr><td>1</td></tr></table>';
  assert.equal(autoCaptionHtml(src, 'S'), src);
});

test('une image seule est mise en figure avec une légende tirée du texte alternatif ou du titre', () => {
  const a = autoCaptionHtml('<p><img src="x.png" alt="Organigramme de la DSI"></p>', 'S');
  assert.match(a, /<figure class="academic-figure"><img src="x.png" alt="Organigramme de la DSI"><figcaption>Organigramme de la DSI<\/figcaption><\/figure>/);
  const b = autoCaptionHtml('<h2>Locaux</h2><img src="y.jpg" alt="IMG_2034.jpg">', 'S');
  assert.match(b, /<figcaption>Locaux<\/figcaption>/);
  const c = autoCaptionHtml('<figure class="academic-figure"><img src="z.png"></figure><p>Figure 2 : Plan du site</p>', 'Sec');
  assert.match(c, /<figcaption>Plan du site<\/figcaption><\/figure>/);
  assert.doesNotMatch(c, /<p>Figure 2/);
  const kept = '<figure><img src="z.png"><figcaption>Ok</figcaption></figure>';
  assert.equal(autoCaptionHtml(kept, 'S'), kept);
});

test('les conseils de l’IA sont repérés puis retirés de l’export', () => {
  const html = '<p>A</p><aside class="doc-ai-suggestion doc-suggest-figure"><strong>Figure conseillée : Organigramme</strong> — à demander au tuteur.</aside><aside class="doc-ai-suggestion doc-suggest-table"><strong>Tableau conseillé : Planning</strong></aside><p>B</p>';
  assert.deepEqual(findAiSuggestions(html).map((s) => s.kind), ['figure', 'table']);
  assert.equal(stripAiSuggestions(html), '<p>A</p><p>B</p>');
});

test('les crochets à compléter sont listés, remplis et surlignés, sans prendre les citations', () => {
  const html = '<p>L’entreprise compte [À COMPLÉTER : nombre d&#39;employés] salariés [1]. Arrivée le [date d&#39;arrivée] [Source 2, p.3].</p>';
  const todos = findTodoMarkers(html);
  assert.deepEqual(todos.map((t) => t.label), ["nombre d'employés", "date d'arrivée"]);
  const filled = fillTodoMarker(html, todos[0].raw, '45');
  assert.match(filled, /compte 45 salariés/);
  assert.equal(findTodoMarkers(filled).length, 1);
  const marked = highlightTodoMarkers('<p class="x">Il y a [chiffre] et [2].</p>');
  assert.equal(marked, '<p class="x">Il y a <mark class="doc-todo">[chiffre]</mark> et [2].</p>');
});

test('numberDocument liste les tableaux et figures détectés automatiquement et ignore les conseils', () => {
  const style = presetStyle('classique');
  const numbered = numberDocument(
    [
      { id: 'a', title: 'Liste des abréviations', content_html: '<table><tr><td>DSI</td></tr></table>' },
      {
        id: 'b',
        title: 'Chapitre 1 : Présentation',
        content_html: '<h1>Organisation</h1><table><tr><td>1</td></tr></table><p><img src="o.png" alt="Organigramme"></p><aside class="doc-ai-suggestion doc-suggest-figure">Figure conseillée</aside>',
      },
    ],
    style,
    { markers: false },
  );
  assert.deepEqual(numbered.tables.map((t) => t.text), ['Organisation']);
  assert.deepEqual(numbered.figures.map((f) => f.text), ['Organigramme']);
  assert.doesNotMatch(numbered.sections[1].html, /doc-ai-suggestion/);
});

test('la consigne de rédaction demande tableaux légendés, conseils de figures et crochets', () => {
  assert.match(ACADEMIC_VISUALS_RULE, /doc-table-caption/);
  assert.match(ACADEMIC_VISUALS_RULE, /doc-ai-suggestion doc-suggest-figure/);
  assert.match(MISSING_INFO_RULE, /À COMPLÉTER/);
});
