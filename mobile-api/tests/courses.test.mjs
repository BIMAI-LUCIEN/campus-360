import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { loadTs, loadTsWithPackages } from './helpers/load-ts.mjs';
import { buildPdf } from './helpers/make-pdf.mjs';
import { A, B, addCatalogPdf, asPool, openFullDb, skip } from './helpers/pglite.mjs';

const { deleteCourse, findCourseFile, getCourse, importCourse, listCourses, proposeCourse, renameCourse } = await loadTsWithPackages('lib/courses.ts', [
  'lib/catalog-duplicates.ts', 'lib/file-validation.ts', 'lib/mobile-error.ts', 'lib/pdf-dedup.ts', 'lib/pdf-text.ts', 'lib/source-extraction.ts',
]);
const { minhashSignature, normalizeText, sha256, textFingerprint } = await loadTs('lib/pdf-dedup.ts');
const { deleteAccount } = await loadTs('lib/account-deletion.ts');
const fixture = (name) => fs.readFileSync(path.resolve('tests/fixtures', name));

// A disk in memory that keeps the list of what it holds.
const disk = () => {
  const kept = new Map();
  let n = 0;
  return {
    kept,
    save: async (userId, extension, data) => { const key = `${userId}/${(n += 1)}.${extension}`; kept.set(key, data); return key; },
    read: async (key) => { if (!kept.has(key)) throw new Error('absent'); return kept.get(key); },
    remove: async (key) => { kept.delete(key); },
  };
};
const WORDS = 'matrice vecteur fonction limite intégrale dérivée suite série espace base noyau image rang trace valeur propre tangente aire volume courbe somme produit racine degré'.split(' ');
// A course of its own: different words for each seed, long enough to be compared.
const courseText = (seed) => Array.from({ length: 160 }, (_, i) => `${WORDS[(i * seed + i * i) % WORDS.length]}${(i * seed) % 97}`).join(' ');
const pdfOf = (seed) => buildPdf([courseText(seed)]);
const status = (code) => (error) => { assert.equal(error.status, code, error.message); return true; };

const setup = async () => {
  const db = asPool(await openFullDb(fs));
  const files = disk();
  const add = (userId, buffer, extra = {}) => importCourse(db, files, { userId, buffer, declaredMime: 'application/pdf', originalName: 'mon_cours.pdf', ...extra });
  const count = async (table) => Number((await db.query(`select count(*) as n from public.${table}`)).rows[0].n);
  const pass = (userId, from, to) => db.query(
    `insert into public.app_revision_passes (user_id, starts_at, expires_at, source, reference_id) values ($1, now() + $2::interval, now() + $3::interval, 'purchase', 'test')`, [userId, from, to]);
  return { db, files, add, count, pass };
};

test('Mes cours : importer, lister, renommer, supprimer', { skip }, async (t) => {
  const { db, files, add, count } = await setup();
  let id;

  await t.test('import : titre propre, texte rangé, fichier gardé une fois', async () => {
    const { course, created } = await add(A, pdfOf(1));
    id = course.id;
    assert.deepEqual([created, course.title, course.pageCount, course.readable, course.proposal], [true, 'mon cours', 1, true, null]);
    const again = await add(A, pdfOf(1));
    assert.deepEqual([again.created, again.course.id, files.kept.size], [false, id, 1]);
    const list = await listCourses(db, A);
    assert.deepEqual([list.count, list.limit, list.passActive, list.courses.length], [1, 3, false, 1]);
  });

  await t.test('un scan se garde, l’IA ne peut pas le lire', async () => {
    const { course } = await add(B, buildPdf(['', '']));
    assert.deepEqual([course.readable, course.pageCount], [false, 2]);
  });

  await t.test('faux PDF, PDF abîmé → 400 ; protégé → 422 ; trop lourd → 413 ; rien de rangé', async () => {
    const before = [files.kept.size, await count('app_courses')];
    await assert.rejects(add(A, Buffer.from('bonjour, je suis un texte')), status(400));
    await assert.rejects(add(A, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), status(400));
    await assert.rejects(add(A, Buffer.from('%PDF-1.4 rien dedans')), status(400));
    await assert.rejects(add(A, Buffer.alloc(0)), status(400));
    await assert.rejects(add(A, fixture('source-protected.pdf')), status(422));
    await assert.rejects(add(A, Buffer.concat([Buffer.from('%PDF-1.4'), Buffer.alloc(20 * 1024 * 1024)])), status(413));
    assert.deepEqual([files.kept.size, await count('app_courses')], before);
  });

  await t.test('un autre compte ne voit rien → 404', async () => {
    await assert.rejects(getCourse(db, B, id), status(404));
    await assert.rejects(renameCourse(db, B, id, 'Volé'), status(404));
    await assert.rejects(deleteCourse(db, files, B, id), status(404));
    await assert.rejects(getCourse(db, A, 'pas-un-id'), status(404));
    assert.equal((await getCourse(db, A, id)).title, 'mon cours');
  });

  await t.test('renommer : titre vide refusé, lignes nettoyées', async () => {
    assert.equal((await renameCourse(db, A, id, '  Algèbre\n L1 ')).title, 'Algèbre L1');
    await assert.rejects(renameCourse(db, A, id, ' \n '), status(400));
  });

  await t.test('supprimer efface la ligne, le texte et le fichier', async () => {
    const texts = await count('app_pdf_texts');
    const { storageKey } = await findCourseFile(db, id);
    assert.ok(files.kept.has(storageKey));
    await deleteCourse(db, files, A, id);
    assert.deepEqual([files.kept.has(storageKey), await count('app_pdf_texts'), await findCourseFile(db, id)], [false, texts - 1, null]);
  });

  await t.test('supprimer le compte efface aussi ses cours et leurs fichiers', async () => {
    const { course } = await add(A, pdfOf(2));
    const { storageKey } = await findCourseFile(db, course.id);
    for (const table of ['session', 'account', 'verification', 'user']) {
      await db.query(`create table if not exists public."${table}" (id text, "userId" text, identifier text)`);
    }
    await deleteAccount({ appUserId: A, betterAuthUserId: 'a@example.com', email: 'a@example.com' }, {
      pool: db, logoutWhatsApp: async () => true, deleteFile: files.remove, canStoreFiles: () => true,
    });
    assert.deepEqual([files.kept.has(storageKey), (await listCourses(db, A)).count], [false, 0]);
  });
});

test('Mes cours : 3 sans Pass, 20 avec, rien d’effacé ensuite', { skip }, async (t) => {
  const { db, files, add, pass } = await setup();

  await t.test('deux envois simultanés à la dernière place → un seul accepté', async () => {
    await add(A, pdfOf(1));
    await add(A, pdfOf(2));
    const results = await Promise.allSettled([add(A, pdfOf(3)), add(A, pdfOf(4))]);
    assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
    assert.equal(results.find((r) => r.status === 'rejected').reason.status, 402);
    assert.deepEqual([(await listCourses(db, A)).count, files.kept.size], [3, 3]);
  });

  await t.test('4e PDF → 402 avec le décompte ; un autre compte garde ses places', async () => {
    await assert.rejects(add(A, pdfOf(5)), (error) => {
      assert.deepEqual([error.status, error.space], [402, { count: 3, limit: 3, passActive: false }]);
      return true;
    });
    assert.equal((await add(B, pdfOf(5))).created, true);
  });

  await t.test('avec le Pass : 20, puis 409 ; à la fin du Pass tout reste, l’ajout est bloqué', async () => {
    await pass(A, '-1 hour', '1 hour');
    for (let seed = 6; seed < 23; seed += 1) await add(A, pdfOf(seed));
    assert.deepEqual([(await listCourses(db, A)).count, (await listCourses(db, A)).limit], [20, 20]);
    await assert.rejects(add(A, pdfOf(30)), status(409));
    await db.query(`update public.app_revision_passes set expires_at = now() - interval '1 minute'`);
    const after = await listCourses(db, A);
    assert.deepEqual([after.count, after.limit, after.courses.length], [20, 3, 20]);
    await assert.rejects(add(A, pdfOf(30)), status(402));
    assert.ok(await findCourseFile(db, after.courses[0].id));
  });
});

test('Mes cours et le catalogue', { skip }, async (t) => {
  const { db, files, add, count } = await setup();
  const inCatalogue = pdfOf(40);
  const text = normalizeText([courseText(40)]);
  await addCatalogPdf(db, 'doc_40', 'https://x/40.pdf', 'Maths L1');
  await db.query('update public.documents set file_sha256 = $1, text_fingerprint = $2, minhash = $3 where id = $4', [sha256(inCatalogue), textFingerprint(text), minhashSignature(text), 'doc_40']);

  await t.test('même fichier → celui du catalogue, place non prise', async () => {
    const result = await add(A, inCatalogue);
    assert.deepEqual(result, { course: null, created: false, duplicate: { id: 'doc_40', title: 'Maths L1', exact: true } });
    assert.deepEqual([files.kept.size, (await listCourses(db, A)).count], [0, 0]);
  });

  await t.test('même texte dans un autre fichier → reconnu aussi ; « garder ma copie » reste possible', async () => {
    const copy = Buffer.concat([inCatalogue, Buffer.from('\n%copie')]);
    assert.equal((await add(A, copy)).duplicate.id, 'doc_40');
    assert.equal((await add(A, copy, { keep: true })).created, true);
  });

  await t.test('un PDF retiré du catalogue n’est jamais proposé', async () => {
    await db.query(`update public.documents set status = 'archived' where id = 'doc_40'`);
    assert.equal((await add(B, inCatalogue)).created, true);
  });

  const { course } = await add(A, pdfOf(41));
  let sent = 0;
  const send = async ({ buffer, originalName }) => {
    sent += 1;
    await new Promise((done) => setTimeout(done, 20));
    return (await db.query(
      `insert into public.pdf_uploads (batch_id, uploader_id, source, status, original_name, file_size, file_sha256, rights_declared)
       values ($1, $2, 'student', 'pending_review', $3, $4, $5, true) returning id`,
      [course.id, A, originalName, buffer.length, sha256(buffer)],
    )).rows[0].id;
  };
  const propose = (extra = {}) => proposeCourse(db, files, { userId: A, id: course.id, rightsDeclared: true, ...extra }, send);

  await t.test('sans droits déclarés → 400 ; autre compte → 404 ; rien d’envoyé', async () => {
    await assert.rejects(propose({ rightsDeclared: false }), status(400));
    await assert.rejects(propose({ userId: B }), status(404));
    assert.equal(sent, 0);
  });

  await t.test('envoi raté → le cours peut être proposé à nouveau', async () => {
    await assert.rejects(proposeCourse(db, files, { userId: A, id: course.id, rightsDeclared: true }, async () => { throw new Error('panne'); }), /panne/);
    assert.equal((await getCourse(db, A, course.id)).proposal, null);
  });

  await t.test('deux propositions, en même temps puis après → une seule contribution', async () => {
    const uploads = await count('pdf_uploads');
    const [first, second] = await Promise.allSettled([propose(), propose()]);
    assert.equal(first.value.proposal.status, 'pending_review');
    assert.equal(second.reason?.status, 409);
    assert.equal((await propose()).proposal.status, 'pending_review');
    assert.deepEqual([sent, (await count('pdf_uploads')) - uploads], [1, 1]);
  });

  await t.test('supprimer le cours laisse la contribution déjà acceptée par l’étudiant', async () => {
    const uploads = await count('pdf_uploads');
    await deleteCourse(db, files, A, course.id);
    assert.equal(await count('pdf_uploads'), uploads);
  });
});
