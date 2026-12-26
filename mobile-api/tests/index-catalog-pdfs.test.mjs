import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { indexCatalogPdfs } from '../scripts/index-catalog-pdfs.mjs';
import { loadTsWithPackages } from './helpers/load-ts.mjs';
import { buildPdf } from './helpers/make-pdf.mjs';
import { addCatalogPdf, openFullDb, skip } from './helpers/pglite.mjs';

const { ensurePdfText } = await loadTsWithPackages('lib/pdf-text.ts', ['lib/source-extraction.ts']);
const files = {
  texte: () => fs.readFileSync('tests/fixtures/source-3-pages.pdf'),
  scan: () => buildPdf(['', '']),
  protege: () => fs.readFileSync('tests/fixtures/source-protected.pdf'),
};

test('PDF déjà publiés : essai, lecture, relance, coupure', { skip }, async () => {
  const db = await openFullDb(fs);
  for (const name of Object.keys(files)) await addCatalogPdf(db, `pdf_${name}`, name, name);
  await addCatalogPdf(db, 'pdf_brouillon', 'texte');
  await db.query(`update public.documents set status = 'draft' where id = 'pdf_brouillon'`);
  const lines = [];
  let calls = 0;
  const run = (write, download = async (p) => { calls += 1; return files[p](); }) =>
    indexCatalogPdfs({ db, ensurePdfText, download, write, log: (line) => lines.push(line) });

  const dry = await run(false);
  assert.deepEqual([dry.total, dry.todo, dry.read, calls], [3, 3, 0, 0]);
  assert.equal((await db.query('select 1 from public.app_pdf_texts')).rows.length, 0, 'sans --write : aucune ligne');

  // Cut during the second PDF: the first one is kept.
  let left = 1;
  const cut = await run(true, async (p) => { if (left-- <= 0) throw new Error('coupure'); return files[p](); });
  assert.deepEqual([cut.read + cut.scans.length + cut.failures.filter((f) => /protégé/.test(f.reason)).length, cut.failures.filter((f) => /raté/.test(f.reason)).length], [1, 2]);

  calls = 0;
  const full = await run(true);
  assert.deepEqual([full.already, full.todo, calls], [1, 2, 2], 'reprend là où il s’est arrêté');
  const states = (await db.query('select document_id, status from public.app_pdf_texts order by document_id')).rows.map((r) => r.status);
  assert.deepEqual(states, ['failed', 'scan', 'ready'], '1 échec, 1 scan, 1 lu');

  const again = await run(true);
  assert.deepEqual([again.todo, calls], [0, 2], 'relance : rien à refaire');

  await db.exec('truncate public.app_pdf_texts cascade');
  const fresh = await run(true);
  assert.deepEqual([fresh.read, fresh.scans.length, fresh.failures.length], [1, 1, 1]);
  assert.match(lines.at(-1), /1 lus, 1 scans, 1 échecs/);
});
