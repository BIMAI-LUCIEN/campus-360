import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';
import { addCatalogPdf, openFullDb, skip } from './helpers/pglite.mjs';

const { parseStudyOutput, courseParts, buildStudyMessages, StudyOutputError, MAX_COURSE_CHARS, studyCourse, findStoredStudy, storeStudy } =
  await loadTs('lib/pdf-study.ts');

const doc = { title: 'Algèbre linéaire', subject: 'Maths', level: 'L1', description: '' };

test('lit un quiz QCM, même entouré d’un bloc de code', () => {
  const quiz = Array.from({ length: 4 }, (_, i) => ({
    question: `Q${i} ?`,
    options: ['a', 'b', 'c', 'd'],
    correctIndex: i % 4,
    explanation: 'parce que',
  }));
  const result = parseStudyOutput('quiz', 'Voici :\n```json\n' + JSON.stringify({ quiz }) + '\n```');
  assert.equal(result.kind, 'quiz');
  assert.equal(result.quiz.length, 4);
  assert.equal(result.quiz[2].correctIndex, 2);
});

test('écarte les questions dont la bonne réponse est hors des options', () => {
  const good = { question: 'ok ?', options: ['a', 'b', 'c', 'd'], correctIndex: 1 };
  const bad = { question: 'ko ?', options: ['a', 'b'], correctIndex: 5 };
  const result = parseStudyOutput('quiz', JSON.stringify({ quiz: [good, bad, good, good] }));
  assert.equal(result.quiz.length, 3);
  assert.throws(() => parseStudyOutput('quiz', JSON.stringify({ quiz: [good, bad] })), StudyOutputError);
});

test('un nouveau quiz écarte les questions déjà faites, même autrement accentuées', () => {
  const q = (question) => ({ question, options: ['a', 'b', 'c', 'd'], correctIndex: 0 });
  const raw = JSON.stringify({ quiz: [q('Qu’est-ce qu’une matrice ?'), q('Q2 ?'), q('Q3 ?'), q('Q4 ?')] });
  const result = parseStudyOutput('quiz', raw, ['qu’est-ce qu’une MATRICE']);
  assert.deepEqual(result.quiz.map((x) => x.question), ['Q2 ?', 'Q3 ?', 'Q4 ?']);
  assert.throws(() => parseStudyOutput('quiz', raw, ['Q2 ?', 'Q3 ?']), StudyOutputError);
});

test('résumé et plan : refuse une sortie vide ou illisible', () => {
  assert.throws(() => parseStudyOutput('summary', '{"summary": "court"}'), StudyOutputError);
  assert.throws(() => parseStudyOutput('plan', 'pas de json'), StudyOutputError);
  assert.equal(parseStudyOutput('plan', '{"plan": ["a", "b", "c"]}').plan.length, 3);
  assert.match(parseStudyOutput('summary', JSON.stringify({ summary: 'x'.repeat(80) })).summary, /^x+$/);
});

test('un cours long est coupé en parties, sans perdre une page ni un mot', () => {
  const pages = Array.from({ length: 100 }, (_, i) => ({ page: i + 1, text: `page ${i + 1} `.repeat(200) }));
  const parts = courseParts(pages);
  assert.ok(parts.length > 1 && parts.every((p) => p.text.length <= MAX_COURSE_CHARS));
  assert.deepEqual([...new Set(parts.flatMap((p) => p.pages))], pages.map((p) => p.page));
  assert.equal(courseParts([{ page: 1, text: '   ' }]).length, 0);
  assert.equal(courseParts([{ page: 1, text: 'court' }])[0].text, '[p.1] court');
  const huge = courseParts([{ page: 7, text: 'x'.repeat(60_000) }]);
  assert.equal(huge.reduce((sum, p) => sum + p.text.replace(/\[p\.7\]|\s/g, '').length, 0), 60_000);
});

test('un nouveau quiz demande d’éviter les questions déjà posées', () => {
  const [, user] = buildStudyMessages('quiz', doc, 'texte', ['Qu’est-ce qu’une matrice ?']);
  assert.match(user.content, /NOUVELLES/);
  assert.match(user.content, /Qu’est-ce qu’une matrice/);
  const [, summaryUser] = buildStudyMessages('summary', doc, 'texte', ['ignorée']);
  assert.ok(!summaryUser.content.includes('ignorée'));
});

// 100 000 characters on 100 pages; the last page holds a word found nowhere else.
const longCourse = Array.from({ length: 100 }, (_, i) => ({
  page: i + 1,
  text: `Notion ${i + 1}. ${'Le cours explique une methode utile. '.repeat(27)}${i === 99 ? 'DERNIERE-NOTION' : ''}`,
}));
const memoryDb = () => {
  const notes = new Map();
  return {
    notes,
    query: async (sql, params) => {
      if (sql.includes('select part, content')) return { rows: [...notes].map(([part, content]) => ({ part, content })) };
      if (sql.includes('insert into public.app_pdf_study')) notes.set(params[1], JSON.parse(params[2]));
      return { rows: [] };
    },
  };
};
const QUIZ = JSON.stringify({ quiz: [100, 500, 3].map((page, i) => ({ question: `Q${i} ?`, options: ['a', 'b', 'c', 'd'], correctIndex: 0, page })) });
const simulatedAi = ({ failOn = '' } = {}) => {
  const ask = async (messages, { task }, parse) => {
    const text = messages[1].content;
    ask.calls.push({ task, text });
    if (task === 'notes') {
      if (failOn && text.includes(failOn)) return null;
      return parse(`- Notes de la partie [p.${/\[p\.(\d+)\]/.exec(text)[1]}] ${/DERNIERE-NOTION/.exec(text)?.[0] ?? ''} et une page fausse [p.999]`);
    }
    return parse(task === 'quiz' ? QUIZ : JSON.stringify(task === 'plan' ? { plan: ['a', 'b', 'c'] } : { summary: text.slice(-200) }));
  };
  ask.calls = [];
  ask.notes = () => ask.calls.filter((call) => call.task === 'notes').length;
  return ask;
};
const input = (kind, more = {}) => ({ textId: 't', pages: longCourse, kind, document: doc, ...more });

test('cours de 100 000 caractères : la dernière partie est lue ; second appel, aucune partie relue', async () => {
  assert.ok(longCourse.reduce((sum, p) => sum + p.text.length, 0) >= 100_000);
  const db = memoryDb();
  const ask = simulatedAi();
  const run = await studyCourse({ db, ask }, input('summary'));
  assert.equal(run.status, 'done');
  assert.equal(ask.notes(), courseParts(longCourse).length);
  assert.match(ask.calls.at(-1).text, /DERNIERE-NOTION/, 'la fin du cours arrive jusqu’au résumé');
  assert.doesNotMatch(ask.calls.at(-1).text, /p\.999/, 'page inventée retirée des notes');
  const again = simulatedAi();
  const quiz = await studyCourse({ db, ask: again }, input('quiz'));
  assert.equal(again.notes(), 0);
  assert.deepEqual(quiz.result.quiz.map((q) => q.page), [100, undefined, 3], 'une page hors du cours n’est pas affichée');
});

test('panne au milieu : erreur, parties faites gardées, reprise sur le reste', async () => {
  const db = memoryDb();
  await assert.rejects(studyCourse({ db, ask: simulatedAi({ failOn: 'DERNIERE-NOTION' }) }, input('plan', { parallel: 1 })), StudyOutputError);
  const total = courseParts(longCourse).length;
  assert.equal(db.notes.size, total - 1);
  const ask = simulatedAi();
  assert.equal((await studyCourse({ db, ask }, input('plan'))).status, 'done');
  assert.equal(ask.notes(), 1);
});

test('temps dépassé : avancement rendu, la suite au prochain appel', async () => {
  const db = memoryDb();
  let clock = 0;
  const slow = simulatedAi();
  const run = await studyCourse(
    { db, ask: async (...args) => { clock += 1_000; return slow(...args); }, now: () => clock },
    input('summary', { budgetMs: 2_000, parallel: 1 }),
  );
  assert.deepEqual(run, { status: 'partial', done: 2, total: courseParts(longCourse).length });
  assert.equal((await studyCourse({ db, ask: simulatedAi() }, input('summary'))).status, 'done');
});

test('cours court : une seule demande, tout le texte', async () => {
  const ask = simulatedAi();
  await studyCourse({ db: memoryDb(), ask }, input('plan', { pages: longCourse.slice(0, 5) }));
  assert.deepEqual(ask.calls.map((call) => call.task), ['plan']);
});

test('contenu gardé en base : un résumé, cinq quiz, un quiz pas encore fait', { skip }, async () => {
  const db = await openFullDb(fs);
  await addCatalogPdf(db, 'x', 'x');
  const id = (await db.query(`insert into public.app_pdf_texts (document_id, source_path) values ('x', 'x') returning id`)).rows[0].id;
  await storeStudy(db, id, { kind: 'summary', summary: 'premier' });
  await storeStudy(db, id, { kind: 'summary', summary: 'second' });
  assert.equal((await findStoredStudy(db, id, 'summary')).summary, 'premier');
  const quiz = (n) => ({ kind: 'quiz', quiz: [{ question: `Q${n} ?`, options: ['a', 'b'], correctIndex: 0, explanation: '' }] });
  for (let n = 0; n < 7; n += 1) await storeStudy(db, id, quiz(n));
  assert.equal((await db.query(`select 1 from public.app_pdf_study where kind = 'quiz'`)).rows.length, 5);
  assert.equal((await findStoredStudy(db, id, 'quiz', ['Q0 ?', 'q1'])).quiz[0].question, 'Q2 ?');
  assert.equal(await findStoredStudy(db, id, 'quiz', [0, 1, 2, 3, 4].map((n) => `Q${n} ?`)), null);
  assert.equal(await findStoredStudy(db, id, 'plan'), null);
});

test('la route rend l’utilisation, sert gratuitement le contenu gardé et n’écrit la fiche que pour un cours court', () => {
  const route = fs.readFileSync(path.resolve('app/api/ai/pdf-study/route.ts'), 'utf8');
  const post = route.slice(route.indexOf('export async function POST'));
  assert.ok(post.includes('requireMobileUser('));
  assert.ok(post.indexOf('findStoredStudy(') < post.indexOf('withOneUse('), 'le contenu déjà écrit est gratuit');
  assert.ok(post.indexOf('requireAskedPdf') < 0 && post.indexOf('openCourse(userId') < post.indexOf('findStoredStudy('), 'propriétaire vérifié d’abord');
  assert.match(route, /coalesce\(ai_summary, ''\) = ''/);
  assert.match(route, /parts > 1 \|\| kind === 'quiz'\) return null/, 'ancien résumé partiel d’un cours long : plus servi');
});
