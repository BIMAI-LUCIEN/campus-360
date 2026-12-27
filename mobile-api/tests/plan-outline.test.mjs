import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTs, loadTsWithPackages } from './helpers/load-ts.mjs';

const { chapterOffers } = await loadTs('../src/features/documents/planOutline.ts');
const { sectionsForChapter } = await loadTsWithPackages('lib/document-plan.ts', [
  'lib/bonus-core.ts', 'lib/document-unlock-core.ts', 'lib/document-outlines.ts', 'lib/document-style.ts', 'lib/document-cover.ts',
  'lib/document-render.ts', 'lib/writing-rules.ts', 'lib/interview.ts', 'lib/writing-length.ts',
]);

const TITLES = { cover: 'Page de garde', intro: 'Introduction générale', a: 'Le port', b: 'Les missions', c: 'Le bilan', end: 'Conclusion générale', refs: 'Références bibliographiques' };
const KINDS = { cover: 'front', intro: 'introduction', a: 'chapter', b: 'chapter', c: 'chapter', end: 'conclusion', refs: 'back' };
// The same document seen by the app (its plan) and by the server (its sections).
const thesis = (...written) => ({
  parts: Object.entries(TITLES).map(([id, title]) => ({ id: `p-${id}`, sectionId: id, title, kind: KINDS[id], locked: false, written: written.includes(id), pages: 1, subparts: KINDS[id] === 'chapter' ? [{ id: `${id}1`, title: 'Un', pages: 4 }, { id: `${id}2`, title: 'Deux', pages: 2.5 }] : [] })),
  sections: Object.entries(TITLES).map(([id, title]) => ({ id, title, content_html: written.includes(id) ? '<p>Texte.</p>' : '' })),
});

test('mémoire au chapitre : le premier vient avec l’introduction, le dernier avec la conclusion', () => {
  const offers = (...written) => chapterOffers(thesis(...written).parts).map((o) => [o.sectionId, o.extra]);
  assert.deepEqual(offers(), [['a', 'l’introduction'], ['b', null], ['c', null]]);
  assert.deepEqual(offers('intro', 'a'), [['b', null], ['c', null]]);
  assert.deepEqual(offers('intro', 'a', 'c'), [['b', 'la conclusion']]);
  assert.deepEqual(offers('b', 'c'), [['a', 'l’introduction et la conclusion']]);
  assert.deepEqual(offers('a', 'b', 'c'), []);
  assert.equal(chapterOffers(thesis().parts)[0].pages, 6.5);
});

test('l’app annonce exactement ce que le serveur écrit', () => {
  for (const written of [[], ['intro', 'a'], ['intro', 'a', 'c'], ['b', 'c'], ['b']]) {
    const { parts, sections } = thesis(...written);
    for (const offer of chapterOffers(parts)) {
      const extra = sectionsForChapter(sections, offer.sectionId).filter((s) => s.id !== offer.sectionId).map((s) => (s.id === 'intro' ? 'l’introduction' : 'la conclusion')).join(' et ');
      assert.equal(extra, offer.extra ?? '');
    }
  }
});

test('chapitre déjà rédigé, inconnu ou autre section : rien à écrire, donc rien à payer', () => {
  const { sections } = thesis('a');
  for (const id of ['a', 'refs', 'intro', 'absent']) assert.deepEqual(sectionsForChapter(sections, id), []);
});
