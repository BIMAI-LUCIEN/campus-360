import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { A, openFullDb, skip } from './helpers/pglite.mjs';

const FILE = 'sql/0043_guided_writing.sql';

test('migration 0043 : idempotente dans le texte, table fermée à l’API publique', () => {
  const sql = fs.readFileSync(FILE, 'utf8').replace(/--[^\n]*/g, '');
  assert.equal((sql.match(/create (table|index|unique index)(?! if not exists)/g) ?? []).length, 0);
  assert.equal((sql.match(/add column(?! if not exists)/g) ?? []).length, 0);
  assert.equal((sql.match(/add constraint/g) ?? []).length, (sql.match(/drop constraint if exists/g) ?? []).length);
  assert.match(sql, /app_document_references enable row level security/);
});

test('sur le schéma réel (toutes les migrations)', { skip }, async (t) => {
  const db = await openFullDb(fs);
  const add = async (values = {}) => {
    const row = { user_id: A, title: 'Rapport', template_type: 'stage', ...values };
    const keys = Object.keys(row);
    return (await db.query(
      `insert into public.app_documents (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning *`,
      Object.values(row),
    )).rows[0];
  };

  await t.test('un document existant ne change pas, même migration jouée deux fois', async () => {
    const before = await add({ field: 'btp' });
    await db.query(`insert into public.app_document_sections (document_id, title, content_html, sort_order) values ($1, 'Chapitre 1', '<p>Texte</p>', 0)`, [before.id]);
    const sections = (await db.query('select * from public.app_document_sections where document_id = $1', [before.id])).rows;
    await db.exec(fs.readFileSync(FILE, 'utf8'));
    await db.exec(fs.readFileSync(FILE, 'utf8'));
    assert.deepEqual((await db.query('select * from public.app_documents where id = $1', [before.id])).rows[0], before);
    assert.deepEqual((await db.query('select * from public.app_document_sections where document_id = $1', [before.id])).rows, sections);
    for (const key of ['target_pages', 'custom_field', 'citation_style', 'writing_plan', 'plan_validated_at']) assert.equal(before[key], null, key);
    assert.equal(sections[0].subparts, null);
  });

  await t.test('filières nouvelles et « autre » acceptées, valeurs inconnues refusées', async () => {
    for (const field of ['sante', 'agronomie', 'education', 'genie_electrique']) await add({ field });
    assert.equal((await add({ field: 'autre', custom_field: 'Théologie' })).custom_field, 'Théologie');
    await assert.rejects(add({ field: 'cuisine' }), /field_check/);
    await assert.rejects(add({ citation_style: 'mla' }), /citation_style_check/);
    await assert.rejects(add({ target_pages: 0 }), /target_pages_check/);
  });

  await t.test('références : un DOI une fois, source retirée → référence gardée, document supprimé → tout part', async () => {
    const doc = (await add()).id;
    const file = (await db.query(
      `insert into public.app_document_files (document_id, user_id, kind, origin) values ($1, $2, 'source', 'upload') returning id`, [doc, A],
    )).rows[0].id;
    const ref = (doi, fileId = null, origin = 'crossref') =>
      db.query('insert into public.app_document_references (document_id, file_id, origin, title, doi) values ($1, $2, $3, $4, $5) returning id', [doc, fileId, origin, 'Titre', doi]);
    await ref('10.1000/ABC');
    await assert.rejects(ref('10.1000/abc'), /doi_uidx/);
    await ref(null);
    await ref(null);
    const read = (await ref(null, file, 'source')).rows[0].id;
    await assert.rejects(ref(null, file, 'source'), /file_uidx/);
    await assert.rejects(ref(null, null, 'ia'), /origin_check/);
    await db.query('delete from public.app_document_files where id = $1', [file]);
    assert.equal((await db.query('select file_id from public.app_document_references where id = $1', [read])).rows[0].file_id, null);
    await db.query('delete from public.app_documents where id = $1', [doc]);
    assert.equal((await db.query('select 1 from public.app_document_references')).rows.length, 0);
  });

  await t.test('clé publique : rien de lisible', async () => {
    const doc = (await add()).id;
    await db.query(`insert into public.app_document_references (document_id, origin, title) values ($1, 'manual', 'T')`, [doc]);
    await db.query('grant select on public.app_document_references to anon');
    await db.exec('set role anon');
    assert.equal((await db.query('select * from public.app_document_references')).rows.length, 0);
    await db.exec('reset role');
  });
});
