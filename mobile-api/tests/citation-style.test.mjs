import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';

const RENDER = ['lib/document-style.ts', 'lib/document-cover.ts', 'lib/document-render.ts'];
const c = await loadTsWithPackages('lib/citation-style.ts', RENDER);
const n = await loadTsWithPackages('lib/document-numbering.ts', RENDER);

const id = (k) => `${String(k).repeat(8)}-0000-4000-8000-000000000000`;
const ref = (k, data) => ({ id: id(k), authors: [], year: null, title: 'Titre', container: null, publisher: null, doi: null, url: null, verified: false, ...data });
const NKOLO = ref(1, { authors: ['Nkolo, Jean-Paul'], year: '2020', title: 'Béton armé', publisher: 'Éditions Clé' });
const FOUDA = ref(2, { authors: ['Fouda, Marie', 'Abena, Luc'], year: '2019', title: 'Le contrôle des chantiers', container: 'Revue BTP', doi: '10.1/abc' });
const WHO = ref(3, { authors: ['Organisation mondiale de la Santé'], year: '2021', title: 'Hygiène <des> mains', url: 'https://who.int/x' });
const NEVER = ref(4, { authors: ['Jamais, Cité'], year: '2000', title: 'Jamais cité', publisher: 'X' });
const REFS = [NKOLO, FOUDA, WHO, NEVER];
const cite = (...works) => c.citeTag(works.map(([k, page]) => ({ id: id(k), page: page ?? null })), '(ancien)');
const section = (title, content_html) => ({ id: title, title, content_html });
const DOC = [
  section('Chapitre 1 : Cadre', `<p>Le contrôle ${cite([2, 12])} compte. L’acier ${cite([1])} aussi.</p>`),
  section('Chapitre 2 : Travaux', `<p>Voir ${cite([1, 3], [3])}.</p>`),
  section('Bibliographie', ''),
];
const text = (sections, i) => sections[i].content_html.replace(/<[^>]+>/g, '');

test('APA : auteur, année, page, et bibliographie par ordre alphabétique', () => {
  const out = c.applyCitations(DOC, REFS, 'apa', true);
  assert.equal(text(out, 0), 'Le contrôle (Fouda &amp; Abena, 2019, p. 12) compte. L’acier (Nkolo, 2020) aussi.');
  assert.equal(text(out, 1), 'Voir (Nkolo, 2020, p. 3 ; Organisation mondiale de la Santé, 2021).');
  assert.deepEqual(out[2].content_html.split('</p>').filter(Boolean).map((e) => e.replace('<p class="doc-reference">', '')), [
    'Fouda, M., &amp; Abena, L. (2019). Le contrôle des chantiers. <em>Revue BTP</em>. https://doi.org/10.1/abc',
    'Nkolo, J.-P. (2020). <em>Béton armé</em>. Éditions Clé.',
    'Organisation mondiale de la Santé (2021). <em>Hygiène &lt;des&gt; mains</em>. https://who.int/x',
  ]);
  assert.doesNotMatch(out[2].content_html, /Jamais/, 'un ouvrage non cité n’y est pas');
});

test('d’APA à IEEE sans toucher au texte, et numéros justes après une suppression', () => {
  const before = JSON.stringify(DOC);
  const ieee = c.applyCitations(DOC, REFS, 'ieee', true);
  assert.equal(text(ieee, 0), 'Le contrôle [1, p. 12] compte. L’acier [2] aussi.');
  assert.equal(text(ieee, 1), 'Voir [2, p. 3], [3].');
  assert.match(ieee[2].content_html, /^<p class="doc-reference">\[1\] M\. Fouda et L\. Abena, « Le contrôle des chantiers », <em>Revue BTP<\/em>, 2019, doi : 10\.1\/abc\.<\/p><p class="doc-reference">\[2\] J\.-P\. Nkolo/);
  assert.equal(JSON.stringify(DOC), before);
  // In the editor the marks stay: going back and forth gives the same thing.
  const editor = c.applyCitations(DOC, REFS, 'ieee');
  assert.match(editor[0].content_html, /<cite class="doc-cite ref-2+-0000-4000-8000-0+ page-12" contenteditable="false">\[1, p\. 12\]<\/cite>/);
  assert.deepEqual(c.applyCitations(editor, REFS, 'apa', true), c.applyCitations(DOC, REFS, 'apa', true));

  const without = editor.map((s) => ({ ...s, content_html: s.content_html.replace(/<cite[^>]*ref-2+-[^>]*>.*?<\/cite>/, '') }));
  const again = c.applyCitations(without, REFS, 'ieee', true);
  assert.equal(text(again, 0), 'Le contrôle  compte. L’acier [1] aussi.');
  assert.equal(text(again, 1), 'Voir [1, p. 3], [2].');
  assert.doesNotMatch(again[2].content_html, /Fouda/);
});

test('ce qui manque se voit, sauf quand l’étudiant a vérifié', () => {
  const poor = ref(5, { title: 'Note de cours' });
  const doc = [section('Introduction', `<p>${cite([5])}</p>`), section('Références', '')];
  const out = c.applyCitations(doc, [poor], 'apa', true);
  assert.equal(text(out, 0), '([À COMPLÉTER : auteur], [À COMPLÉTER : année])');
  assert.equal(text(out, 1), '[À COMPLÉTER : auteur] ([À COMPLÉTER : année]). Note de cours. [À COMPLÉTER : éditeur ou revue].');
  assert.deepEqual(c.missingFields(poor), ['auteur', 'année', 'éditeur ou revue']);
  const checked = { ...poor, verified: true };
  assert.deepEqual(c.missingFields(checked), []);
  assert.equal(text(c.applyCitations(doc, [checked], 'apa', true), 0), '(« Note de cours », s. d.)');
  assert.equal(text(c.applyCitations(doc, [checked], 'apa', true), 1), 'Note de cours. (s. d.).');
  // A removed work never leaves a reference to nothing.
  assert.equal(text(c.applyCitations(doc, [], 'ieee', true), 0), '[À COMPLÉTER : source à préciser]');
});

test('même auteur, même année : 2020a et 2020b', () => {
  const other = { ...NKOLO, id: id(6), title: 'Acier' };
  const out = c.applyCitations([section('Introduction', `<p>${cite([1])} ${cite([6])}</p>`), section('Bibliographie', '')], [NKOLO, other], 'apa', true);
  assert.equal(text(out, 0), '(Nkolo, 2020b) (Nkolo, 2020a)');
  assert.match(out[1].content_html, /\(2020a\)\. <em>Acier.*\(2020b\)\. <em>Béton/);
});

test('une bibliographie écrite à la main reste ; sans section, elle s’ajoute avant les annexes', () => {
  const own = [DOC[0], section('Bibliographie', '<p>Ma liste</p>')];
  assert.equal(c.applyCitations(own, REFS, 'apa', true)[1].content_html, '<p>Ma liste</p>');
  assert.equal(c.isOwnBibliography('<p>Ma liste</p>'), true);
  // Replaced with the student's agreement: what they type beside it stays.
  const agreed = [DOC[0], section('Bibliographie', '<div class="doc-bibliography" contenteditable="false"><p>vieux</p></div><p>Et ceci</p>')];
  const out = c.applyCitations(agreed, REFS, 'apa', true)[1].content_html;
  assert.match(out, /Nkolo.*<p>Et ceci<\/p>$/);
  assert.doesNotMatch(out, /vieux|<div/);
  const added = c.applyCitations([DOC[0], section('Annexes', '<p>A</p>')], REFS, 'apa', true);
  assert.deepEqual(added.map((s) => s.title), ['Chapitre 1 : Cadre', 'Bibliographie', 'Annexes']);
  assert.equal(c.applyCitations([DOC[0], section('Annexes', '')], REFS, 'apa').length, 2);
});

test('un document sans citation marquée ne change pas', () => {
  const doc = [section('Introduction', '<p>(Un titre, p. 3)</p>'), section('Bibliographie', '<ul><li>X</li></ul>')];
  assert.equal(c.applyCitations(doc, REFS, 'apa', true), doc);
  assert.equal(c.applyCitations(doc, [], null, true), doc);
});

test('repères à compléter : ni les citations ni la bibliographie automatique', () => {
  const html = `<p>Fait ${c.citeTag([{ id: id(5), page: 2 }], '([À COMPLÉTER : auteur], 2020)')} et [date]</p><div class="doc-bibliography"><p>[À COMPLÉTER : année]</p></div><p>[1, p. 3]</p>`;
  assert.deepEqual(n.findTodoMarkers(html).map((m) => m.raw), ['[date]']);
});

test('un passage réécrit par l’IA retrouve sa citation', () => {
  const before = `<p>Le béton ${c.citeTag([{ id: id(1), page: 3 }], '(Nkolo, 2020, p. 3)')} sèche.</p>`;
  const after = c.relinkCitations('<p>Selon l’étude (Nkolo, 2020, p. 3), le béton sèche.</p>', before);
  assert.deepEqual(c.citedIds([section('X', after)]), [id(1)]);
  assert.equal(c.relinkCitations(before, before), before);
  assert.equal(c.relinkCitations('<p>Rien.</p>', before), '<p>Rien.</p>');
});
