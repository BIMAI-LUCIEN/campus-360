import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';
import { A, B, openFullDb, skip } from './helpers/pglite.mjs';

const RENDER = ['lib/document-style.ts', 'lib/document-cover.ts', 'lib/document-render.ts', 'lib/citation-style.ts'];
const r = await loadTsWithPackages('lib/references.ts', [...RENDER, 'lib/mobile-error.ts', 'lib/section-versions-core.ts']);
const g = await loadTsWithPackages('lib/source-grounding.ts', []);
const c = await loadTsWithPackages('lib/citation-style.ts', RENDER.slice(0, 3));

const TEXT = 'Université de Douala\nLE CONTRÔLE DES CHANTIERS EN MILIEU HUMIDE\nJean-Paul NKOLO et Marie Fouda\nÉditions Clé, Yaoundé\nChapitre 1 …';
const NOW = new Date('2026-12-27');
const answer = (data) => JSON.stringify(data);

test('une valeur absente de la source n’est pas gardée', () => {
  const found = r.parseReference(
    `Voici : ${answer({ authors: ['Nkolo, Jean-Paul', 'Fouda, Mireille', 'Inventé, Paul'], year: '2020', title: 'Le contrôle des chantiers en milieu humide', container: 'Revue africaine de génie civil', publisher: 'Éditions Clé' })}`,
    TEXT, NOW,
  );
  assert.deepEqual(found, {
    authors: ['Nkolo, Jean-Paul', 'Fouda'],
    year: null,
    title: 'Le contrôle des chantiers en milieu humide',
    container: null,
    publisher: 'Éditions Clé',
  });
  assert.equal(r.parseReference(answer({ year: 2020 }), `${TEXT} 2020`, NOW).year, '2020');
  assert.equal(r.parseReference(answer({ year: '2048' }), `${TEXT} 2048`, NOW).year, null);
  assert.equal(r.parseReference('désolé', TEXT, NOW), null);
  assert.equal(r.parseReference(null, TEXT, NOW), null);
});

test('les ouvrages sans fichier : titre et résumé seulement, avec leur étiquette', () => {
  const chunk = { chunk_id: '1', file_id: 'F1', page: 3, position: 0, content: 'Texte', rank: 1, title: 'Cours', mime: 'application/pdf', source_url: null };
  const work = (id, data) => ({ id, file_id: null, title: 'Béton', authors: ['Perchat, Jean'], year: '1998', doi: '10.1/x', url: null, abstract: null, ...data });
  const grounded = g.buildGroundedContext({
    personalIds: ['P1'], personalChunks: [], referenceIds: ['F1'], referenceChunks: [chunk],
    works: [work('w1', { file_id: 'f1' }), work('w2', { abstract: 'Le résumé.' }), work('w3')],
  });
  assert.match(grounded.context, /\[Source 3\] « Béton » — Perchat, Jean \(1998\)\nRésumé : Le résumé\./);
  assert.match(grounded.context, /\[Source 4\][^\n]*\nPas de résumé : seul le titre est connu\./);
  assert.match(grounded.context, /n'attribue rien d'autre à leurs auteurs/);
  assert.deepEqual(grounded.citations.map((x) => [x.label, x.referenceId]), [[2, 'w1'], [3, 'w2'], [4, 'w3']]);
  // Without a bibliography, the sources keep their former citations.
  assert.equal('referenceId' in g.buildGroundedContext({ personalIds: [], personalChunks: [], referenceIds: ['F1'], referenceChunks: [chunk] }).citations[0], false);
});

test('relevé, correction, Crossref, bibliographie : en base', { skip }, async () => {
  const pg = await openFullDb(fs);
  const one = async (sql, params) => (await pg.query(sql, params)).rows[0];
  const doc = (await one(`insert into public.app_documents (user_id, title, template_type, citation_style) values ($1, 'R', 'stage', 'apa') returning id`, [A])).id;
  const owner = { documentId: doc, userId: A };
  const addFile = async (title, role, text) => {
    const id = (await one(
      `insert into public.app_document_files (document_id, user_id, kind, origin, original_name, title, mime, bytes, source_role, status, page_count)
       values ($1, $2, 'source', 'text', $3, $3, 'application/pdf', 1, $4, 'ready', 1) returning id`, [doc, A, title, role])).id;
    await pg.query('insert into public.app_document_chunks (file_id, document_id, user_id, page, position, content) values ($1, $2, $3, 1, 0, $4)', [id, doc, A, text]);
    return id;
  };
  const book = await addFile('chantiers.pdf', 'reference', TEXT);
  const silent = await addFile('note_de_cours.pdf', 'reference', 'Rien ici');
  await addFile('journal.pdf', 'personal', 'Mon journal');

  let prompts = [];
  const ask = async (messages) => {
    prompts.push(messages[1].content);
    if (messages[1].content.includes('note_de_cours')) return null;
    return answer({ authors: ['Nkolo, Jean-Paul'], year: '2020', title: 'Le contrôle des chantiers en milieu humide', publisher: 'Éditions Clé' });
  };
  assert.deepEqual(await r.readSourceReferences(pg, owner, ask), { read: 1, failed: 1 });
  assert.equal(prompts.length, 2, 'le journal de l’étudiant n’est pas un ouvrage');
  let view = await r.referencesView(pg, owner);
  assert.equal(view.pending, 1);
  const [ref] = view.references;
  assert.deepEqual([ref.authors, ref.year, ref.missing, ref.cited, ref.verified], [['Nkolo, Jean-Paul'], null, ['année'], false, false]);
  const printed = c.applyCitations([{ title: 'I', content_html: c.citeTag([{ id: ref.id, page: null }], 'x') }], view.references, 'apa', true);
  assert.equal(printed[0].content_html, '(Nkolo, [À COMPLÉTER : année])');

  // Corrected, then read again: the correction stays.
  await r.changeReference(pg, owner, ref.id, { year: '2018', title: 'Mon titre' });
  prompts = [];
  await r.readSourceReferences(pg, owner, ask, { fileId: book });
  assert.equal(prompts.length, 1);
  await r.changeReference(pg, owner, ref.id, { verified: true });
  view = await r.referencesView(pg, owner);
  assert.deepEqual([view.references[0].title, view.references[0].year, view.references[0].verified, view.references[0].edited], ['Mon titre', '2018', true, true]);

  // The AI is silent at the time of writing: the source enters under its name, to complete.
  await r.readSourceReferences(pg, owner, ask, { withoutAi: true });
  view = await r.referencesView(pg, owner);
  assert.equal(view.pending, 0);
  assert.deepEqual([view.references[1].title, view.references[1].missing.length, view.references[1].file_id], ['note de cours', 3, silent]);

  // The same DOI enters once.
  const work = { title: 'Béton', authors: ['Perchat, Jean'], year: '1998', container: 'Revue', publisher: null, doi: '10.1000/ABC', url: null, abstract: 'Résumé' };
  const first = await r.addReference(pg, owner, 'crossref', work);
  assert.deepEqual(await r.addReference(pg, owner, 'crossref', { ...work, doi: '10.1000/abc' }), { id: first.id, added: false });
  const hand = await r.addReference(pg, owner, 'manual', { ...work, doi: null, title: 'À la main' });
  await assert.rejects(r.changeReference(pg, owner, hand.id, { doi: '10.1000/abc' }), (e) => e.status === 409);
  assert.equal((await r.writingWorks(pg, owner)).length, 4);

  // The bibliography typed by the student goes only with their agreement, and a copy is kept.
  const sections = [['Introduction', c.citeTag([{ id: first.id, page: null }], 'x')], ['Bibliographie', '<p>Ma liste</p>']];
  for (const [i, [title, html]] of sections.entries()) await pg.query('insert into public.app_document_sections (document_id, title, content_html, sort_order) values ($1, $2, $3, $4)', [doc, title, html, i]);
  const stored = async () => (await pg.query('select id, title, content_html from public.app_document_sections where document_id = $1 order by sort_order', [doc])).rows;
  view = await r.referencesView(pg, owner);
  assert.ok(view.ownBibliography);
  assert.deepEqual(view.references.filter((x) => x.cited).map((x) => x.id), [first.id]);
  assert.equal((await r.withCitations(pg, doc, 'apa', await stored()))[1].content_html, '<p>Ma liste</p>');
  await r.switchToAutoBibliography(pg, owner);
  assert.equal((await r.referencesView(pg, owner)).ownBibliography, null);
  assert.equal((await one('select content_html from public.app_document_section_versions')).content_html, '<p>Ma liste</p>');
  const before = JSON.stringify(await stored());
  await r.setCitationStyle(pg, owner, 'ieee');
  assert.equal(JSON.stringify(await stored()), before, 'changer de style ne touche pas au texte');
  const out = await r.withCitations(pg, doc, 'ieee', await stored());
  assert.equal(out[0].content_html, '[1]');
  assert.match(out[1].content_html, /^<p class="doc-reference">\[1\] J\. Perchat, « Béton »/);

  // Another account: nothing to see, nothing to change.
  const other = { documentId: doc, userId: B };
  for (const attempt of [
    () => r.referencesView(pg, other),
    () => r.addReference(pg, other, 'manual', work),
    () => r.changeReference(pg, other, first.id, { year: '2000' }),
    () => r.removeReference(pg, other, first.id),
    () => r.setCitationStyle(pg, other, 'apa'),
    () => r.switchToAutoBibliography(pg, other),
  ]) await assert.rejects(attempt(), (e) => e.status === 404);
  assert.deepEqual(await r.readSourceReferences(pg, other, async () => assert.fail('pas d’IA')), { read: 0, failed: 0 });
  assert.deepEqual(await r.writingWorks(pg, other), []);

  await r.removeReference(pg, owner, hand.id);
  await assert.rejects(r.removeReference(pg, owner, hand.id), (e) => e.status === 404);
  // A document without a style keeps its former citations.
  await pg.query('update public.app_documents set citation_style = null where id = $1', [doc]);
  assert.deepEqual(await r.writingWorks(pg, owner), []);
});
