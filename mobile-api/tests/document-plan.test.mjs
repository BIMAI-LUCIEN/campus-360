import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';
import { A, B, openFullDb, skip } from './helpers/pglite.mjs';

const CORE = [
  'lib/bonus-core.ts', 'lib/document-unlock-core.ts', 'lib/document-outlines.ts', 'lib/document-style.ts', 'lib/document-cover.ts',
  'lib/document-render.ts', 'lib/writing-rules.ts', 'lib/interview.ts', 'lib/writing-length.ts',
];
const p = await loadTsWithPackages('lib/document-plan.ts', CORE);
const db = await loadTsWithPackages('lib/document-plan-db.ts', [...CORE, 'lib/document-plan.ts', 'lib/full-writing.ts', 'lib/material-check.ts', 'lib/mobile-error.ts']);
const { firstPartOf } = await loadTsWithPackages('lib/document-unlock-core.ts', ['lib/bonus-core.ts']);
const { outlineFor } = await loadTsWithPackages('lib/document-outlines.ts');

const sectionsOf = (titles) => titles.map((title, i) => ({ id: `s${i}`, title, content_html: '' }));
const context = (extra = {}) => ({ kind: 'stage', field: 'btp', totalPages: 30, fromTemplate: false, sections: sectionsOf(outlineFor('stage', 'btp')), ...extra });
const PROPOSED = {
  chapters: [
    { title: 'Chapitre 1 : SOTRACOM et son service travaux', subparts: [{ title: '1.1 Histoire de l’entreprise', pages: 3 }, { title: 'Organisation du chantier', pages: 4 }] },
    { title: 'Suivi du ferraillage à Bonabéri', subparts: [{ title: 'Relevés quotidiens', pages: 5 }, { title: 'Contrôle des enrobages', pages: 5 }, 'Relevés quotidiens'] },
    { title: 'Bilan du stage', subparts: [{ title: 'Acquis', pages: 4 }, { title: 'Difficultés', pages: 4 }] },
  ],
};
const chapters = (parts) => parts.filter((x) => x.kind === 'chapter');
const pages = (parts) => parts.reduce((a, x) => a + x.pages, 0);

test('proposition : numéros et doublons retirés, total juste, parties obligatoires là', () => {
  const proposal = p.parseProposal(`Voici : ${JSON.stringify(PROPOSED)}`);
  const { source, parts } = p.buildPlan(context(), proposal);
  assert.equal(source, 'ai');
  assert.deepEqual(chapters(parts).map((c) => c.title), ['SOTRACOM et son service travaux', 'Suivi du ferraillage à Bonabéri', 'Bilan du stage']);
  assert.deepEqual(chapters(parts)[0].subparts.map((s) => s.title), ['Histoire de l’entreprise', 'Organisation du chantier']);
  assert.equal(chapters(parts)[1].subparts.length, 2);
  assert.equal(pages(parts), 30);
  for (const c of chapters(parts)) assert.equal(c.subparts.reduce((a, s) => a + s.pages, 0), c.pages);
  for (const kind of ['introduction', 'conclusion']) assert.equal(parts.filter((x) => x.kind === kind).length, 1);
  assert.ok(parts.some((x) => x.kind === 'back' && /bibliograph|référence/i.test(x.title)));
  assert.equal(parts[0].title, 'Page de garde');
  for (const x of parts) assert.equal(x.locked, x.kind !== 'chapter');
});

test('réponse inutilisable de l’IA : pas de plan inventé, celui de la filière', () => {
  for (const raw of [null, '', 'Je ne sais pas', '{"chapters":[', '{"chapters":[]}', '{"chapters":[{"title":"Un seul","subparts":["a"]}]}', '{"chapters":"oui"}']) {
    assert.equal(p.parseProposal(raw), null, String(raw));
  }
  for (const kind of ['stage', 'memoire']) {
    for (const field of ['informatique', 'gestion', 'marketing', 'btp', 'droit', 'sante', 'agronomie', 'education', 'genie_electrique', 'autre']) {
      const total = kind === 'stage' ? 30 : 60;
      const { source, parts } = p.buildPlan(context({ kind, field, totalPages: total, sections: sectionsOf(outlineFor(kind, field)) }), null);
      assert.equal(source, 'field');
      assert.equal(pages(parts), total, `${kind}/${field}`);
      assert.ok(chapters(parts).every((c) => c.subparts.length >= 2 && c.sectionId), `${kind}/${field}`);
    }
  }
});

test('longueurs limites : jamais plus de 20 pages par chapitre, jamais un chapitre vide', () => {
  const proposal = p.parseProposal(JSON.stringify(PROPOSED));
  for (const total of [10, 11, 25, 50]) {
    const { parts } = p.buildPlan(context({ totalPages: total }), proposal);
    assert.equal(pages(parts), total);
    assert.ok(chapters(parts).every((c) => c.pages >= 1 && c.pages <= 20 && c.subparts.length > 0));
  }
  const two = p.parseProposal(JSON.stringify({ chapters: PROPOSED.chapters.slice(0, 2) }));
  const { parts } = p.buildPlan(context({ kind: 'memoire', totalPages: 100 }), two);
  assert.ok(chapters(parts).every((c) => c.pages <= 20), 'deux chapitres ne portent pas 100 pages');
});

test('modèle d’école : ses chapitres restent, l’IA n’ajoute que les sous-parties', () => {
  const sections = sectionsOf(['Page de garde', 'Introduction', 'Chapitre 1 : Cadre du stage', 'Chapitre 2 : Travaux réalisés', 'Conclusion', 'Bibliographie']);
  const { parts } = p.buildPlan(context({ sections, fromTemplate: true }), p.parseProposal(JSON.stringify({ chapters: [
    { title: 'Cadre du stage', subparts: ['Entreprise', 'Service'] }, { title: 'Travaux réalisés', subparts: ['Terrassement', 'Coffrage'] }, { title: 'Chapitre en trop', subparts: ['x', 'y'] },
  ] })));
  assert.deepEqual(chapters(parts).map((c) => [c.title, c.locked, c.subparts.length]), [['Cadre du stage', true, 2], ['Travaux réalisés', true, 2]]);
});

test('partie obligatoire retirée : remise à sa place et signalée', () => {
  const { parts } = p.buildPlan(context(), null);
  const sent = parts.filter((x) => x.kind !== 'introduction' && !/bibliograph/i.test(x.title));
  const edit = p.editPlan(parts, sent);
  assert.equal(edit.restored.length, 2);
  assert.ok(edit.restored.some((t) => /introduction/i.test(t)) && edit.restored.some((t) => /bibliograph/i.test(t)));
  assert.deepEqual(edit.parts.map((x) => x.title), parts.map((x) => x.title));
  // Renaming one does nothing either.
  const renamed = p.editPlan(parts, parts.map((x) => (x.kind === 'conclusion' ? { ...x, title: 'Fin' } : x)));
  assert.deepEqual(renamed.parts.map((x) => x.title), parts.map((x) => x.title));
});

test('corrections : renommer, déplacer, ajouter ; deux titres identiques n’en font qu’un', () => {
  const { parts } = p.buildPlan(context(), p.parseProposal(JSON.stringify(PROPOSED)));
  const [one, two, three] = chapters(parts);
  const around = (list) => [...parts.filter((x) => ['front', 'introduction'].includes(x.kind)), ...list, ...parts.filter((x) => ['conclusion', 'back'].includes(x.kind))];
  const edit = p.editPlan(parts, around([
    { ...two, title: 'Chapitre 9 : Ferraillage <b>réel</b>' }, one,
    { id: 'nouveau', title: 'Sécurité du chantier', subparts: [{ title: 'EPI', pages: 1.3 }, { title: 'epi', pages: 2 }], locked: true, sectionId: 'vol' },
    { id: 'double', title: 'SOTRACOM et son service travaux', subparts: [] },
  ]));
  assert.deepEqual(chapters(edit.parts).map((c) => c.title), ['Ferraillage réel', one.title, 'Sécurité du chantier']);
  assert.deepEqual(edit.merged, ['epi', one.title]);
  const added = chapters(edit.parts)[2];
  assert.deepEqual([added.locked, added.sectionId, added.pages, added.subparts[0].pages], [false, null, 1.5, 1.5]);
  assert.ok(!edit.parts.some((x) => x.id === three.id), 'un chapitre libre se retire');
  assert.match(p.planError('stage', edit.parts.filter((x) => x.kind !== 'chapter')), /chapitre/);
  assert.match(p.planError('stage', [{ ...one, pages: 21 }]), /20 pages/);
});

// ── On the real schema ──────────────────────────────────────────────────────

const transactionOf = (pg) => async (work) => {
  await pg.query('begin');
  try {
    const result = await work(pg);
    await pg.query('commit');
    return result;
  } catch (error) {
    await pg.query('rollback');
    throw error;
  }
};
const newDocument = async (pg, extra = {}) => {
  const { rows } = await pg.query(
    `insert into public.app_documents (user_id, title, template_type, field, target_pages, writing_job) values ($1, 'Rapport', 'stage', $2, $3, $4::jsonb) returning id`,
    [A, extra.field ?? 'btp', extra.pages ?? 30, extra.job ? JSON.stringify(extra.job) : null],
  );
  for (const [i, title] of outlineFor('stage', extra.field ?? 'btp').entries()) {
    await pg.query('insert into public.app_document_sections (document_id, title, sort_order, is_system) values ($1, $2, $3, $4)', [rows[0].id, title, i, i === 0 || title === 'Sommaire']);
  }
  return rows[0].id;
};
const sectionsIn = async (pg, id) => (await pg.query('select * from public.app_document_sections where document_id = $1 order by sort_order', [id])).rows;
const answers = async () => JSON.stringify(PROPOSED);
const wallet = async (pg) => (await pg.query('select count(*)::int as n from public.app_wallet_transactions')).rows[0].n;

test('proposer puis valider : le plan devient les sections, sans rien débiter', { skip }, async () => {
  const pg = await openFullDb(fs);
  const run = transactionOf(pg);
  const id = await newDocument(pg);
  const before = await sectionsIn(pg, id);
  let asked = '';
  const { doc, fallback } = await db.proposePlan(run, id, A, { messages: [{ role: 'user', content: 'J’ai suivi le ferraillage à Bonabéri' }] }, async (messages) => { asked = messages.map((m) => m.content).join('\n'); return answers(); });
  assert.equal(fallback, false);
  assert.match(asked, /ferraillage à Bonabéri/);
  assert.match(asked, /30 pages/);
  assert.equal(doc.plan.draft, true);
  assert.deepEqual((await sectionsIn(pg, id)).map((s) => s.id), before.map((s) => s.id), 'rien ne bouge avant la validation');
  assert.equal('messages' in db.planView(doc).plan, false, 'la discussion ne repart pas vers l’app');

  const validated = await db.validatePlan(run, id, A);
  const sections = await sectionsIn(pg, id);
  assert.deepEqual(sections.filter((s) => /^Chapitre/.test(s.title)).map((s) => s.title), [
    'Chapitre 1 : SOTRACOM et son service travaux', 'Chapitre 2 : Suivi du ferraillage à Bonabéri', 'Chapitre 3 : Bilan du stage',
  ]);
  assert.equal(sections[0].title, 'Page de garde');
  assert.ok(sections.every((s) => !s.later_part), 'rien d’écrit : l’ordre est libre');
  assert.equal(sections.find((s) => /^Chapitre 2/.test(s.title)).subparts.length, 2);
  assert.ok(validated.validatedAt && validated.plan.draft === false);
  assert.equal(await wallet(pg), 0);
  // Opened again: the same plan, tied to the sections.
  const again = await db.loadPlanOn(pg, id, A);
  assert.deepEqual(again.plan.parts.map((x) => x.sectionId), sections.map((s) => s.id));
});

test('revalider avec un chapitre écrit : texte intact, et rien de gratuit en plus', { skip }, async () => {
  const pg = await openFullDb(fs);
  const run = transactionOf(pg);
  const id = await newDocument(pg);
  await db.proposePlan(run, id, A, {}, answers);
  await db.validatePlan(run, id, A);
  const text = '<p>J’ai relevé 42 poteaux.</p>';
  const second = (await sectionsIn(pg, id)).find((s) => /^Chapitre 2/.test(s.title));
  await pg.query('update public.app_document_sections set content_html = $2 where id = $1', [second.id, text]);

  // Another order, other pages: allowed, the text follows.
  const plan = (await db.loadPlanOn(pg, id, A)).plan;
  const [one, two, three] = chapters(plan.parts);
  const front = plan.parts.filter((x) => ['front', 'introduction'].includes(x.kind));
  const back = plan.parts.filter((x) => ['conclusion', 'back'].includes(x.kind));
  await db.savePlanEdit(run, id, A, [...front, two, one, three, ...back]);
  await db.validatePlan(run, id, A);
  let sections = await sectionsIn(pg, id);
  const moved = sections.find((s) => s.id === second.id);
  assert.equal(moved.title, 'Chapitre 1 : Suivi du ferraillage à Bonabéri');
  assert.equal(moved.content_html, text);
  assert.equal(moved.later_part, true, 'un chapitre de la partie payante le reste');
  assert.ok(!firstPartOf(sections).some((s) => s.id === second.id));

  // Renamed or removed: refused first, then the student decides.
  await db.savePlanEdit(run, id, A, [...front, { ...two, title: 'Autre nom' }, one, three, ...back]);
  await assert.rejects(db.validatePlan(run, id, A), (e) => e.changes?.[0]?.change === 'renamed' && e.changes[0].to === 'Autre nom');
  await db.savePlanEdit(run, id, A, [...front, one, three, ...back]);
  await assert.rejects(db.validatePlan(run, id, A), (e) => e.changes?.[0]?.change === 'removed');
  assert.equal((await sectionsIn(pg, id)).find((s) => s.id === second.id).content_html, text, 'un refus ne change rien');
  await db.validatePlan(run, id, A, { keep: true });
  sections = await sectionsIn(pg, id);
  assert.equal(sections.find((s) => s.id === second.id).content_html, text, '« Garder mon texte »');

  // A chapter added once the writing started is not a new free first part.
  const now = (await db.loadPlanOn(pg, id, A)).plan;
  await db.savePlanEdit(run, id, A, [...now.parts.filter((x) => ['front', 'introduction'].includes(x.kind)), { id: 'n', title: 'Tout nouveau', subparts: [{ title: 'Un', pages: 3 }] }, ...now.parts.filter((x) => !['front', 'introduction'].includes(x.kind))]);
  await db.validatePlan(run, id, A);
  assert.ok(!firstPartOf(await sectionsIn(pg, id)).some((s) => /Tout nouveau/.test(s.title)));
  assert.equal(await wallet(pg), 0);
});

test('IA muette ou en erreur : plan de la filière, annoncé comme tel ; nouvelle proposition sans perdre un texte', { skip }, async () => {
  const pg = await openFullDb(fs);
  const run = transactionOf(pg);
  const id = await newDocument(pg);
  for (const ask of [async () => null, async () => { throw new Error('panne'); }, async () => 'désolé']) {
    const { doc, fallback } = await db.proposePlan(run, id, A, {}, ask);
    assert.equal(fallback, true);
    assert.equal(doc.plan.source, 'field');
    assert.equal(db.planView(doc).plan.pages, 30);
  }
  const chosen = await db.proposePlan(run, id, A, { withoutAi: true }, async () => assert.fail('pas d’IA'));
  assert.equal(chosen.fallback, false);
  await db.validatePlan(run, id, A);
  const kept = (await sectionsIn(pg, id)).find((s) => /^Chapitre 2/.test(s.title));
  await pg.query(`update public.app_document_sections set content_html = '<p>Mon texte</p>' where id = $1`, [kept.id]);
  await db.proposePlan(run, id, A, { another: true }, answers);
  await db.validatePlan(run, id, A);
  assert.equal((await sectionsIn(pg, id)).find((s) => s.id === kept.id)?.content_html, '<p>Mon texte</p>');
});

test('autre compte, rédaction en cours, longueur refusée', { skip }, async () => {
  const pg = await openFullDb(fs);
  const run = transactionOf(pg);
  const id = await newDocument(pg);
  const status = (n) => (e) => e.status === n;
  for (const attempt of [
    () => db.loadPlanOn(pg, id, B),
    () => db.proposePlan(run, id, B, {}, async () => assert.fail('pas d’IA pour le document d’un autre')),
    () => db.savePlanEdit(run, id, B, []),
    () => db.validatePlan(run, id, B),
  ]) await assert.rejects(attempt, status(404));
  await assert.rejects(db.validatePlan(run, id, A), status(409), 'pas encore de plan');
  await assert.rejects(db.proposePlan(run, id, A, { targetPages: 51 }, answers), status(400));
  await db.proposePlan(run, id, A, { targetPages: 20 }, answers);
  assert.equal((await pg.query('select target_pages from public.app_documents where id = $1', [id])).rows[0].target_pages, 20);
  const job = { id: 'j', state: 'running', scope: 'first_part', planned: [], done: [], failed: [], beat: new Date().toISOString() };
  await pg.query('update public.app_documents set writing_job = $2::jsonb where id = $1', [id, JSON.stringify(job)]);
  await assert.rejects(db.validatePlan(run, id, A), (e) => e.status === 409 && /en cours/.test(e.message));
});

test('plan en PDF : chapitres numérotés, sous-parties et pages, titres échappés', () => {
  const part = (kind, title, pages, subparts = []) => ({ id: title, sectionId: null, title, kind, locked: false, written: false, pages, subparts });
  const html = p.planHtml([
    part('introduction', 'Introduction générale', 2),
    part('chapter', 'Accueil <b>&', 0.5, [{ id: 'a', title: 'Le service', pages: 0.5 }]),
    part('chapter', 'Missions', 3),
  ]);
  assert.match(html, /Chapitre 1 : Accueil &lt;b&gt;&amp;/);
  assert.match(html, /<li>Le service[^<]*0,5/);
  assert.match(html, /Chapitre 2 : Missions/);
  assert.match(html, /Longueur prévue : 5,5 pages/);
});
