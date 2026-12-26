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
  fillAllTodoMarkers,
  confirmTodoMarker,
  captionText,
  highlightTodoMarkers,
  numberDocument,
  tocEntriesFor,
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

test('une légende placée sous le tableau remonte, une seule par tableau', () => {
  const T = (n) => `<table><tr><td>${n}</td></tr></table>`;
  const C = (t) => `<p class="doc-table-caption">${t}</p>`;
  const cases = [
    [`<h1>Titre</h1>${T(1)}\n${C('A')}<p>Suite.</p>`, `<h1>Titre</h1>${C('A')}${T(1)}\n<p>Suite.</p>`],
    [`${T(1)}${C('A')}${T(2)}${C('B')}`, `${C('A')}${T(1)}${C('B')}${T(2)}`],
    [`${C('A')}${T(1)}${C('B')}${T(2)}`, `${C('A')}${T(1)}${C('B')}${T(2)}`],
    // The caption belongs to the table that follows it.
    [`<h1>Titre</h1>${T(1)}${C('B')}${T(2)}`, `<h1>Titre</h1>${C('Titre')}${T(1)}${C('B')}${T(2)}`],
    [`${T(1)}<p>Tableau 1 : A</p>${T(2)}<p>Tableau 2 : B</p>`, `${C('A')}${T(1)}${C('B')}${T(2)}`],
    [`${T(1)}<p>Un texte.</p>${C('B')}${T(2)}`, `${C('S')}${T(1)}<p>Un texte.</p>${C('B')}${T(2)}`],
  ];
  for (const [src, expected] of cases) {
    assert.equal(autoCaptionHtml(src, 'S'), expected);
    assert.equal(autoCaptionHtml(expected, 'S'), expected, 'déjà rangé : rien ne change');
  }
  const doc = numberDocument([{ id: '1', title: 'Chapitre 1 : Stage', content_html: cases[0][0] }], presetStyle('universitaire'), { markers: false });
  assert.deepEqual(doc.tables.map((t) => t.text), ['A']);
});

test('le sommaire s’arrête aux sections quand une table des matières existe', () => {
  const body = { id: 'b', title: 'Chapitre 1 : Stage', content_html: '<h1>Lieu</h1><h2>Accès</h2>' };
  const list = (...titles) => numberDocument([...titles.map((title, i) => ({ id: `t${i}`, title, content_html: '' })), body], presetStyle('universitaire'), { markers: false });
  const texts = (doc, title) => tocEntriesFor(doc, title).map((e) => e.text);
  const both = list('Sommaire', 'Table des matières');
  assert.deepEqual(texts(both, 'Sommaire'), ['Chapitre 1 : Stage', 'Lieu']);
  assert.deepEqual(texts(both, 'Table des matières'), ['Chapitre 1 : Stage', 'Lieu', 'Accès']);
  assert.deepEqual(texts(list('Sommaire'), 'Sommaire'), ['Chapitre 1 : Stage', 'Lieu', 'Accès'], 'seul : complet');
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
  assert.deepEqual(todos.map((t) => t.label), ["nombre d'employés", "date d'arrivée", 'source à préciser (Source 2, p.3)']);
  const filled = fillTodoMarker(html, todos[0].raw, '45');
  assert.match(filled, /compte 45 salariés/);
  assert.equal(findTodoMarkers(filled).length, 2);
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

test('un repère est remplacé même avec une espace insécable, une entité ou du gras', () => {
  const cases = [
    ['<p>Né le [À COMPLÉTER&nbsp;: date].</p>', '<p>Né le 3 mai.</p>'],
    ['<p>Né le [À COMPLÉTER\u00a0: date].</p>', '<p>Né le 3 mai.</p>'],
    ['<p>[À COMPLÉTER : <strong>date</strong>]</p>', '<p>3 mai</p>'],
    ['<p><strong>[À COMPLÉTER</strong> : date] fin</p>', '<p><strong>3 mai</strong> fin</p>'],
    ['<p>[date d&rsquo;arrivée]</p>', '<p>3 mai</p>'],
  ];
  for (const [html, expected] of cases) {
    const [todo, ...rest] = findTodoMarkers(html);
    assert.equal(rest.length, 0, html);
    assert.equal(fillTodoMarker(html, todo.raw, '3 mai'), expected);
  }
});

test('repères longs et « à vérifier » listés, [...] ignoré, un repère ne traverse pas deux paragraphes', () => {
  assert.equal(findTodoMarkers(`<p>[À COMPLÉTER : ${'x'.repeat(300)}]</p>`).length, 1);
  assert.equal(findTodoMarkers('<p>« il dit [...] que […] » [sic]</p>').length, 0);
  // Older documents: a source number means nothing once printed.
  assert.equal(findTodoMarkers('<p>Selon [Source 2, p.3].</p>')[0].label, 'source à préciser (Source 2, p.3)');
  assert.equal(findTodoMarkers('<p>un [crochet</p><p>oublié]</p>').length, 0);
  assert.equal(findTodoMarkers('<p>ok</p><aside class="doc-ai-suggestion">[date]</aside>').length, 0);
  const html = '<p>Le service compte 12 agents (à vérifier). Budget [à vérifier : 3 millions] (estimé, à vérifier).</p>';
  const todos = findTodoMarkers(html);
  assert.deepEqual(todos.map((t) => t.kind), ['check', 'check', 'check']);
  assert.match(todos[0].label, /12 agents \(à vérifier\)$/);
  const done = todos.reduce((out, t) => confirmTodoMarker(out, t.raw), html);
  assert.equal(done, '<p>Le service compte 12 agents. Budget 3 millions (estimé).</p>');
});

test('deux repères identiques se remplissent séparément ou ensemble, la valeur est échappée', () => {
  const html = '<p>[nom] puis [nom]</p>';
  assert.deepEqual(findTodoMarkers(html).map((t) => t.occurrence), [0, 1]);
  assert.equal(fillTodoMarker(html, '[nom]', 'B', 1), '<p>[nom] puis B</p>');
  assert.equal(fillAllTodoMarkers(html, '[nom]', '<b> $& [nom]'), '<p>&lt;b&gt; $&amp; [nom] puis &lt;b&gt; $&amp; [nom]</p>');
  assert.equal(fillTodoMarker(html, '[absent]', 'x'), html);
});

test('une légende perd son numéro, pas son premier mot', () => {
  for (const [from, to] of [['Tableau 1 : Budget', 'Budget'], ['Figure 2.1 – Plan', 'Plan'], ['Tableau IV : Effectifs', 'Effectifs'], ['Tableau des missions', 'Tableau des missions'], ['Tableaux des coûts', 'Tableaux des coûts'], ['Table des effectifs', 'Table des effectifs']]) {
    assert.equal(captionText(from), to);
  }
});
