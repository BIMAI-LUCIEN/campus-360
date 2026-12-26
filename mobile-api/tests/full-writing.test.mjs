import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';
import { D, openDb, S, skip } from './helpers/pglite.mjs';

const w = await loadTs('lib/full-writing.ts');
const route = fs.readFileSync('app/api/mobile/documents/generate-full/route.ts', 'utf8');
const list = (...titles) => titles.map((title, i) => ({ id: S(i + 1), title, content_html: '' }));
const job = (extra = {}) => ({ id: 'j1', state: 'running', scope: 'first_part', planned: list('A', 'B', 'C').map(({ id, title }) => ({ id, title })), done: [], failed: [], beat: new Date().toISOString(), ...extra });

test('ordre : le corps, puis Résumé et Abstract ; jamais la garde ni les tables à l’IA', () => {
  const { body, summaries } = w.writingOrder(list('Page de garde', 'Sommaire', 'Résumé', 'Abstract', 'Introduction', 'Chapitre 1', 'Table des matières'));
  assert.deepEqual(body.map((s) => s.title), ['Introduction', 'Chapitre 1']);
  assert.deepEqual(summaries.map((s) => s.title), ['Résumé', 'Abstract']);
  assert.match(w.summaryRules('Abstract'), /in English/);
  assert.match(w.summaryRules('Résumé'), /Mots-clés/);
  assert.equal(w.summaryRules('Introduction'), '');
  assert.equal(w.isSummary('Résumés des entretiens'), false);
});

test('un échec sur huit : sept enregistrées, la huitième due ; le résumé lit la fin', async () => {
  const sections = list('A', 'B', 'Résumé', 'C', 'D', 'E', 'F', 'G');
  const saved = [];
  const seen = [];
  const run = await w.writeSections({
    sections, concurrency: 3,
    write: async (s) => { if (s.title === 'C') throw new Error('panne'); if (s.title === 'Résumé') seen.push(saved.length); return `<p>${s.title}</p>`; },
    save: async (s) => { saved.push(s.title); },
    onProgress: () => {},
  });
  assert.equal(saved.length, 7);
  assert.deepEqual(run.failed, [sections[3].id]);
  assert.deepEqual(seen, [6], 'le résumé s’écrit après les autres');
  assert.deepEqual(w.owedSections(job({ state: 'partial', failed: run.failed })), run.failed);
});

test('ce qui est dû : échecs, travail abandonné ; rien après un remboursement', () => {
  const old = new Date(Date.now() - w.STALE_AFTER_MS - 1000).toISOString();
  assert.deepEqual(w.owedSections(job({ done: [S(1)] })), [], 'en cours');
  assert.deepEqual(w.owedSections(job({ done: [S(1)], beat: old })), [S(2), S(3)]);
  assert.equal(w.jobView(job({ beat: old })).state, 'interrupted');
  assert.deepEqual(w.owedSections(job({ state: 'failed', failed: [S(1)] })), []);
  assert.equal('messages' in w.jobView(job({ messages: [{ role: 'user', content: 'x' }] })), false);
});

test('deux demandes en même temps : une seule rédaction ; une abandonnée se reprend', { skip }, async () => {
  const db = await openDb(fs, 3);
  assert.deepEqual(await Promise.all([w.startJobOn(db, D, job()), w.startJobOn(db, D, job({ id: 'j2' }))]), [true, false]);
  await w.saveJobOn(db, D, 'j2', job({ id: 'j2', state: 'done' }));
  assert.equal((await db.query('select writing_job from app_documents')).rows[0].writing_job.id, 'j1', 'un autre travail n’écrase rien');
  await w.saveJobOn(db, D, 'j1', job({ beat: new Date(Date.now() - w.STALE_AFTER_MS - 1000).toISOString() }));
  assert.equal(await w.startJobOn(db, D, job({ id: 'j3' })), true);
  await w.saveJobOn(db, D, 'j3', null);
  assert.equal((await db.query('select writing_job from app_documents')).rows[0].writing_job, null);
});

test('le texte tapé pendant la rédaction reste', { skip }, async () => {
  const db = await openDb(fs, 2);
  await db.query('update app_document_sections set content_html = $2 where id = $1', [S(1), '<p>À moi</p>']);
  assert.equal(await w.saveIfEmptyOn(db, D, S(1), '<p>IA</p>'), false);
  assert.equal(await w.saveIfEmptyOn(db, D, S(2), '<p>IA</p>'), true);
  const rows = (await db.query('select content_html from app_document_sections order by id')).rows.map((r) => r.content_html);
  assert.deepEqual(rows, ['<p>À moi</p>', '<p>IA</p>']);
});

test('la page de garde remplie par l’étudiant gagne sur l’IA', () => {
  assert.deepEqual(w.mergeCover({ company: 'Port', school: ' ', nationalHeader: false }, { company: 'PAD', school: 'IUT', title: 'T' }), { company: 'Port', school: 'IUT', title: 'T', nationalHeader: false });
});

test('la route : place prise avant de payer, remboursement seulement si rien n’est écrit', () => {
  assert.ok(route.indexOf('startJobOn(databasePool') < route.indexOf('await payForWriting('));
  assert.match(route, /aiWritten\.size === 0 \|\| !paidInCoins\)\) throw outcome\.error/);
  assert.match(route, /studentVoiceRules\(voiceFor\(documentType\)\)/);
});
