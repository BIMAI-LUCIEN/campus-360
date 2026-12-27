import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';

const { chargeWorkshopOn, refundWorkshopOn, thesisChapterStep, WorkshopFundsError, WorkshopFirstPartUsedError } = await loadTsWithPackages(
  'lib/workshop-charge-core.ts',
  ['lib/bonus-core.ts', 'lib/document-unlock-core.ts'],
);

const PRICES = { REPORT: 2000, CV: 300, THESIS_FLAT: 4000, THESIS_CHAPTER: 1000 };

// `gift: false`: the free first part of the account is already used.
const fakeDb = (balance = 10000, { gift = false, bonus = 0, reports = 0 } = {}) => {
  const used = { amount: 0, reference: 'first-part:ancien', status: 'success' };
  const state = { balance, reports, tx: gift ? [] : [used], thesis: null };
  return {
    state,
    query: async (sql, params = []) => {
      if (sql.includes('from public.app_wallets')) return { rows: [{ balance_coins: state.balance, bonus_coins: bonus }] };
      if (sql.includes('report_credits = report_credits - 1')) return { rows: state.reports > 0 ? [{ report_credits: (state.reports -= 1) }] : [] };
      if (sql.includes('report_credits = report_credits + 1')) { state.reports += 1; return { rows: [] }; }
      if (sql.includes('from public.app_thesis_purchases')) return { rows: state.thesis ? [state.thesis] : [] };
      if (sql.includes('insert into public.app_thesis_purchases')) {
        state.thesis = { mode: params[2], chapters: params[3] };
        return { rows: [] };
      }
      if (sql.includes("set mode = 'chapitre'")) { state.thesis.mode = 'chapitre'; return { rows: [] }; }
      if (sql.includes('array_remove')) {
        state.thesis.chapters = state.thesis.chapters.filter((c) => c !== params[2]);
        return { rows: [] };
      }
      if (sql.includes('reference_id like $2')) {
        return { rows: state.tx.filter((t) => t.reference.startsWith('first-part:') && t.status === 'success') };
      }
      if (sql.includes('select 1 from public.app_wallet_transactions')) {
        return { rows: state.tx.filter((t) => t.reference === params[1] && t.status === 'success') };
      }
      if (sql.includes('balance_coins = balance_coins - $1')) { state.balance -= params[0]; return { rows: [] }; }
      if (sql.includes('balance_coins = balance_coins + $1')) { state.balance += params[0]; return { rows: [] }; }
      if (sql.includes('insert into public.app_wallet_transactions')) {
        state.tx.push({ amount: params[1], reference: params[2], pack: params[3], status: 'success' });
        return { rows: [] };
      }
      if (sql.includes("set status = 'failed'")) {
        const tx = state.tx.find((t) => t.reference === params[1] && t.status === 'success');
        if (!tx) return { rows: [] };
        tx.status = 'failed';
        return { rows: [{ amount_coins: tx.amount, pack_type: tx.pack }] };
      }
      throw new Error(`requête inattendue : ${sql}`);
    },
  };
};

const thesis = (extra) => ({ type: 'THESIS', step: 'chapter', generationId: 'gen-12345', ...extra });

test('plan gratuit, rapport à 2 000 F une seule fois', async () => {
  const db = fakeDb();
  assert.deepEqual(await chargeWorkshopOn(db, 'u', { type: 'REPORT', step: 'plan', generationId: 'g1-plan' }, PRICES), {
    charged: 0,
    reference: null,
  });
  assert.equal((await chargeWorkshopOn(db, 'u', { type: 'REPORT', step: 'full', generationId: 'g1-full' }, PRICES)).charged, 2000);
  assert.equal((await chargeWorkshopOn(db, 'u', { type: 'REPORT', step: 'full', generationId: 'g1-full' }, PRICES)).charged, 0);
  assert.equal(db.state.balance, 8000);
});

test('mémoire par chapitre : 1 000 F, chapitre déjà payé gratuit', async () => {
  const db = fakeDb();
  assert.equal((await chargeWorkshopOn(db, 'u', thesis({ thesisMode: 'chapitre', chapterIndex: 1 }), PRICES)).charged, 1000);
  assert.equal((await chargeWorkshopOn(db, 'u', thesis({ thesisMode: 'chapitre', chapterIndex: 1 }), PRICES)).charged, 0);
  assert.equal((await chargeWorkshopOn(db, 'u', thesis({ thesisMode: 'chapitre', chapterIndex: 2 }), PRICES)).charged, 1000);
  assert.deepEqual(db.state.thesis.chapters, [1, 2]);
});

test('mémoire au forfait : 4 000 F, puis tous les chapitres gratuits', async () => {
  const db = fakeDb();
  assert.equal((await chargeWorkshopOn(db, 'u', thesis({ thesisMode: 'forfait', chapterIndex: 1 }), PRICES)).charged, 4000);
  for (const chapterIndex of [2, 3, 4, 5]) {
    assert.equal((await chargeWorkshopOn(db, 'u', thesis({ thesisMode: 'chapitre', chapterIndex }), PRICES)).charged, 0);
  }
  assert.equal(db.state.balance, 6000);
});

test('solde insuffisant : rien n’est enregistré', async () => {
  const db = fakeDb(500);
  await assert.rejects(chargeWorkshopOn(db, 'u', thesis({ thesisMode: 'chapitre', chapterIndex: 1 }), PRICES), WorkshopFundsError);
  assert.equal(db.state.thesis, null);
  assert.equal(db.state.balance, 500);
});

test('échec IA : coins rendus et chapitre libéré', async () => {
  const db = fakeDb();
  const input = thesis({ thesisMode: 'chapitre', chapterIndex: 3 });
  const { reference } = await chargeWorkshopOn(db, 'u', input, PRICES);
  await refundWorkshopOn(db, 'u', input, reference);
  assert.equal(db.state.balance, 10000);
  assert.deepEqual(db.state.thesis.chapters, []);
  assert.equal((await chargeWorkshopOn(db, 'u', input, PRICES)).charged, 1000);
});

test('Pack Soutenance : le rapport inclus ne coûte rien, et il est rendu si l’IA échoue', async () => {
  const db = fakeDb(0, { reports: 1 });
  const input = { type: 'REPORT', step: 'full', generationId: 'g-pack' };
  const { charged, reference } = await chargeWorkshopOn(db, 'u', input, PRICES);
  assert.deepEqual([charged, db.state.reports], [0, 0]);
  await refundWorkshopOn(db, 'u', input, reference);
  assert.deepEqual([db.state.balance, db.state.reports], [0, 1]);
  await assert.rejects(chargeWorkshopOn(fakeDb(0, { reports: 1 }), 'u', { type: 'CV', step: 'full', generationId: 'g-cv' }, PRICES), WorkshopFundsError);
});

test('coins offerts : ils ne paient pas un rapport', async () => {
  const db = fakeDb(2500, { bonus: 1000 });
  await assert.rejects(chargeWorkshopOn(db, 'u', { type: 'REPORT', step: 'full', generationId: 'g-b' }, PRICES), WorkshopFundsError);
  assert.equal(db.state.balance, 2500);
});

test('première partie gratuite : une seule fois par compte, rapport ou mémoire', async () => {
  const db = fakeDb(0, { gift: true });
  const first = await chargeWorkshopOn(db, 'u', { type: 'REPORT', step: 'first_part', generationId: 'g2-part' }, PRICES);
  assert.deepEqual(first, { charged: 0, reference: 'first-part:workshop:g2-part' });
  await assert.rejects(
    chargeWorkshopOn(db, 'u', { type: 'REPORT', step: 'first_part', generationId: 'g3-part' }, PRICES),
    WorkshopFirstPartUsedError,
  );
  await assert.rejects(chargeWorkshopOn(db, 'u', thesis({ thesisMode: 'chapitre', chapterIndex: 1 }), PRICES), WorkshopFundsError);
});

test('mémoire : chapitre 1 offert, chapitre 2 payé, forfait encore possible', async () => {
  const db = fakeDb(10000, { gift: true });
  assert.equal((await chargeWorkshopOn(db, 'u', thesis({ thesisMode: 'chapitre', chapterIndex: 1 }), PRICES)).charged, 0);
  assert.equal(db.state.balance, 10000);
  assert.equal((await chargeWorkshopOn(db, 'u', thesis({ thesisMode: 'forfait', chapterIndex: 2 }), PRICES)).charged, 4000);
  assert.equal((await chargeWorkshopOn(db, 'u', thesis({ thesisMode: 'chapitre', chapterIndex: 3 }), PRICES)).charged, 0);
});

test('échec IA sur la première partie offerte : elle reste disponible', async () => {
  const db = fakeDb(0, { gift: true });
  const input = thesis({ thesisMode: 'chapitre', chapterIndex: 1 });
  const { reference } = await chargeWorkshopOn(db, 'u', input, PRICES);
  await refundWorkshopOn(db, 'u', input, reference);
  assert.deepEqual(db.state.thesis.chapters, []);
  assert.equal(db.state.balance, 0);
  assert.equal((await chargeWorkshopOn(db, 'u', input, PRICES)).charged, 0);
});

test('chapitre d’un plan validé : payé une fois, suivi par sa section, rendu si l’IA échoue', async () => {
  const db = fakeDb(2500, { gift: true });
  const [one, two] = ['0f3c1a2b-0000-4000-8000-000000000001', 'ffffffff-0000-4000-8000-000000000002'].map((id) => thesisChapterStep('doc-1', id));
  assert.notEqual(one.chapterIndex, two.chapterIndex);
  // Fits the integer column, and never one of the numbers of the older purchases (nor the free chapter 1).
  for (const step of [one, two]) assert.ok(step.chapterIndex > 12 && step.chapterIndex < 2 ** 31);
  const paid = await chargeWorkshopOn(db, 'u', one, PRICES);
  assert.equal(paid.charged, 1000);
  assert.deepEqual(await chargeWorkshopOn(db, 'u', one, PRICES), { charged: 0, reference: null });
  await refundWorkshopOn(db, 'u', one, paid.reference);
  assert.equal(db.state.balance, 2500);
  assert.equal((await chargeWorkshopOn(db, 'u', one, PRICES)).charged, 1000);
  assert.equal((await chargeWorkshopOn(db, 'u', two, PRICES)).charged, 1000);
  await assert.rejects(chargeWorkshopOn(db, 'u', thesisChapterStep('doc-1', '12345678-0000-4000-8000-000000000003'), PRICES), WorkshopFundsError);
});

test('forfait déjà acheté : les chapitres du plan ne se paient pas', async () => {
  const db = fakeDb(5000);
  await chargeWorkshopOn(db, 'u', { ...thesisChapterStep('g-forfait', '0f3c1a2b-0000-4000-8000-000000000001'), thesisMode: 'forfait' }, PRICES);
  assert.deepEqual(await chargeWorkshopOn(db, 'u', thesisChapterStep('g-forfait', 'ffffffff-0000-4000-8000-000000000002'), PRICES), { charged: 0, reference: null });
  assert.equal(db.state.balance, 1000);
});
