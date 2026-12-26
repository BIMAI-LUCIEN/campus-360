import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { loadTs, loadTsWithPackages } from './helpers/load-ts.mjs';

const p = await loadTs('lib/pricing.ts');
const { CONTRIBUTION_REWARD_COINS, CONTRIBUTION_REWARD_EVERY } = await loadTsWithPackages('lib/contribution-publish.ts', ['lib/pdf-dedup.ts']);
const { MONTHLY_CAP } = await loadTs('lib/bonus-core.ts');

test('grille v2 : packs et pass (contexte.md §19)', () => {
  const byCode = Object.fromEntries(p.OFFERS.map((offer) => [offer.code, offer]));
  assert.deepEqual([byCode.STARTER.priceCoins, byCode.STARTER.credits, byCode.STARTER.passHours], [1000, 5, 0]);
  assert.deepEqual([byCode.RECHERCHE_ACTIVE.priceCoins, byCode.RECHERCHE_ACTIVE.credits, byCode.RECHERCHE_ACTIVE.passHours], [2000, 12, 24]);
  assert.deepEqual([byCode.SOUTENANCE.priceCoins, byCode.SOUTENANCE.reports, byCode.SOUTENANCE.passHours], [2700, 1, 168]);
  assert.deepEqual([byCode.PASS_24H.priceCoins, byCode.PASS_24H.passHours], [200, 24]);
  assert.deepEqual([byCode.PASS_7J.priceCoins, byCode.PASS_7J.passHours], [1000, 168]);
  assert.equal(p.findOffer('INCONNU'), undefined);
  assert.equal(p.CREDIT_VALIDITY_DAYS, 30);
});

test('grille v2 : rédaction, IA et coins gratuits', () => {
  assert.equal(p.REPORT_PRICE, 2000);
  assert.equal(p.THESIS_FLAT_PRICE, 4000);
  assert.equal(p.THESIS_CHAPTER_PRICE, 1000);
  assert.equal(p.EXTERNAL_CV_PRICE, 300);
  assert.equal(p.FREE_AI_USES_PER_DAY, 5);
  assert.equal(p.PASS_DAILY_USES, 40);
  assert.equal(p.DAILY_REWARDS_MONTHLY_CAP, MONTHLY_CAP);
  assert.equal(MONTHLY_CAP, 300);
  assert.equal(p.LAUNCH_SIGNUP_BONUS, 1000);
  assert.equal(p.SIGNUP_BONUS, 300);
});

test('récompense de contribution alignée sur la grille', () => {
  assert.equal(CONTRIBUTION_REWARD_COINS, p.CONTRIBUTION_REWARD);
  assert.equal(CONTRIBUTION_REWARD_COINS, 50);
  assert.equal(CONTRIBUTION_REWARD_EVERY, p.CONTRIBUTION_REWARD_EVERY);
  assert.equal(CONTRIBUTION_REWARD_EVERY, 5);
  // Each PDF of the batch gets a whole number of coins in contribution_rewards.
  assert.ok(Number.isInteger(CONTRIBUTION_REWARD_COINS / CONTRIBUTION_REWARD_EVERY));
  const app = fs.readFileSync(path.resolve('../src/features/pdf/contributionsApi.ts'), 'utf8');
  assert.match(app, new RegExp(`REWARD_COINS = ${CONTRIBUTION_REWARD_COINS};`));
  assert.match(app, new RegExp(`REWARD_EVERY = ${CONTRIBUTION_REWARD_EVERY};`));
});
