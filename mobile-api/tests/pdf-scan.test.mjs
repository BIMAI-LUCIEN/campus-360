import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { readCatalogScans } from '../scripts/index-catalog-pdfs.mjs';
import { loadTsWithPackages } from './helpers/load-ts.mjs';
import { buildPdf } from './helpers/make-pdf.mjs';
import { A, B, addCatalogPdf, addCourse, openFullDb, skip } from './helpers/pglite.mjs';

const { CourseScanError, MAX_COURSE_SCAN_PAGES, openPdfPages, parseScanAnswer, readScan, scanPrivateCourse, transcribePage } =
  await loadTsWithPackages('lib/pdf-scan.ts', ['lib/llm.ts', 'lib/mobile-error.ts', 'lib/pdf-text.ts', 'lib/source-extraction.ts']);
const { ensurePdfText, loadPdfPages } = await loadTsWithPackages('lib/pdf-text.ts', ['lib/source-extraction.ts']);

test('réponse de l’IA : lisible, vide, illisible, hors format', async () => {
  assert.deepEqual(parseScanAnswer('LISIBLE\nLa loi d’Ohm : U = R × I'), { state: 'text', text: 'La loi d’Ohm : U = R × I' });
  assert.deepEqual(parseScanAnswer('**VIDE**'), { state: 'empty' });
  assert.deepEqual(parseScanAnswer('ILLISIBLE\nPeut-être un cours de chimie'), { state: 'unreadable' });
  assert.deepEqual(parseScanAnswer('LISIBLE\n[illisible] le [illisible]'), { state: 'unreadable' });
  assert.equal(parseScanAnswer('Voici le texte de la page : …'), null);
  const answers = ['Bien sûr !', 'Bien sûr !'];
  assert.deepEqual(await transcribePage('data:', async () => answers.pop()), { state: 'unreadable' }, 'hors format deux fois : rien de deviné');
  assert.equal(await transcribePage('data:', async () => null), null, 'IA en panne : pas une page illisible');
});

test('image d’une page', async () => {
  const pages = await openPdfPages(fs.readFileSync('tests/fixtures/source-3-pages.pdf'));
  assert.equal(pages.pageCount, 3);
  assert.match(await pages.image(2), /^data:image\/jpeg;base64,\/9j/);
  await pages.close();
});

test('scan lu une seule fois, page par page', { skip }, async (t) => {
  const db = await openFullDb(fs);
  const scan = async (id, count = 4) => {
    await addCatalogPdf(db, id, id, id);
    return ensurePdfText(db, { documentId: id, sourcePath: id }, async () => buildPdf(Array(count).fill('')));
  };
  const reader = (failAt = 0) => {
    const read = async (page) => {
      if (page === failAt) return null;
      read.pages.push(page);
      return page === 3 ? { state: 'unreadable' } : { state: 'text', text: `Texte de la page ${page}` };
    };
    read.pages = [];
    return read;
  };

  await t.test('4 pages dont 1 illisible → 3 textes et 1 page signalée', async () => {
    const text = await scan('s1');
    assert.equal(text.status, 'scan');
    const report = await readScan(db, text.id, reader());
    assert.deepEqual(report, { done: true, readNow: 4, readable: 3, unreadable: [3] });
    const after = await ensurePdfText(db, { documentId: 's1', sourcePath: 's1' }, async () => assert.fail('pas de relecture'));
    assert.deepEqual([after.status, after.method, after.pagesRead, after.pageCount], ['ready', 'image', 3, 4]);
    assert.deepEqual((await loadPdfPages(db, text.id)).map((p) => p.readable), [true, true, false, true]);
    assert.equal(await readScan(db, text.id, reader()), null, 'déjà lu : rien à payer');
  });

  await t.test('coupure → reprise sans relire les pages faites', async () => {
    const text = await scan('s2');
    const cut = reader(3);
    assert.deepEqual([(await readScan(db, text.id, cut)).done, cut.pages], [false, [1, 2]]);
    const thrown = async (page) => { if (page === 4) throw new Error('réseau'); return reader()(page); };
    await assert.rejects(readScan(db, text.id, thrown), /réseau/);
    const rest = reader();
    assert.deepEqual([(await readScan(db, text.id, rest)).done, rest.pages], [true, [4]]);
  });

  await t.test('une seule lecture à la fois ; aucune page lisible → reste un scan', async () => {
    const text = await scan('s3', 2);
    const [a, b] = await Promise.all([readScan(db, text.id, reader()), readScan(db, text.id, reader())]);
    assert.equal([a, b].filter(Boolean).length, 1);
    const blank = await scan('s4', 2);
    const report = await readScan(db, blank.id, async () => ({ state: 'unreadable' }));
    assert.deepEqual([report.done, report.readable], [true, 0]);
    assert.equal((await db.query('select status from public.app_pdf_texts where id = $1', [blank.id])).rows[0].status, 'scan');
  });

  await t.test('script : scans du catalogue, puis plus rien à lire', async () => {
    await scan('s5', 2);
    const run = () => readCatalogScans({
      db, openPdfPages, readScan, log: () => {}, download: async () => buildPdf(['', '']),
      transcribePage: async (image) => { assert.match(image, /^data:image/); return { state: 'text', text: 'ok' }; },
    });
    assert.deepEqual((await run()).map((r) => [r.done, r.readNow]), [[true, 2]]);
    assert.deepEqual(await run(), []);
  });
});

test('E1 : scans personnels de Mes cours (Pass Révision, 40 pages max, une seule fois)', { skip }, async (t) => {
  const db = await openFullDb(fs);
  const grantPass = async (userId, fromOffset = '-1 hour', toOffset = '+1 day') => {
    await db.query('delete from public.app_revision_passes where user_id = $1', [userId]);
    await db.query(
      `insert into public.app_revision_passes (user_id, starts_at, expires_at, source, reference_id)
       values ($1, now() + $2::interval, now() + $3::interval, 'purchase', $4)`,
      [userId, fromOffset, toOffset, `test-e1-${userId}`],
    );
  };
  const makeFakePages = (count) => async () => ({
    pageCount: count,
    image: async (page) => `data:image/jpeg;base64,PAGE_${page}`,
    close: async () => {},
  });

  const makeCourseScan = async (userId, sha, pageCount) => {
    const courseId = await addCourse(db, userId, sha, `Scan ${sha}`);
    await db.query('update public.app_courses set page_count = $2 where id = $1', [courseId, pageCount]);
    const pdf = buildPdf(Array(pageCount).fill(''));
    const storageKey = (await db.query('select storage_key from public.app_courses where id = $1', [courseId])).rows[0].storage_key;
    await ensurePdfText(db, { courseId, sourcePath: storageKey }, async () => pdf);
    return { courseId, pdf };
  };

  await t.test('sans Pass Révision → 402 PASS_REQUIRED, rien de lu', async () => {
    const { courseId, pdf } = await makeCourseScan(A, 'e1-no-pass', 3);
    let called = 0;
    await assert.rejects(
      scanPrivateCourse(
        {
          db,
          readFile: async () => pdf,
          openPages: makeFakePages(3),
          transcribe: async () => {
            called += 1;
            return { state: 'text', text: 'ok' };
          },
        },
        { userId: A, courseId },
      ),
      (err) => err instanceof CourseScanError && err.status === 402 && err.code === 'PASS_REQUIRED',
    );
    assert.equal(called, 0);
  });

  await t.test('avec Pass mais > 40 pages → 422 SCAN_TOO_LONG, rien de lu', async () => {
    await grantPass(A);
    const over = MAX_COURSE_SCAN_PAGES + 1;
    const { courseId, pdf } = await makeCourseScan(A, 'e1-too-long', over);
    let called = 0;
    await assert.rejects(
      scanPrivateCourse(
        {
          db,
          readFile: async () => pdf,
          openPages: makeFakePages(over),
          transcribe: async () => {
            called += 1;
            return { state: 'text', text: 'ok' };
          },
        },
        { userId: A, courseId },
      ),
      (err) => err instanceof CourseScanError && err.status === 422 && err.code === 'SCAN_TOO_LONG',
    );
    assert.equal(called, 0);
  });

  await t.test('autre compte → 404', async () => {
    await grantPass(B);
    const { courseId, pdf } = await makeCourseScan(A, 'e1-other', 2);
    await assert.rejects(
      scanPrivateCourse({ db, readFile: async () => pdf, openPages: makeFakePages(2) }, { userId: B, courseId }),
      (err) => err.status === 404,
    );
  });

  await t.test('avec Pass et ≤ 40 pages : reprise après budget dépassé, jamais relu, reste prêt après fin du Pass', async () => {
    await grantPass(A);
    const { courseId, pdf } = await makeCourseScan(A, 'e1-ok', 4);
    const seen = [];
    let tick = 0;
    // Budget lets 2 pages run on first call, then returns partial
    const first = await scanPrivateCourse(
      {
        db,
        readFile: async () => pdf,
        openPages: makeFakePages(4),
        now: () => tick,
        budgetMs: 100,
        transcribe: async (img) => {
          seen.push(img);
          tick += 60;
          return img.endsWith('PAGE_3') ? { state: 'unreadable' } : { state: 'text', text: `Contenu ${img}` };
        },
      },
      { userId: A, courseId },
    );
    assert.deepEqual(first, { status: 'partial', done: 2, total: 4 });
    assert.deepEqual(seen, ['data:image/jpeg;base64,PAGE_1', 'data:image/jpeg;base64,PAGE_2']);

    // Second call finishes pages 3 and 4 without re-reading 1 and 2
    const second = await scanPrivateCourse(
      {
        db,
        readFile: async () => pdf,
        openPages: makeFakePages(4),
        transcribe: async (img) => {
          seen.push(img);
          return img.endsWith('PAGE_3') ? { state: 'unreadable' } : { state: 'text', text: `Contenu ${img}` };
        },
      },
      { userId: A, courseId },
    );
    assert.deepEqual(second, { status: 'ready', alreadyReady: false, readable: 3, unreadable: [3], pageCount: 4 });
    assert.equal(seen.length, 4, 'chaque page est lue une seule fois');

    // Pass expires: the course stays ready and never requires re-scanning
    await grantPass(A, '-2 days', '-1 day');
    const afterExpiry = await scanPrivateCourse(
      {
        db,
        readFile: async () => assert.fail('pas de relecture du fichier'),
        openPages: makeFakePages(4),
        transcribe: async () => assert.fail('pas de second appel IA'),
      },
      { userId: A, courseId },
    );
    assert.equal(afterExpiry.status, 'ready');
    assert.equal(afterExpiry.alreadyReady, true);
  });
});
