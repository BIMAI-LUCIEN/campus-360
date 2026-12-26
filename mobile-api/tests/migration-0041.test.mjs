import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';
import { D, openDb, S, skip, U } from './helpers/pglite.mjs';

const { keepVersionOn, listVersionsOn, MAX_SECTION_VERSIONS } = await loadTs('lib/section-versions-core.ts');

test('migration 0041 : idempotente dans le texte, table fermée à l’API publique', () => {
  const sql = fs.readFileSync('sql/0041_document_writing_safety.sql', 'utf8').replace(/--[^\n]*/g, '');
  assert.equal((sql.match(/create (table|index|unique index)(?! if not exists)/g) ?? []).length, 0);
  assert.equal((sql.match(/add column(?! if not exists)/g) ?? []).length, 0);
  assert.match(sql, /app_document_section_versions enable row level security/);
});

test('jouée deux fois ; versions supprimées avec la section ; clé d’origine unique', { skip }, async () => {
  const db = await openDb(fs);
  await db.query('insert into app_document_section_versions (section_id, content_html, reason) values ($1, $2, $3)', [S(1), '<p>a</p>', 'restore']);
  await db.query('delete from app_document_sections');
  assert.equal((await db.query('select * from app_document_section_versions')).rows.length, 0);
  const add = (id) => db.query(`insert into app_documents (id, user_id, origin_key) values ($1, $2, 'REPORT-1')
    on conflict (user_id, origin_key) where origin_key is not null do nothing returning id`, [id, U]);
  assert.equal((await add(S(8))).rows.length, 1);
  assert.equal((await add(S(9))).rows.length, 0, 'même plan rejoué : pas de second document');
});

test('onze remplacements gardent dix versions, la restauration est identique', { skip }, async () => {
  const db = await openDb(fs);
  const replace = async (html, reason = 'ai_replace') => {
    await keepVersionOn(db, { documentId: D, sectionId: S(1), nextHtml: html, reason });
    await db.query('update app_document_sections set content_html = $2 where id = $1', [S(1), html]);
  };
  await replace('<p>v0</p>');
  assert.equal((await listVersionsOn(db, D, S(1))).length, 0, 'une section vide n’a rien à garder');
  for (let i = 1; i <= 11; i += 1) await replace(`<p>v${i} « été » & co</p>`);
  const versions = await listVersionsOn(db, D, S(1));
  assert.equal(versions.length, MAX_SECTION_VERSIONS);
  assert.equal(versions[0].content_html, '<p>v10 « été » & co</p>');
  assert.equal(versions.at(-1).content_html, '<p>v1 « été » & co</p>');
  await replace(versions[0].content_html, 'restore');
  await replace(versions[0].content_html, 'restore');
  assert.equal((await listVersionsOn(db, D, S(1)))[0].content_html, '<p>v11 « été » & co</p>', 'le texte remplacé est gardé, une fois');
  assert.deepEqual(await listVersionsOn(db, S(7), S(1)), [], 'section d’un autre document');
});
