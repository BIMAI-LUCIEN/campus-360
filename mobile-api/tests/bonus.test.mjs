import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTs, loadTsWithPackages } from './helpers/load-ts.mjs';

const { claimDailyOn, doualaDay } = await loadTs('lib/bonus-core.ts');
const { payForWritingOn, refundWritingOn, sectionsToWrite, FirstPartUsedError, UnlockFundsError } =
  await loadTsWithPackages('lib/document-unlock-core.ts', ['lib/bonus-core.ts']);
const pricing = await loadTs('lib/pricing.ts');

const fakeDb = (balance) => {
  const state = { balance, tx: [] };
  const ok = (type) => (t) => t.type === type && t.status === 'success';
  return {
    state,
    query: async (sql, params = []) => {
      if (sql.includes('from public.app_wallets')) return { rows: state.balance === null ? [] : [{ balance_coins: state.balance }] };
      if (sql.includes('reference_id like $2')) return { rows: state.tx.filter(ok('bonus')).filter((t) => t.reference.startsWith('first-part:')) };
      if (sql.includes('select 1')) {
        const type = sql.includes("type = 'bonus'") ? 'bonus' : 'purchase';
        return { rows: state.tx.filter(ok(type)).filter((t) => t.reference === params[1]) };
      }
      if (sql.includes('balance_coins + $1')) { state.balance += params[0]; return { rows: [] }; }
      if (sql.includes('balance_coins - $1')) { state.balance -= params[0]; return { rows: [] }; }
      if (sql.includes('insert into')) {
        state.tx.push({ type: sql.includes("'bonus'") ? 'bonus' : 'purchase', amount: params[1], reference: params[2], status: 'success' });
        return { rows: [] };
      }
      if (sql.includes("set status = 'failed'")) {
        const type = sql.includes("type = 'bonus'") ? 'bonus' : 'purchase';
        const tx = state.tx.filter(ok(type)).find((t) => t.reference === params[1]);
        if (!tx) return { rows: [] };
        tx.status = 'failed';
        return { rows: [{ amount_coins: tx.amount }] };
      }
      throw new Error(`requête inattendue : ${sql}`);
    },
  };
};

test('gains du jour : 50 + 50, une fois par jour chacun', async () => {
  assert.equal(pricing.DAILY_LOGIN_REWARD + pricing.DAILY_SHARE_REWARD, 100);
  const db = fakeDb(1000);
  const day1 = new Date('2026-12-22T09:00:00Z');
  assert.deepEqual(await claimDailyOn(db, 'u', 'login', 50, day1), { granted: true, balance: 1050 });
  assert.deepEqual(await claimDailyOn(db, 'u', 'login', 50, day1), { granted: false, balance: 1050 });
  assert.deepEqual(await claimDailyOn(db, 'u', 'share', 50, day1), { granted: true, balance: 1100 });
  assert.equal((await claimDailyOn(db, 'u', 'share', 50, day1)).granted, false);
  assert.equal((await claimDailyOn(db, 'u', 'login', 50, new Date('2026-12-23T09:00:00Z'))).balance, 1150);
});

test('le jour change à minuit à Douala, pas à minuit UTC', () => {
  assert.equal(doualaDay(new Date('2026-12-22T22:59:00Z')), '2026-12-22');
  assert.equal(doualaDay(new Date('2026-12-22T23:00:00Z')), '2026-12-23');
});

test('sans portefeuille, rien n’est crédité', async () => {
  const db = fakeDb(null);
  assert.deepEqual(await claimDailyOn(db, 'u', 'login', 50), { granted: false, balance: 0 });
  assert.equal(db.state.tx.length, 0);
});

const section = (title, content_html = '') => ({ id: title, title, content_html });
const MEMOIR = ['Page de garde', 'Résumé', 'Introduction générale', 'Chapitre 1 : Contexte', 'Chapitre 2 : État de l’art', 'Conclusion générale'];

test('première partie : jusqu’au chapitre 1 inclus, jamais la suite', () => {
  const titles = (list) => list.map((s) => s.title);
  assert.deepEqual(titles(sectionsToWrite(MEMOIR.map((t) => section(t)), 'first_part')), ['Page de garde', 'Introduction générale', 'Chapitre 1 : Contexte'], 'le résumé s’écrit à la fin');
  assert.deepEqual(titles(sectionsToWrite(['Page de garde', 'Présentation de l’entreprise', 'Missions'].map((t) => section(t)), 'first_part')), ['Page de garde', 'Présentation de l’entreprise']);
  // Chapter 2 moved to the front, or renamed: still paid.
  const [cover, , intro, ch1, ch2] = MEMOIR.map((t) => section(t));
  assert.deepEqual(titles(sectionsToWrite([cover, ch2, intro, ch1], 'first_part')), ['Page de garde', 'Introduction générale', 'Chapitre 1 : Contexte']);
  assert.deepEqual(titles(sectionsToWrite([cover, { ...section('Contexte'), later_part: true }, intro, ch1], 'first_part')), ['Page de garde', 'Introduction générale', 'Chapitre 1 : Contexte']);
  assert.deepEqual(titles(sectionsToWrite(['Page de garde', 'Introduction', 'Développement'].map((t) => section(t)), 'first_part')), ['Page de garde', 'Introduction']);
});

test('la suite payée ne réécrit pas ce que l’étudiant a déjà', () => {
  const sections = MEMOIR.map((t, i) => section(t, i < 4 ? '<p>écrit</p>' : '<p>&nbsp;</p>'));
  assert.deepEqual(sectionsToWrite(sections, 'full').map((s) => s.title), MEMOIR.slice(4));
});

test('document : première partie offerte une fois, puis suite au prix du mémoire', async () => {
  const db = fakeDb(5000);
  const pay = (documentId, scope) => payForWritingOn(db, 'u', { documentId, scope, price: 4000 });
  assert.equal((await pay('d1', 'first_part')).charged, 0);
  assert.equal(db.state.balance, 5000);
  await assert.rejects(pay('d1', 'first_part'), FirstPartUsedError);
  await assert.rejects(pay('d2', 'first_part'), FirstPartUsedError);
  assert.equal((await pay('d1', 'full')).charged, 4000);
  assert.deepEqual(await pay('d1', 'full'), { charged: 0, reference: null });
  await assert.rejects(pay('d2', 'full'), UnlockFundsError);
  assert.equal(db.state.balance, 1000);
});

test('échec IA : coins rendus, première partie rendue', async () => {
  const db = fakeDb(4000);
  const full = await payForWritingOn(db, 'u', { documentId: 'd', scope: 'full', price: 4000 });
  await refundWritingOn(db, 'u', full.reference);
  await refundWritingOn(db, 'u', full.reference);
  assert.equal(db.state.balance, 4000);
  const gift = await payForWritingOn(db, 'u', { documentId: 'd', scope: 'first_part', price: 4000 });
  await refundWritingOn(db, 'u', gift.reference);
  assert.ok((await payForWritingOn(db, 'u', { documentId: 'd', scope: 'first_part', price: 4000 })).reference);
});
