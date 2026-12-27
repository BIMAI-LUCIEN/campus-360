import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTs, loadTsWithPackages } from './helpers/load-ts.mjs';
import { A, D, openDb, openFullDb, S, skip } from './helpers/pglite.mjs';

const w = await loadTs('lib/full-writing.ts');
const STYLE = ['lib/document-style.ts', 'lib/document-cover.ts', 'lib/document-render.ts', 'lib/writing-length.ts'];
const g = await loadTsWithPackages('lib/guided-writing.ts', [...STYLE, 'lib/full-writing.ts']);
const { countWords } = await loadTsWithPackages('lib/writing-length.ts', STYLE);
const { payForWritingOn, sectionsToWrite } = await loadTsWithPackages('lib/document-unlock-core.ts', ['lib/bonus-core.ts']);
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

// ── Cover (46.5) ────────────────────────────────────────────────────────────

const said = (...answers) => answers.flatMap((content) => [{ role: 'assistant', content: 'Question ?' }, { role: 'user', content }]);

test('période du stage relevée, même quand l’IA l’oublie', () => {
  const talk = said('J’étais au Port Autonome de Douala du 1er juin au 31 août 2026', 'Mon encadreur est M. Talla');
  const cover = w.readCover(JSON.stringify({ company: 'Port Autonome de Douala', tutorCorporate: 'M. Talla', period: '' }), talk);
  assert.deepEqual(cover, { company: 'Port Autonome de Douala', tutorCorporate: 'M. Talla', period: 'du 1er juin au 31 août 2026' });
  for (const [text, period] of [
    ['stage du 3 au 28 mars 2026 à Kribi', 'du 3 au 28 mars 2026'],
    ['de juin à août 2026', 'de juin à août 2026'],
    ['01/06/2026 - 31/08/2026', '01/06/2026 - 31/08/2026'],
    ['j’ai fait 3 rapports à mon chef', ''],
    ['le magasin va du sol au plafond', ''],
  ]) assert.equal(w.periodIn(text), period, text);
});

test('« je ne sais pas » laisse un repère ; un nom jamais dit n’entre pas sur la garde', () => {
  const talk = said('Stage chez Camtel', 'je ne sais pas');
  const cover = w.readCover(JSON.stringify({ company: 'Camtel', tutorCorporate: 'Je ne sais pas', tutorAcademic: 'Dr Mballa', period: 'non précisée', school: 'N/A', matricule: '[À COMPLÉTER]', degree: 'Inconnu' }), talk);
  assert.deepEqual(cover, { company: 'Camtel' });
  assert.throws(() => w.readCover('désolé', talk));
  assert.match(route, /missingInfo\('période du stage'\)|'période du stage'/);
});

test('garde déjà remplie : la discussion ne la change pas', () => {
  const found = w.readCover(JSON.stringify({ company: 'Camtel', period: 'juin 2026' }), said('Chez Camtel en juin 2026'));
  const merged = w.mergeCover({ company: 'CAMTEL SA', period: 'Du 2 juin au 30 juin 2026', school: '' }, { ...found, school: 'IUT' });
  assert.deepEqual(merged, { company: 'CAMTEL SA', period: 'Du 2 juin au 30 juin 2026', school: 'IUT' });
  assert.match(w.coverPrompt(said('Bonjour'), 'T', 'stage'), /"period"/);
});

// ── Along a plan (46.6) ─────────────────────────────────────────────────────

const subparts = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, title: `Sous-partie ${i + 1}`, pages: 2 }));
const text = (n, word = 'mot') => `<p>${Array.from({ length: n }, () => word).join(' ')}</p>`;

test('chaque demande porte le plan entier et le résumé de ce qui est écrit', () => {
  const sections = [
    { id: 'i', title: 'Introduction', content_html: '<p>Le port reçoit 40 navires.</p>', target_pages: '2.0' },
    { id: 'c1', title: 'Chapitre 1 : Le port', subparts: [{ id: 'a', title: 'Histoire', pages: 2, html: '<p>x</p>', summary: 'Créé en 1999, 2 quais.' }, { id: 'b', title: 'Quais', pages: 3.5 }], target_pages: '5.5' },
    { id: 'c2', title: 'Chapitre 2 : Missions', subparts: [{ id: 'c', title: 'Pointage', pages: 4 }] },
  ];
  const ask = (extra) => g.guidedPrompt({ what: 'rapport de stage', title: 'Quais', chapter: 'Chapitre 1 : Le port', words: 700, sections, current: 'b', answers: [], thin: false, discussion: 'Étudiant: 2 quais', rules: ['RÈGLE'], ...extra });
  const { system, user } = ask({});
  for (const title of ['Introduction (2 p.)', 'Chapitre 1 : Le port (5,5 p.)', '- Quais (3,5 p.)  <== À ÉCRIRE MAINTENANT', '- Pointage (4 p.)']) assert.ok(user.includes(title), title);
  assert.match(user, /Le port \/ Histoire : Créé en 1999, 2 quais\./);
  assert.match(user, /Introduction : Le port reçoit 40 navires/);
  assert.match(system, /environ 700 mots/);
  assert.match(system, /RÈGLE/);
  assert.match(ask({ thin: true }).system, /350 mots au plus/);
  assert.match(ask({ answers: [{ question: 'Combien ?', answer: '12 grues' }] }).user, /12 grues/);
});

test('le résumé demandé à l’IA ne reste jamais dans le texte', () => {
  for (const raw of ['<p>Texte.</p>\n[[RESUME]] 2 quais.', '<p>Texte.</p><p>[[RÉSUMÉ]] : 2 quais.</p>', '<p>Texte.</p><p><strong>[[ resume ]]</strong> 2 quais.</p>']) {
    assert.deepEqual(g.splitSummary(raw), { html: '<p>Texte.</p>', summary: '2 quais.' }, raw);
  }
  assert.deepEqual(g.splitSummary('<p>Sans marque.</p>'), { html: '<p>Sans marque.</p>', summary: 'Sans marque.' });
});

test('coupure à la 5e sous-partie : reprise à la 5e, un seul débit, un seul chapitre complet', { skip }, async () => {
  const db = await openFullDb(fs);
  await db.query('insert into public.app_wallets (user_id, balance_coins) values ($1, 5000) on conflict (user_id) do update set balance_coins = 5000', [A]);
  const doc = (await db.query(`insert into public.app_documents (user_id, title, template_type) values ($1, 'R', 'stage') returning id`, [A])).rows[0].id;
  const section = (await db.query('insert into public.app_document_sections (document_id, title, sort_order, subparts) values ($1, $2, 1, $3::jsonb) returning id', [doc, 'Chapitre 2 : Travaux', JSON.stringify(subparts(6))])).rows[0].id;
  const row = async () => (await db.query('select * from public.app_document_sections where id = $1', [section])).rows[0];
  const pay = () => payForWritingOn(db, A, { documentId: doc, scope: 'full', price: 2000 });
  const asked = [];
  const attempt = async (failAt) => {
    const now = await row();
    return g.writeChapter({
      subparts: g.subpartsOf(now), words: 4000,
      write: async (s) => { asked.push(s.id); if (s.id === failAt) throw new Error('coupure'); return { html: `<h1>Détail</h1><p>Texte de ${s.id}</p>`, summary: `Résumé ${s.id}` }; },
      keep: (s) => g.keepSubpartOn(db, doc, section, s),
    });
  };
  assert.equal((await pay()).charged, 2000);
  await assert.rejects(attempt('p5'), /coupure/);
  assert.equal(String((await row()).content_html ?? ''), '', 'un chapitre incomplet ne se montre pas');
  assert.deepEqual(g.publicSubparts((await row()).subparts)[0], { id: 'p1', title: 'Sous-partie 1', pages: 2 }, 'l’app ne reçoit pas les textes gardés');
  assert.deepEqual(sectionsToWrite([await row()], 'full').map((s) => s.id), [section], 'encore due');
  assert.equal((await pay()).charged, 0, 'reprise sans nouveau débit');
  const html = await attempt(null);
  assert.deepEqual(asked, ['p1', 'p2', 'p3', 'p4', 'p5', 'p5', 'p6']);
  assert.equal(await g.showChapterOn(db, doc, section, html), true);
  const saved = await row();
  assert.equal((saved.content_html.match(/<h1>/g) ?? []).length, 6);
  assert.match(saved.content_html, /<h1>Sous-partie 1<\/h1><h2>Détail<\/h2><p>Texte de p1<\/p>/);
  assert.deepEqual(saved.subparts[5], { id: 'p6', title: 'Sous-partie 6', pages: 2, summary: 'Résumé p6' });
  assert.equal((await db.query('select balance_coins from public.app_wallets where user_id = $1', [A])).rows[0].balance_coins, 3000);

  // Typed by the student while the AI was writing: their text wins.
  await db.query(`update public.app_document_sections set content_html = '<p>À moi</p>' where id = $1`, [section]);
  assert.equal(await g.showChapterOn(db, doc, section, html), false);
  assert.equal((await row()).content_html, '<p>À moi</p>');
});

test('longueur du plan respectée, même quand l’IA écrit trop', async () => {
  for (const factor of [0.5, 1, 1.3, 3]) {
    const html = await g.writeChapter({
      subparts: subparts(5), words: 4000, keep: async () => {},
      write: async (_s, words) => ({ html: Array.from({ length: 10 }, () => text(Math.round((words * factor) / 10))).join(''), summary: '' }),
    });
    const total = countWords(html);
    assert.ok(total <= 4000 * 1.15, `${factor} : ${total} mots`);
    if (factor >= 1) assert.ok(total >= 4000 * 0.85, `${factor} : ${total} mots`);
  }
  const table = `<table><tbody><tr><td>${text(50)}</td></tr></tbody></table>`;
  assert.equal(g.capWords(`${text(50)}${table}${text(50)}`, 60), text(50), 'un tableau n’est jamais coupé');
});

test('la route suit le plan validé seulement, et garde ce qui reste dû', () => {
  assert.match(route, /ownedDocument\.plan_validated_at \? /);
  assert.match(route, /if \(plan && subpartsOf\(section\)\.length > 0\) return buildChapter\(section\)/);
  assert.match(route, /!ownedDocument\.field && !ownedDocument\.plan_validated_at/);
  assert.match(route, /paidInCoins && !refund \? 'partial' : 'failed'/);
});
