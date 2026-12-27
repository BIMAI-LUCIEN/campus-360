import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';
import { A, B, openFullDb, skip } from './helpers/pglite.mjs';

const CORE = [
  'lib/bonus-core.ts', 'lib/document-unlock-core.ts', 'lib/document-outlines.ts', 'lib/document-style.ts', 'lib/document-cover.ts',
  'lib/document-render.ts', 'lib/writing-rules.ts', 'lib/interview.ts', 'lib/writing-length.ts', 'lib/document-plan.ts',
];
const m = await loadTsWithPackages('lib/material-check.ts', CORE);
const db = await loadTsWithPackages('lib/document-plan-db.ts', [...CORE, 'lib/full-writing.ts', 'lib/material-check.ts', 'lib/mobile-error.ts']);

const sub = (id, title, pages = 2) => ({ id, title, pages });
const chapter = (id, title, subparts, extra = {}) => ({ id, sectionId: id, title, kind: 'chapter', locked: false, written: false, pages: 0, subparts, ...extra });
const PARTS = [
  { id: 'i', sectionId: 'i', title: 'Introduction', kind: 'introduction', locked: true, written: false, pages: 2, subparts: [] },
  chapter('c1', 'Entreprise', [sub('a', 'Historique de Sotracom'), sub('b', 'Organisation du chantier')]),
  chapter('c2', 'Travaux', [sub('c', 'Contrôle du ferraillage', 4), sub('d', 'Difficultés rencontrées')]),
  chapter('c3', 'Déjà écrit', [sub('e', 'Bilan')], { written: true }),
];
const talk = (...said) => said.map((content) => ({ role: 'user', content }));
const context = (messages, field = 'btp') => ({ kind: 'stage', field, messages });
const asked = (parts) => parts.flatMap((p) => p.subparts).filter((s) => s.questions).map((s) => s.id);

test('discussion pauvre : des questions sur les bonnes parties, 3 au plus', () => {
  const raw = JSON.stringify({ parts: [
    { ref: '2.1', questions: ['Combien de poteaux as-tu contrôlés ?', 'Combien de poteaux as-tu contrôlés ?', 'Avec quel appareil ?', 'Qui validait tes relevés ?', 'Une question de trop ?'] },
    { ref: '3.1', questions: ['Sur un chapitre déjà écrit ?'] },
    { ref: '9.9', questions: ['Sur une partie qui n’existe pas ?'] },
    { ref: '1.1', questions: ['', null] },
  ] });
  const parts = m.withQuestions(PARTS, m.parseMaterial(`Voici\n${raw}`), context([]));
  assert.deepEqual(asked(parts), ['c']);
  const poor = parts[2].subparts[0];
  assert.deepEqual(poor.questions.map((q) => q.id), ['q1', 'q2', 'q3']);
  assert.equal(new Set(poor.questions.map((q) => q.question)).size, 3);
  assert.equal(m.waitingCount(parts), 1);
  assert.deepEqual(asked(m.withQuestions(PARTS, m.parseMaterial('{"parts":[]}'), context([]))), [], 'rien ne manque');
  assert.match(m.materialMessages({ parts: PARTS, kind: 'stage', fieldLabel: 'BTP', messages: talk('42 poteaux') })[1].content, /2\.1 Travaux \/ Contrôle du ferraillage \(4 p\.\)[\s\S]*42 poteaux/);
});

test('sans l’IA : la règle simple prend les questions de l’entretien', () => {
  assert.equal(m.parseMaterial('désolé'), null);
  assert.equal(m.parseMaterial('{"rien":1}'), null);
  const rich = talk(
    'Pour le contrôle du ferraillage, chaque matin je relevais les poteaux du niveau 2 avec un pachomètre, je notais l’enrobage de chaque barre dans un tableau, puis je comparais les 42 mesures au plan de béton armé avec le chef de chantier avant le coulage du béton prévu le jeudi suivant',
  );
  const parts = m.withQuestions(PARTS, null, context(rich));
  assert.deepEqual(asked(parts), ['a', 'b', 'd']);
  for (const s of parts.flatMap((p) => p.subparts)) if (s.questions) assert.ok(s.questions.length >= 1 && s.questions.length <= 3 && s.questions.every((q) => q.question.length > 10));
  const many = [chapter('x', 'Travaux', Array.from({ length: 10 }, (_, i) => sub(`s${i}`, `Ouvrage ${i}`)))];
  assert.equal(m.waitingCount(m.withQuestions(many, null, context([]))), m.MAX_POOR_PARTS);
  const health = m.withQuestions([chapter('x', 'Cas clinique', [sub('s', 'Observations du patient')])], m.parseMaterial('{"parts":[{"ref":"1.1","questions":["Quels signes as-tu observés ?"]}]}'), context([], 'sante'));
  assert.match(health[0].subparts[0].questions[0].hint, /reconnaître un patient/);
});

test('répondre, réduire, continuer : plus de question, et aucun débit', { skip }, async () => {
  const pg = await openFullDb(fs);
  const run = async (work) => { await pg.query('begin'); try { const r = await work(pg); await pg.query('commit'); return r; } catch (e) { await pg.query('rollback'); throw e; } };
  const id = (await pg.query(`insert into public.app_documents (user_id, title, template_type, field, target_pages) values ($1, 'R', 'stage', 'btp', 20) returning id`, [A])).rows[0].id;
  for (const [i, t] of ['Page de garde', 'Introduction', 'Chapitre 1 : X', 'Conclusion', 'Bibliographie'].entries()) await pg.query('insert into public.app_document_sections (document_id, title, sort_order) values ($1, $2, $3)', [id, t, i]);
  await assert.rejects(db.checkMaterial(run, id, A, [], async () => null), (e) => e.status === 409);
  const proposal = JSON.stringify({ chapters: [{ title: 'Entreprise', subparts: ['Historique', 'Activités'] }, { title: 'Travaux', subparts: ['Ferraillage', 'Coffrage'] }] });
  await db.proposePlan(run, id, A, { messages: talk('Stage de BTP') }, async () => proposal);
  let calls = 0;
  const judge = async () => { calls += 1; return JSON.stringify({ parts: ['1.1', '2.1', '2.2'].map((ref) => ({ ref, questions: ['Que peux-tu en dire ?', 'Quels chiffres as-tu ?'] })) }); };
  let doc = await db.checkMaterial(run, id, A, [], judge);
  assert.equal(db.planView(doc).plan.waiting, 3);
  const [one, two, three] = doc.plan.parts.flatMap((p) => p.subparts).filter((s) => s.questions);

  await db.answerMaterial(run, id, A, { subpartId: one.id, answers: { q1: ' Créée en 1999 ', autre: 'ignoré' } });
  const before = db.planView(doc).plan.pages;
  doc = await db.answerMaterial(run, id, A, { subpartId: two.id, pages: 1, accepted: true });
  assert.equal(db.planView(doc).plan.pages, before - (two.pages - 1));
  doc = await db.answerMaterial(run, id, A, { subpartId: three.id, accepted: true });
  assert.equal(db.planView(doc).plan.waiting, 0);

  // Closed and opened again: the answers are there, and nothing is asked twice.
  doc = await db.checkMaterial(run, id, A, [], judge);
  assert.equal(calls, 1);
  const saved = doc.plan.parts.flatMap((p) => p.subparts).find((s) => s.id === one.id);
  assert.deepEqual(saved.answers, { q1: 'Créée en 1999' });
  // A new source: looked at again, without touching what is settled.
  doc = await db.checkMaterial(run, id, A, ['fichier'], judge);
  assert.equal(calls, 2);
  assert.equal(db.planView(doc).plan.waiting, 0);
  // The answers follow the plan through its validation.
  doc = await db.validatePlan(run, id, A);
  assert.deepEqual(doc.plan.parts.flatMap((p) => p.subparts).find((s) => s.id === one.id).answers, { q1: 'Créée en 1999' });

  await assert.rejects(db.answerMaterial(run, id, B, { subpartId: one.id, accepted: true }), (e) => e.status === 404);
  await assert.rejects(db.checkMaterial(run, id, B, [], async () => assert.fail('pas d’IA')), (e) => e.status === 404);
  await assert.rejects(db.answerMaterial(run, id, A, { subpartId: 'inconnu' }), (e) => e.status === 404);
  assert.equal((await pg.query('select count(*)::int as n from public.app_wallet_transactions')).rows[0].n, 0);
});
