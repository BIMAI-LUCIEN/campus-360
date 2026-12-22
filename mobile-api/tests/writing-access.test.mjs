import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';

const deps = ['lib/bonus-core.ts', 'lib/document-unlock-core.ts'];
const access = await loadTsWithPackages('lib/writing-access-core.ts', deps);
const { reserveSectionDraftOn, releaseSectionDraftOn, isLaterPart, isPaidDocumentType, careerOnlyRule, WritingLockedError, FREE_SECTION_DRAFTS } = access;

const fakeDb = (rows = []) => {
  const tx = [...rows];
  const live = (type) => tx.filter((t) => t.type === type && t.status === 'success');
  const like = (t, pattern) => t.reference.startsWith(pattern.slice(0, -1));
  return {
    tx,
    query: async (sql, p = []) => {
      if (sql.includes('from public.app_wallets')) return { rows: [{ balance_coins: 0 }] };
      if (sql.includes('count(*)')) return { rows: [{ drafts: live('bonus').filter((t) => like(t, p[1])).length }] };
      if (sql.includes('reference_id like $2')) return { rows: live('bonus').filter((t) => like(t, p[1])) };
      if (sql.includes('select 1')) return { rows: live(sql.includes("'purchase'") ? 'purchase' : 'bonus').filter((t) => t.reference === p[1]) };
      if (sql.includes('insert into')) { tx.push({ type: 'bonus', reference: p[2], status: 'success' }); return { rows: [] }; }
      if (sql.includes("status = 'failed'")) { live('bonus').filter((t) => t.reference === p[1]).forEach((t) => { t.status = 'failed'; }); return { rows: [] }; }
      throw new Error(`requête inattendue : ${sql}`);
    },
  };
};

const sections = ['Page de garde', 'Introduction générale', 'Chapitre 1 : Contexte', 'Chapitre 2 : État de l’art', 'Conclusion'].map((title, i) => ({ id: `s${i}`, title }));
let n = 0;
const draft = (db, sectionId, documentId = 'd1', list = sections) =>
  reserveSectionDraftOn(db, 'u', { documentId, sectionId, sections: list, price: 2000, draftId: String(++n) });
const locked = (reason) => (error) => error instanceof WritingLockedError && error.reason === reason && /2000 FCFA/.test(error.message);

test('sans paiement : première partie seulement, trois rédactions en tout', async () => {
  const db = fakeDb();
  await assert.rejects(draft(db, 's3'), locked('beyond_first_part'));
  await assert.rejects(draft(db, undefined), locked('beyond_first_part'));
  assert.equal(db.tx.length, 0);
  for (let i = 0; i < FREE_SECTION_DRAFTS; i += 1) assert.ok(await draft(db, i ? 's2' : 's1'));
  await assert.rejects(draft(db, 's1'), locked('free_drafts_used'));
  await assert.rejects(draft(db, 's1', 'd2'), locked('free_part_used'));
});

test('renommer ou remonter un chapitre n’ouvre pas la suite', async () => {
  const moved = [sections[3], ...sections.slice(0, 3)];
  await assert.rejects(draft(fakeDb(), 's3', 'd1', moved), locked('beyond_first_part'));
  for (const title of ['Chapitre 2 : X', 'CHAPITRE III', 'II. Méthode', '3) Résultats', 'Deuxième partie', 'Conclusion générale']) assert.ok(isLaterPart(title), title);
  for (const title of ['Chapitre 1 : X', 'Introduction', 'I. Contexte', 'Résumé', '1. Cadre', 'Première partie']) assert.ok(!isLaterPart(title), title);
});

test('document payé : tout est ouvert, rien n’est compté', async () => {
  const db = fakeDb([{ type: 'purchase', reference: 'doc-full:d1', status: 'success' }]);
  for (let i = 0; i < 10; i += 1) assert.equal(await draft(db, 's3'), null);
  assert.equal(db.tx.length, 1);
});

test('première partie utilisée dans l’atelier : pas de rédaction gratuite dans l’éditeur', async () => {
  const db = fakeDb([{ type: 'bonus', reference: 'first-part:workshop:g1', status: 'success' }]);
  await assert.rejects(draft(db, 's1'), locked('free_part_used'));
});

test('échec IA : la rédaction et la première partie sont rendues', async () => {
  const db = fakeDb();
  await releaseSectionDraftOn(db, 'u', await draft(db, 's1'));
  assert.ok(await draft(db, 's1', 'd2'));
});

test('CV et lettre gardent leurs crédits IA, mais ne servent pas à écrire un mémoire', () => {
  assert.deepEqual(['cv', 'lettre_motivation', 'stage', 'memoire', 'blank', undefined].map(isPaidDocumentType), [false, false, true, true, true, true]);
  assert.match(careerOnlyRule('cv'), /mémoire/);
  assert.equal(careerOnlyRule('stage'), '');
});

test('les trois routes de rédaction passent par la règle', () => {
  const base = 'app/api/mobile/documents';
  for (const file of [`${base}/ai/route.ts`, `${base}/[id]/chat/route.ts`, `${base}/[id]/sections/[sectionId]/interview/route.ts`]) {
    assert.match(fs.readFileSync(file, 'utf8'), /await withSectionDraft\(/, file);
  }
});
