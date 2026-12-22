// AI on PDFs (contexte.md §27): a question, a summary, a sheet or a quiz is one use.
// 5 free uses a day; an active Revision Pass gives 40. For tests with a fake client.

import { FREE_AI_USES_PER_DAY, PASS_DAILY_USES } from './pricing';

export type AllowanceClient = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };

export type Allowance = {
  allowed: boolean;
  pass: boolean;
  remaining: number;
  /** What was counted, so a failed AI call can give it back. */
  counted?: { day: string; pass: boolean };
};

// Africa/Douala is UTC+1 all year: the uses come back at local midnight.
export const allowanceDay = (now: Date): string => new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);

// Free uses and Pass uses are counted apart: a Pass bought in the afternoon starts at zero.
const columnOf = (pass: boolean) => (pass ? 'pass_uses' : 'actions');

export const consumeAllowanceOn = async (
  client: AllowanceClient,
  userId: string,
  now: Date = new Date(),
): Promise<Allowance> => {
  const active = await client.query(
    `select 1 from public.app_revision_passes where user_id = $1 and starts_at <= $2 and expires_at > $2 limit 1`,
    [userId, now.toISOString()],
  );
  const pass = Boolean(active.rows[0]);
  const limit = pass ? PASS_DAILY_USES : FREE_AI_USES_PER_DAY;
  const day = allowanceDay(now);
  await client.query(
    `insert into public.app_ai_free_actions (user_id, day) values ($1, $2) on conflict (user_id, day) do nothing`,
    [userId, day],
  );
  // One statement: parallel requests cannot exceed the limit.
  const column = columnOf(pass);
  const taken = await client.query(
    `update public.app_ai_free_actions set ${column} = ${column} + 1
      where user_id = $1 and day = $2 and ${column} < $3 returning ${column} as uses`,
    [userId, day, limit],
  );
  if (!taken.rows[0]) return { allowed: false, pass, remaining: 0 };
  return { allowed: true, pass, remaining: limit - Number(taken.rows[0].uses), counted: { day, pass } };
};

/** Gives the use back when the AI could not answer. */
export const refundAllowanceOn = async (client: AllowanceClient, userId: string, allowance: Allowance): Promise<void> => {
  if (!allowance.counted) return;
  const column = columnOf(allowance.counted.pass);
  await client.query(
    `update public.app_ai_free_actions set ${column} = greatest(0, ${column} - 1) where user_id = $1 and day = $2`,
    [userId, allowance.counted.day],
  );
};
