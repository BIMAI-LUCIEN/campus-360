import crypto from 'node:crypto';

import type { PoolClient } from 'pg';

import { claimDailyOn, dailyReference, doualaDay, firstPartAvailableOn, monthEarnedOn, type DailyKind } from './bonus-core';
import { databasePool } from './database';
import { payForWritingOn, refundWritingOn, FirstPartUsedError, UnlockFundsError, type WriteScope } from './document-unlock-core';
import { sendPushToUser } from './push';
import { recordVisit, visitStreak } from './reminders';
import { creditShareVisitOn, ownShareCodeOn } from './share-core';
import { DAILY_LOGIN_REWARD, DAILY_REWARDS_MONTHLY_CAP, DAILY_SHARE_REWARD, REPORT_PRICE, THESIS_FLAT_PRICE } from './pricing';

export { FirstPartUsedError, UnlockFundsError };

const REWARDS: Record<DailyKind, number> = { login: DAILY_LOGIN_REWARD, share: DAILY_SHARE_REWARD };

export const inTransaction = async <T>(work: (client: PoolClient) => Promise<T>): Promise<T> => {
  const client = await databasePool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

// Visits are compared, never read: only keyed fingerprints of addresses reach the database.
const fingerprint = (value: string): string => {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  if (!secret) throw new Error('BETTER_AUTH_SECRET doit être défini.');
  return crypto.createHmac('sha256', secret).update(`campus360-share-v1:${value}`).digest('base64url');
};

const newShareCode = (): string =>
  Array.from(crypto.randomBytes(10), (byte) => 'abcdefghijkmnpqrstuvwxyz23456789'[byte % 32]).join('');

/** What the student already collected today, their share link, and whether the free first part is still there. */
export const bonusState = async (userId: string, ip: string) => {
  const day = doualaDay();
  await recordVisit(userId);
  const [shareCode, claimed, firstPartFree, earned, reports, streak] = await Promise.all([
    ownShareCodeOn(databasePool, userId, newShareCode(), fingerprint(ip)),
    databasePool.query(
      `select reference_id from public.app_wallet_transactions
        where user_id = $1 and type = 'bonus' and status = 'success' and reference_id = any($2::text[])`,
      [userId, [dailyReference('login', day), dailyReference('share', day)]],
    ),
    firstPartAvailableOn(databasePool, userId),
    monthEarnedOn(databasePool, userId),
    databasePool.query('select report_credits from public.app_wallets where user_id = $1', [userId]),
    visitStreak(userId).catch(() => 0),
  ]);
  const references = claimed.rows.map((row) => String(row.reference_id));
  return {
    login: { amount: REWARDS.login, claimed: references.includes(dailyReference('login', day)) },
    share: { amount: REWARDS.share, claimed: references.includes(dailyReference('share', day)), code: shareCode },
    firstPartFree,
    month: { earned, cap: DAILY_REWARDS_MONTHLY_CAP },
    reportCredits: Number(reports.rows[0]?.report_credits ?? 0),
    streak,
  };
};

export const claimDailyLogin = async (userId: string) => ({
  ...(await inTransaction((client) => claimDailyOn(client, userId, 'login', REWARDS.login))),
  amount: REWARDS.login,
});

/** Someone opened a student's link: credits the share of the day and tells the student. */
export const creditShareVisit = async (input: { code: string; visitor: string; ip: string }): Promise<void> => {
  const owner = await inTransaction((client) =>
    creditShareVisitOn(client, {
      code: input.code,
      visitorHash: fingerprint(input.visitor),
      ipHash: fingerprint(input.ip),
      amount: REWARDS.share,
    }),
  );
  if (owner) {
    await sendPushToUser(owner, {
      title: `+${REWARDS.share} coins`,
      body: 'Un ami vient d’ouvrir ton lien Campus 360. Tes coins du partage sont crédités.',
      data: { type: 'share_bonus' },
    });
  }
};

/** Price of the full writing: a thesis, or a report (also for a custom document). */
export const fullWritingPrice = (documentType: string): number =>
  documentType === 'memoire' ? THESIS_FLAT_PRICE : REPORT_PRICE;

export const payForWriting = (userId: string, documentId: string, documentType: string, scope: WriteScope, retry = false) =>
  inTransaction((client) =>
    payForWritingOn(client, userId, {
      documentId,
      scope,
      retry,
      price: fullWritingPrice(documentType),
      isReport: documentType === 'stage',
    }),
  );

export const refundWriting = (userId: string, reference: string) =>
  inTransaction((client) => refundWritingOn(client, userId, reference));
