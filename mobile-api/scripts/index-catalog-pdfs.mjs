/**
 * Reads the text of the PDFs already published in the catalogue (Module 45), one by one.
 *   node --env-file=<env file> scripts/index-catalog-pdfs.mjs            # lists what is left to read, writes nothing
 *   node --env-file=<env file> scripts/index-catalog-pdfs.mjs --write    # reads and stores
 *
 *   … --write --scans                                                     # also copies the scans with the AI: SPENDS OpenRouter credit
 *
 * Can be stopped and run again: a PDF already read, scanned or unreadable is not read
 * twice. No AI call without --scans. Prints the database host, never a secret.
 */

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';

import { loadTsWithPackages } from '../tests/helpers/load-ts.mjs';

const ERRORS = { protected: 'protégé par un mot de passe', damaged: 'abîmé', download: 'téléchargement raté' };

/** Reads what is left. `download(filePath)` returns the bytes of a PDF. */
export const indexCatalogPdfs = async ({ db, download, ensurePdfText, write = false, log = console.log }) => {
  const { rows } = await db.query(
    `select d.id, d.title, d.file_path, t.status, t.error
       from public.documents d
       left join public.app_pdf_texts t on t.document_id = d.id and t.source_path = d.file_path
      where d.status = 'published' and coalesce(d.file_path, '') <> ''
      order by d.created_at, d.id`,
  );
  const todo = rows.filter((row) => !row.status || row.status === 'reading' || row.error === 'download');
  const report = { total: rows.length, already: rows.length - todo.length, todo: todo.length, read: 0, scans: [], failures: [] };
  log(`${report.total} PDF publiés, ${report.already} déjà traités, ${report.todo} à lire.`);
  if (!write) {
    for (const row of todo) log(`  à lire : ${row.id} « ${row.title} »`);
    log('Mode essai : rien n’est écrit. Ajoute --write pour lire et enregistrer.');
    return report;
  }
  for (const [index, row] of todo.entries()) {
    const label = `[${index + 1}/${todo.length}] ${row.id} « ${row.title} »`;
    try {
      const text = await ensurePdfText(db, { documentId: row.id, sourcePath: row.file_path }, () => download(row.file_path));
      if (text.status === 'ready') {
        report.read += 1;
        log(`${label} : lu, ${text.pagesRead} pages avec du texte sur ${text.pageCount}`);
      } else if (text.status === 'scan') {
        report.scans.push({ id: row.id, title: row.title, pages: text.pageCount });
        log(`${label} : scan, ${text.pageCount} pages`);
      } else {
        const reason = text.status === 'reading' ? 'lecture en cours ailleurs' : ERRORS[text.error];
        report.failures.push({ id: row.id, title: row.title, reason });
        log(`${label} : ÉCHEC, ${reason}`);
      }
    } catch (error) {
      report.failures.push({ id: row.id, title: row.title, reason: error.message });
      log(`${label} : ÉCHEC, ${error.message}`);
    }
  }
  log(`Bilan : ${report.read} lus, ${report.scans.length} scans, ${report.failures.length} échecs.`);
  return report;
};

/** Copies the scans page by page with the AI. Pages already copied are not paid again. */
export const readCatalogScans = async ({ db, download, openPdfPages, readScan, transcribePage, log = console.log }) => {
  const { rows } = await db.query(
    `select t.id, t.page_count, d.title, d.file_path
       from public.app_pdf_texts t join public.documents d on d.id = t.document_id and d.file_path = t.source_path
      where d.status = 'published' and (t.status = 'scan' or (t.status = 'reading' and t.method = 'image'))
        and (select count(*) from public.app_pdf_text_pages p where p.text_id = t.id) < t.page_count
      order by d.created_at, d.id`,
  );
  log(`${rows.length} scans à lire en image, ${rows.reduce((sum, row) => sum + row.page_count, 0)} pages au plus.`);
  const reports = [];
  for (const row of rows) {
    try {
      const pages = await openPdfPages(await download(row.file_path));
      try {
        const report = await readScan(db, row.id, async (page) => transcribePage(await pages.image(page)));
        if (!report) log(`« ${row.title} » : lecture en cours ailleurs`);
        else log(`« ${row.title} » : ${report.readNow} pages lues maintenant, ${report.readable} lisibles, illisibles ou vides : ${report.unreadable.join(', ') || 'aucune'}${report.done ? '' : ' — INTERROMPU, relancer'}`);
        reports.push({ id: row.id, ...report });
      } finally {
        await pages.close();
      }
    } catch (error) {
      log(`« ${row.title} » : ÉCHEC, ${error.message}`);
      reports.push({ id: row.id, done: false, error: error.message });
    }
  }
  return reports;
};

const main = async () => {
  process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  // Only the address given explicitly: a file found by chance could point at another database.
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL absente : lance avec node --env-file=<fichier>.');
  const { hostname } = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  console.log(`Base : ${hostname}`);

  const { ensurePdfText } = await loadTsWithPackages('lib/pdf-text.ts', ['lib/source-extraction.ts']);
  const { fetchCatalogPdf } = await loadTsWithPackages('lib/catalog-pdf.ts', [
    'lib/cloudinary.ts', 'lib/mobile-error.ts', 'lib/pdf-text.ts', 'lib/source-extraction.ts',
  ]);
  const db = new pg.Pool({
    connectionString: url,
    max: 2,
    ssl: local ? false : { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true' },
  });
  const write = process.argv.includes('--write');
  const download = async (filePath) => Buffer.from(await fetchCatalogPdf(filePath));
  try {
    const report = await indexCatalogPdfs({ db, ensurePdfText, download, write });
    if (report.failures.length) process.exitCode = 1;
    if (process.argv.includes('--scans') && write) {
      if (!process.env.OPENROUTER_API_KEY) throw new Error('OPENROUTER_API_KEY absente.');
      const { openPdfPages, readScan, transcribePage, setCostDatabase } = await loadTsWithPackages('lib/pdf-scan.ts', ['lib/llm.ts']);
      setCostDatabase(db);
      const started = new Date();
      const reports = await readCatalogScans({ db, download, openPdfPages, readScan, transcribePage });
      if (reports.some((r) => !r.done)) process.exitCode = 1;
      // Costs are recorded in the background: leave the last ones time to land.
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      const { rows } = await db.query(
        `select count(*) as calls, sum(cost_usd) as usd from public.app_ai_costs where feature = 'Campus 360 PDF Scan' and created_at >= $1`,
        [started],
      );
      console.log(`IA : ${rows[0].calls} appels, ${rows[0].usd ?? 'coût non fourni'} $`);
    }
  } finally {
    await db.end();
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
