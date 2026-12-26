import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { A, addCatalogPdf, addCourse, B, openFullDb, skip } from './helpers/pglite.mjs';

const FILE = 'sql/0042_pdf_text_and_courses.sql';
const TABLES = ['app_courses', 'app_pdf_texts', 'app_pdf_text_pages', 'app_pdf_study'];
const count = async (db, table) => Number((await db.query(`select count(*) as n from public.${table}`)).rows[0].n);

test('migration 0042 : idempotente dans le texte, tables fermées à l’API publique', () => {
  const sql = fs.readFileSync(FILE, 'utf8').replace(/--[^\n]*/g, '');
  assert.equal((sql.match(/create (table|index|unique index)(?! if not exists)/g) ?? []).length, 0);
  assert.equal((sql.match(/add column(?! if not exists)/g) ?? []).length, 0);
  for (const table of TABLES) assert.match(sql, new RegExp(`public\\.${table} enable row level security`));
});

test('sur le schéma réel (toutes les migrations)', { skip }, async (t) => {
  const db = await openFullDb(fs);
  const text = (documentId, courseId, path = 'p') =>
    db.query('insert into public.app_pdf_texts (document_id, course_id, source_path) values ($1, $2, $3) returning id', [documentId, courseId, path]);
  await addCatalogPdf(db, 'pdf_1', 'https://x/a.pdf');

  await t.test('jouée deux fois sans erreur ; RLS active, aucune politique', async () => {
    await db.exec(fs.readFileSync(FILE, 'utf8'));
    const { rows } = await db.query(
      `select c.relname, c.relrowsecurity, (select count(*) from pg_policies p where p.tablename = c.relname) as policies
         from pg_class c where c.relname = any($1::text[]) and c.relkind = 'r'`,
      [TABLES],
    );
    assert.equal(rows.length, 4);
    assert.ok(rows.every((row) => row.relrowsecurity && Number(row.policies) === 0));
    await db.query('grant select on public.app_pdf_text_pages, public.app_courses to anon');
    await addCourse(db, B, 'rls');
    await db.exec('set role anon');
    assert.equal((await db.query('select * from public.app_courses')).rows.length, 0, 'clé publique : rien de lisible');
    await db.exec('reset role');
  });

  await t.test('un texte : le catalogue ou Mes cours, jamais les deux, un seul par PDF', async () => {
    const course = await addCourse(db, A, 'one');
    await assert.rejects(text('pdf_1', course), /one_owner/);
    await assert.rejects(text(null, null), /one_owner/);
    await text('pdf_1', null);
    await assert.rejects(text('pdf_1', null), /document_uidx/);
    await text(null, course);
    await assert.rejects(text(null, course), /course_uidx/);
    await assert.rejects(addCourse(db, A, 'one'), /sha_uidx/, 'même fichier, même étudiant');
    await addCourse(db, B, 'one');
  });

  await t.test('source d’un document : nouvelles origines, jamais deux fois', async () => {
    const doc = (await db.query(`insert into public.app_documents (user_id, title) values ($1, 'R') returning id`, [A])).rows[0].id;
    const add = (origin, catalogue, course) => db.query(
      `insert into public.app_document_files (document_id, user_id, kind, origin, catalogue_id, course_id) values ($1, $2, 'source', $3, $4, $5)`,
      [doc, A, origin, catalogue, course],
    );
    const course = await addCourse(db, A, 'src');
    await add('upload', null, null);
    await add('upload', null, null);
    await add('catalogue', 'pdf_1', null);
    await add('course', null, course);
    await assert.rejects(add('catalogue', 'pdf_1', null), /catalogue_uidx/);
    await assert.rejects(add('course', null, course), /course_uidx/);
    await assert.rejects(add('ailleurs', null, null), /origin_check/);
  });

  await t.test('compte supprimé → cours, textes, pages et résumés aussi ; le catalogue reste', async () => {
    const { rows } = await db.query('select id from public.app_pdf_texts');
    for (const { id } of rows) {
      await db.query(`insert into public.app_pdf_text_pages (text_id, page, content) values ($1, 1, 'Les intégrales généralisées')`, [id]);
      await db.query(`insert into public.app_pdf_study (text_id, kind, content) values ($1, 'summary', '{}')`, [id]);
    }
    const found = await db.query(`select page from public.app_pdf_text_pages where tsv @@ to_tsquery('french', 'integrale')`);
    assert.equal(found.rows.length, 2, 'recherche en français : sans accent, le singulier trouve le pluriel');
    await db.query('delete from public.app_users where id = $1', [A]);
    assert.equal((await db.query('select 1 from public.app_courses where user_id = $1', [A])).rows.length, 0);
    assert.deepEqual([await count(db, 'app_pdf_texts'), await count(db, 'app_pdf_text_pages'), await count(db, 'app_pdf_study')], [1, 1, 1]);
    assert.equal(await count(db, 'app_courses'), 2, 'les cours de l’autre compte restent');
  });
});
