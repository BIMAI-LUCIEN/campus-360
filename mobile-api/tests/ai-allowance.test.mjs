import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';

const { consumeAllowanceOn, refundAllowanceOn, allowanceDay } = await loadTsWithPackages('lib/ai-allowance-core.ts', ['lib/pricing.ts']);

const fakeDb = ({ pass = false } = {}) => {
  const row = { actions: 0, pass_uses: 0 };
  const db = {
    row,
    pass,
    query: async (sql, params = []) => {
      if (sql.includes('from public.app_revision_passes')) return { rows: db.pass ? [{}] : [] };
      if (sql.includes('insert into public.app_ai_free_actions')) return { rows: [] };
      const column = sql.includes('pass_uses') ? 'pass_uses' : 'actions';
      if (sql.includes('greatest(0')) { row[column] = Math.max(0, row[column] - 1); return { rows: [] }; }
      if (sql.includes('returning')) {
        if (row[column] >= params[2]) return { rows: [] };
        row[column] += 1;
        return { rows: [{ uses: row[column] }] };
      }
      throw new Error(`requête inattendue : ${sql}`);
    },
  };
  return db;
};

const now = new Date('2026-11-01T10:00:00Z');

test('5 demandes gratuites par jour, puis refus', async () => {
  const db = fakeDb();
  for (const left of [4, 3, 2, 1, 0]) assert.equal((await consumeAllowanceOn(db, 'u', now)).remaining, left);
  assert.deepEqual(await consumeAllowanceOn(db, 'u', now), { allowed: false, pass: false, remaining: 0 });
});

test('Pass actif : 40 demandes par jour, comptées à part des gratuites', async () => {
  const db = fakeDb();
  for (let i = 0; i < 5; i += 1) await consumeAllowanceOn(db, 'u', now);
  db.pass = true;
  for (let i = 0; i < 40; i += 1) assert.equal((await consumeAllowanceOn(db, 'u', now)).allowed, true);
  assert.deepEqual(await consumeAllowanceOn(db, 'u', now), { allowed: false, pass: true, remaining: 0 });
});

test('les demandes reviennent à minuit, heure du Cameroun', () => {
  assert.equal(allowanceDay(new Date('2026-11-01T22:59:00Z')), '2026-11-01');
  assert.equal(allowanceDay(new Date('2026-11-01T23:01:00Z')), '2026-11-02');
});

test('pdf-chat : quota journalier puis demandes gratuites, 402 au-delà, 429 avec un Pass', () => {
  const route = fs.readFileSync(path.resolve('app/api/ai/pdf-chat/route.ts'), 'utf8');
  assert.ok(route.indexOf('enforceAiQuota(') < route.indexOf('consumeAiAllowance('));
  const lib = fs.readFileSync(path.resolve('lib/ai-allowance.ts'), 'utf8');
  assert.match(lib, /FREE_AI_EXHAUSTED_MESSAGE, 402\)/);
  assert.match(lib, /PASS_EXHAUSTED_MESSAGE, 429\)/);
});

test('échec de l’IA : la demande est rendue, gratuite ou avec un Pass', async () => {
  for (const pass of [false, true]) {
    const db = fakeDb({ pass });
    await refundAllowanceOn(db, 'u', await consumeAllowanceOn(db, 'u', now));
    assert.deepEqual(db.row, { actions: 0, pass_uses: 0 });
  }
});
