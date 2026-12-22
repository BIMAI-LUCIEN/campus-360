import { consumeAllowanceOn, refundAllowanceOn, type Allowance } from './ai-allowance-core';
import { databasePool } from './database';
import { MobileApiError } from './mobile-access';
import { FREE_AI_USES_PER_DAY, PASS_DAILY_USES } from './pricing';

export const FREE_AI_EXHAUSTED_MESSAGE =
  `Tes ${FREE_AI_USES_PER_DAY} demandes IA gratuites du jour sont utilisées. Prends un Pass Révision (200 F les 24 h, 1 000 F les 7 jours) pour continuer.`;
export const PASS_EXHAUSTED_MESSAGE =
  `Tes ${PASS_DAILY_USES} demandes IA du jour avec le Pass sont utilisées. Elles reviennent à minuit.`;

/** Counts one AI request on a PDF; 402 when the free ones of the day are used, 429 when those of the Pass are. */
export const consumeAiAllowance = async (userId: string): Promise<Allowance> => {
  const client = await databasePool.connect();
  try {
    await client.query('begin');
    const allowance = await consumeAllowanceOn(client, userId);
    await client.query('commit');
    if (!allowance.allowed && allowance.pass) throw new MobileApiError(PASS_EXHAUSTED_MESSAGE, 429);
    if (!allowance.allowed) throw new MobileApiError(FREE_AI_EXHAUSTED_MESSAGE, 402);
    return allowance;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

/** Gives the action back when the AI failed: the student only pays for an answer. */
export const refundAiAllowance = async (userId: string, allowance: Allowance): Promise<void> => {
  const client = await databasePool.connect();
  try {
    await client.query('begin');
    await refundAllowanceOn(client, userId, allowance);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    console.error('[ai-allowance] refund failed:', error);
  } finally {
    client.release();
  }
};
