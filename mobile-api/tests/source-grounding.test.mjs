import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTs, loadTsWithPackages } from './helpers/load-ts.mjs';
import { A, B, addCatalogPdf, addCourse, openFullDb, skip } from './helpers/pglite.mjs';

const { buildGroundedContext, buildSourcesContext, markCited, PERSONAL_HEADING, REFERENCE_HEADING } =
  await loadTs('lib/source-grounding.ts');

const chunk = (fileId, content, extra = {}) => ({
  chunk_id: `${fileId}-${content.length}`,
  file_id: fileId,
  page: 1,
  position: 0,
  content,
  rank: 1,
  title: `Titre ${fileId}`,
  mime: 'text/plain',
  source_url: null,
  ...extra,
});

test('buildSourcesContext : la numérotation reprend après le décalage', () => {
  const { context, citations } = buildSourcesContext(['b'], [chunk('b', 'texte')], 2);
  assert.match(context, /^\[Source 3\] « Titre b »/);
  assert.equal(citations[0].label, 3);
});

test('buildGroundedContext : documents de l’étudiant puis références, numérotation partagée', () => {
  const grounded = buildGroundedContext({
    personalIds: ['p1', 'p2'],
    personalChunks: [chunk('p1', 'Lundi : installation du serveur'), chunk('p2', 'Mardi : tests')],
    referenceIds: ['r1'],
    referenceChunks: [chunk('r1', 'Définition du réseau local', { mime: 'application/pdf', page: 4 })],
  });
  assert.ok(grounded);
  const personalAt = grounded.context.indexOf(PERSONAL_HEADING);
  const referenceAt = grounded.context.indexOf(REFERENCE_HEADING);
  assert.ok(personalAt >= 0 && referenceAt > personalAt, 'documents avant références');
  assert.match(grounded.context, /\[Source 1\] « Titre p1 »/);
  assert.match(grounded.context, /\[Source 3, p\.4\] « Titre r1 »/);
  assert.deepEqual(grounded.citations.map((c) => [c.label, c.role]), [[1, 'personal'], [2, 'personal'], [3, 'reference']]);
});

test('buildGroundedContext : un seul groupe, pas d’en-tête vide', () => {
  const onlyRefs = buildGroundedContext({
    personalIds: [],
    personalChunks: [],
    referenceIds: ['r1'],
    referenceChunks: [chunk('r1', 'Norme ISO')],
  });
  assert.ok(onlyRefs);
  assert.ok(!onlyRefs.context.includes(PERSONAL_HEADING));
  assert.match(onlyRefs.context, /\[Source 1\] « Titre r1 »/);
});

test('buildGroundedContext : rien de retrouvé → null', () => {
  assert.equal(buildGroundedContext({ personalIds: ['p'], personalChunks: [], referenceIds: [], referenceChunks: [] }), null);
});

test('markCited garde le rôle et place les sources citées en tête', () => {
  const grounded = buildGroundedContext({
    personalIds: ['p1'],
    personalChunks: [chunk('p1', 'a')],
    referenceIds: ['r1'],
    referenceChunks: [chunk('r1', 'b')],
  });
  const marked = markCited('<p>Selon la norme [Source 2].</p>', grounded.citations);
  assert.equal(marked[0].label, 2);
  assert.equal(marked[0].cited, true);
  assert.equal(marked[0].role, 'reference');
});

test('un PDF du catalogue ou de Mes cours comme source d’un document', { skip }, async (t) => {
  const { addPdfSource } = await loadTsWithPackages('lib/pdf-source.ts', ['lib/chunking.ts', 'lib/pdf-text.ts', 'lib/source-extraction.ts']);
  const { findAskedPdf } = await loadTsWithPackages('lib/pdf-search.ts', ['lib/pdf-text.ts', 'lib/source-extraction.ts']);
  const db = await openFullDb(fs);
  const documentId = (await db.query(`insert into public.app_documents (user_id, title) values ($1, 'Rapport') returning id`, [A])).rows[0].id;
  const target = { documentId, userId: A };
  // Text already stored: three pages, the second one unreadable.
  const store = async (column, id, path) => {
    const textId = (await db.query(`insert into public.app_pdf_texts (${column}, source_path, status, page_count, pages_read) values ($1, $2, 'ready', 3, 2) returning id`, [id, path])).rows[0].id;
    await db.query(`insert into public.app_pdf_text_pages (text_id, page, content, status) values
      ($1, 1, 'Introduction au réseau.', 'readable'), ($1, 2, '', 'unreadable'), ($1, 3, 'La topologie en étoile relie chaque poste au commutateur.', 'readable')`, [textId]);
    return { id: textId, status: 'ready', method: 'text', pageCount: 3, pagesRead: 2, error: null };
  };
  const rowsOf = async (table) => Number((await db.query(`select count(*) as n from public.${table} where document_id = $1`, [documentId])).rows[0].n);

  await addCatalogPdf(db, 'pdf_reseau', 'https://x/reseau.pdf', 'Réseaux L2');
  const catalogue = await findAskedPdf(db, A, { documentId: 'pdf_reseau' });
  const catalogueText = await store('document_id', 'pdf_reseau', 'https://x/reseau.pdf');

  await t.test('source du catalogue : référence, citée avec sa page', async () => {
    const { file, created } = await addPdfSource(db, target, catalogue, catalogueText);
    assert.deepEqual([created, file.origin, file.source_role, file.status, file.title, file.page_count], [true, 'catalogue', 'reference', 'ready', 'Réseaux L2', 3]);
    const { rows } = await db.query(
      `select c.id as chunk_id, c.file_id, c.page, c.position, c.content, 1 as rank, f.title, f.mime, f.source_url
         from public.app_document_chunks c join public.app_document_files f on f.id = c.file_id
        where c.document_id = $1 and c.tsv @@ to_tsquery('french', 'topologie')`, [documentId]);
    const grounded = buildGroundedContext({ personalIds: [], personalChunks: [], referenceIds: [file.id], referenceChunks: rows });
    assert.match(grounded.context, /\[Source 1, p\.3\] « Réseaux L2 »/);
  });

  await t.test('second ajout, même en même temps → aucune nouvelle ligne', async () => {
    const before = [await rowsOf('app_document_files'), await rowsOf('app_document_chunks')];
    const again = await Promise.all([addPdfSource(db, target, catalogue, catalogueText), addPdfSource(db, target, catalogue, catalogueText)]);
    assert.deepEqual(again.map((r) => r.created), [false, false]);
    assert.deepEqual([await rowsOf('app_document_files'), await rowsOf('app_document_chunks')], before);
  });

  await t.test('cours privé : son étudiant l’ajoute, un autre compte ne le trouve pas', async () => {
    const id = await addCourse(db, A, 'sha-a', 'Mon cours');
    const course = await findAskedPdf(db, A, { courseId: id });
    const text = await store('course_id', id, course.sourcePath);
    assert.equal((await addPdfSource(db, target, course, text)).file.origin, 'course');
    assert.equal(await findAskedPdf(db, B, { courseId: id }), null);
  });

  await t.test('document d’un autre compte → rien d’ajouté', async () => {
    const before = await rowsOf('app_document_files');
    assert.equal(await addPdfSource(db, { documentId, userId: B }, catalogue, catalogueText), null);
    assert.equal(await rowsOf('app_document_files'), before);
  });
});
