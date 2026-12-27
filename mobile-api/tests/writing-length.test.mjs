import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTs, loadTsWithPackages } from './helpers/load-ts.mjs';

const RENDER = ['lib/document-style.ts', 'lib/document-cover.ts', 'lib/document-render.ts'];
const { CHAPTER_MAX_PAGES, countWords, lengthError, LENGTH_LIMITS, shareBodyPages, sharePages, wordsForPages } =
  await loadTsWithPackages('lib/writing-length.ts', RENDER);
const { renderDocumentPdf } = await loadTsWithPackages('lib/document-pdf.ts', [...RENDER, 'lib/document-numbering.ts', 'lib/pdf-pagination.ts', 'lib/pdf-render.ts']);
const { presetStyle, applyStylePatch } = await loadTs('lib/document-style.ts');
const { referenceReportStyle } = await loadTsWithPackages('lib/reference-style.ts', ['lib/document-style.ts']);

const sum = (list) => list.reduce((a, b) => a + b, 0);

test('30 pages réparties sans perte, quel que soit le nombre de chapitres', () => {
  for (const kind of ['stage', 'memoire']) {
    const { min, max } = LENGTH_LIMITS[kind];
    for (let total = min; total <= max; total += 1) {
      for (let chapters = 3; chapters <= 7; chapters += 1) {
        const pages = shareBodyPages(total, chapters);
        if (!pages) {
          assert.ok(total > chapters * CHAPTER_MAX_PAGES, `${total}/${chapters}`);
          continue;
        }
        assert.equal(pages.introduction + sum(pages.chapters) + pages.conclusion, total, `${total}/${chapters}`);
        assert.ok(pages.chapters.every((n) => n >= 1 && n <= CHAPTER_MAX_PAGES));
        assert.ok(Math.max(...pages.chapters) - Math.min(...pages.chapters) <= 1);
      }
    }
  }
});

test('partage selon les poids, bornes tenues, impossible → null', () => {
  assert.deepEqual(sharePages(10, [1, 1, 2]), [3, 2, 5]);
  assert.equal(sum(sharePages(7, [0.2, 5, 1], { unit: 0.5 })), 7);
  assert.ok(sharePages(7, [0, 5, 1], { unit: 0.5 }).every((n) => n >= 0.5));
  assert.deepEqual(sharePages(40, [9, 1, 1], { max: 20 }).sort((a, b) => a - b), [10, 10, 20]);
  assert.equal(sharePages(41, [1, 1], { max: 20 }), null);
  assert.equal(sharePages(2, [1, 1, 1]), null);
  assert.equal(sharePages(5, []), null);
});

test('plafonds : 51 pages → refus clair', () => {
  assert.equal(lengthError('stage', 30), null);
  assert.equal(lengthError('stage', 50), null);
  assert.match(lengthError('stage', 51), /limité à 50 pages/);
  assert.match(lengthError('stage', 9), /au moins 10 pages/);
  assert.equal(lengthError('memoire', 100), null);
  assert.match(lengthError('memoire', 101), /limité à 100 pages/);
  assert.match(lengthError('stage', 12.5), /au moins/);
});

test('les mots comptés sont ceux que l’étudiant lit', () => {
  assert.equal(countWords('<h1>Mon  titre</h1><p>Deux&nbsp;mots, – et « trois ».</p>'), 6);
  assert.equal(countWords(null), 0);
});

// The conversion is measured on the PDF the student downloads, not estimated.
const SENTENCES = [
  'Pendant ce stage, j’ai suivi le traitement des commandes depuis leur arrivée au guichet jusqu’à la livraison chez le client.',
  'Le service compte sept personnes et reçoit en moyenne quarante demandes par jour, surtout le lundi matin.',
  'Mon encadreur m’a confié la vérification des bordereaux, puis la mise à jour du tableau de suivi.',
  'Les agents recopiaient les mêmes informations dans trois registres différents.',
  'J’ai proposé de les réunir dans un seul fichier partagé, avec un champ obligatoire pour la date de sortie.',
  'Après deux semaines d’essai, le nombre d’erreurs relevées est passé de douze à quatre par semaine.',
];
const text = (words) => {
  let html = '';
  let next = 0;
  for (let i = 0; countWords(html) < words; i += 1) {
    if (i % 4 === 0) html += `<h1>Suivi des commandes ${i}</h1>`;
    else if (i % 4 === 2) html += '<h2>Organisation du travail</h2>';
    const paragraph = [];
    while (countWords(paragraph.join(' ')) < Math.min(90, words - countWords(html))) paragraph.push(SENTENCES[next++ % SENTENCES.length]);
    if (paragraph.length === 0) break;
    html += `<p>${paragraph.join(' ')}</p>`;
  }
  return html;
};

const STYLES = {
  'rapport de référence': referenceReportStyle('stage'),
  'Arial 11, marges étroites': applyStylePatch(presetStyle('classique'), { typography: { bodyFont: 'Arial', bodySize: 11 }, page: { margins: 'narrow' } }),
  'Times 14, interligne 2': applyStylePatch(presetStyle('classique'), { typography: { bodySize: 14, lineSpacing: 2 } }),
};

for (const [name, style] of Object.entries(STYLES)) {
  test(`10 pages demandées → 9 à 11 dans le PDF exporté (${name})`, { timeout: 120_000 }, async () => {
    const plan = [{ title: 'Introduction générale', pages: 1 }, { title: 'Chapitre 1 : Présentation', pages: 4 }, { title: 'Chapitre 2 : Travaux', pages: 4 }, { title: 'Conclusion générale', pages: 1 }];
    const pdf = await renderDocumentPdf({
      document: { title: 'Rapport', template_type: 'stage', cover_data: { title: 'Rapport' } },
      sections: plan.map((part, i) => ({ id: `s${i}`, title: part.title, content_html: text(wordsForPages(part.pages, style)) })),
      style,
      logos: {},
    });
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), isEvalSupported: false, verbosity: 0 }).promise;
    assert.ok(doc.numPages >= 9 && doc.numPages <= 11, `${doc.numPages} pages`);
    await doc.destroy();
  });
}
