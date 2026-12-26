import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';
import { buildPdf } from './helpers/make-pdf.mjs';
import { A, addCatalogPdf, addCourse, openFullDb, skip } from './helpers/pglite.mjs';

const { ensurePdfText, findPdfText, loadPdfPages, unreadableMessage } = await loadTsWithPackages('lib/pdf-text.ts', ['lib/source-extraction.ts']);
const fixture = (name) => fs.readFileSync(path.resolve('tests/fixtures', name));
const counted = (get) => {
  const fn = async () => { fn.calls += 1; return get(fn.calls); };
  fn.calls = 0;
  return fn;
};

test('texte des PDF rangé une seule fois', { skip }, async (t) => {
  const db = await openFullDb(fs);
  let n = 0;
  const pdf = async (sourcePath = 'https://x/a.pdf') => {
    const documentId = `pdf_${(n += 1)}`;
    await addCatalogPdf(db, documentId, sourcePath);
    return { documentId, sourcePath };
  };
  const rowsOf = async (id) => Number((await db.query('select count(*) as n from public.app_pdf_text_pages where text_id = $1', [id])).rows[0].n);

  await t.test('3 pages → 3 lignes ; second appel sans téléchargement', async () => {
    const ref = await pdf();
    const download = counted(() => fixture('source-3-pages.pdf'));
    const text = await ensurePdfText(db, ref, download);
    assert.deepEqual([text.status, text.method, text.pageCount, text.pagesRead, text.error], ['ready', 'text', 3, 3, null]);
    assert.equal(await rowsOf(text.id), 3);
    assert.equal((await ensurePdfText(db, ref, download)).id, text.id);
    assert.equal(download.calls, 1);
    const pages = await loadPdfPages(db, text.id);
    assert.match(pages[1].text, /42 milliards/);
    assert.deepEqual((await loadPdfPages(db, text.id, [3])).map((p) => p.page), [3]);
    assert.equal(unreadableMessage(text), null);
  });

  await t.test('deux demandes en même temps → une lecture', async () => {
    const ref = await pdf();
    const download = counted(() => fixture('source-3-pages.pdf'));
    const [a, b] = await Promise.all([ensurePdfText(db, ref, download), ensurePdfText(db, ref, download)]);
    assert.deepEqual([a.id, a.status, download.calls], [b.id, 'ready', 1]);
  });

  await t.test('lecture prise par un autre processus → en préparation, reprise si elle a été coupée', async () => {
    const ref = await pdf();
    await db.query('insert into public.app_pdf_texts (document_id, source_path) values ($1, $2)', [ref.documentId, ref.sourcePath]);
    const download = counted(() => fixture('source-3-pages.pdf'));
    const busy = await ensurePdfText(db, ref, download);
    assert.deepEqual([busy.status, download.calls, unreadableMessage(busy).status], ['reading', 0, 409]);
    await db.query(`update public.app_pdf_texts set started_at = now() - interval '11 minutes' where document_id = $1`, [ref.documentId]);
    assert.equal((await ensurePdfText(db, ref, download)).status, 'ready');
    assert.equal(download.calls, 1);
  });

  await t.test('protégé, abîmé, scanné : raison claire, jamais relu', async () => {
    for (const [data, status, error, message] of [
      [fixture('source-protected.pdf'), 'failed', 'protected', /mot de passe/],
      [Buffer.from('%PDF-1.4 cassé'), 'failed', 'damaged', /abîmé/],
      [buildPdf(['', '', '', '']), 'scan', null, /scanné/],
      [buildPdf(['Scanned by CamScanner', 'Scanned by CamScanner']), 'scan', null, /scanné/],
    ]) {
      const ref = await pdf();
      const download = counted(() => data);
      const text = await ensurePdfText(db, ref, download);
      await ensurePdfText(db, ref, download);
      assert.deepEqual([text.status, text.error, download.calls, await rowsOf(text.id)], [status, error, 1, 0]);
      assert.match(unreadableMessage(text).message, message);
      if (status === 'scan') assert.ok(text.pageCount >= 2, 'nombre de pages connu même sans texte');
    }
  });

  await t.test('fichier remplacé par l’admin → relu, anciens résumés retirés', async () => {
    const ref = await pdf();
    const old = await ensurePdfText(db, ref, counted(() => fixture('source-3-pages.pdf')));
    await db.query(`insert into public.app_pdf_study (text_id, kind, content) values ($1, 'summary', '{}')`, [old.id]);
    const next = { ...ref, sourcePath: 'https://x/b.pdf' };
    assert.equal(await findPdfText(db, next), null);
    const text = await ensurePdfText(db, next, counted(() => buildPdf(['Le nouveau cours parle de thermodynamique appliquee.'])));
    assert.equal(text.pageCount, 1);
    assert.equal(await rowsOf(old.id), 0);
    assert.equal((await db.query('select 1 from public.app_pdf_study')).rows.length, 0);
  });

  await t.test('téléchargement raté → réessayé à la demande suivante, pas noté comme un scan', async () => {
    const ref = await pdf();
    const download = counted((call) => {
      if (call === 1) throw new Error('réseau coupé');
      return fixture('source-3-pages.pdf');
    });
    const failed = await ensurePdfText(db, ref, download);
    assert.deepEqual([failed.status, failed.error, unreadableMessage(failed).status], ['failed', 'download', 503]);
    assert.equal((await ensurePdfText(db, ref, download)).status, 'ready');
  });

  await t.test('PDF privé, plus de 200 pages, page vide et caractère nul', async () => {
    const courseId = await addCourse(db, A, 'long');
    const lines = Array.from({ length: 230 }, (_, i) => `Page numero ${i + 1} du cours de resistance des materiaux`);
    lines[4] = '';
    lines[5] = 'Avant\\000apres : la contrainte normale vaut N sur S';
    const text = await ensurePdfText(db, { courseId, sourcePath: 'cle' }, counted(() => buildPdf(lines)));
    assert.deepEqual([text.status, text.pageCount, text.pagesRead], ['ready', 230, 229]);
    const pages = await loadPdfPages(db, text.id, [5, 230]);
    assert.deepEqual([pages[0].readable, pages[1].readable], [false, true]);
    assert.match(pages[1].text, /numero 230/);
  });
});
