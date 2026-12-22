// Free coins and the free first part, on a pg client inside the caller's
// transaction. Self-contained (no imports) for tests with a fake client.
// Everything is a row of app_wallet_transactions (type 'bonus'); the wallet row
// is locked first, so two parallel requests can never both be granted.

export type BonusClient = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };

export type DailyKind = 'login' | 'share';

/** Calendar day in Douala (UTC+1 all year), as YYYY-MM-DD. */
export const doualaDay = (now: Date = new Date()): string =>
  new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 10);

export const dailyReference = (kind: DailyKind, day: string): string => `daily-${kind}:${day}`;

const FIRST_PART_PREFIX = 'first-part:';

export const lockBalance = async (client: BonusClient, userId: string): Promise<number | null> => {
  const wallet = await client.query('select balance_coins from public.app_wallets where user_id = $1 for update', [userId]);
  return wallet.rows[0] ? Number(wallet.rows[0].balance_coins ?? 0) : null;
};

/** Credits today's reward once; a second call the same day grants nothing. */
export const claimDailyOn = async (
  client: BonusClient,
  userId: string,
  kind: DailyKind,
  amount: number,
  now: Date = new Date(),
): Promise<{ granted: boolean; balance: number }> => {
  const balance = await lockBalance(client, userId);
  if (balance === null) return { granted: false, balance: 0 };
  const reference = dailyReference(kind, doualaDay(now));
  const already = await client.query(
    `select 1 from public.app_wallet_transactions
      where user_id = $1 and reference_id = $2 and type = 'bonus' and status = 'success' limit 1`,
    [userId, reference],
  );
  if (already.rows[0]) return { granted: false, balance };
  await client.query(
    'update public.app_wallets set balance_coins = balance_coins + $1, updated_at = now() where user_id = $2',
    [amount, userId],
  );
  await client.query(
    `insert into public.app_wallet_transactions (user_id, type, amount_coins, reference_id, status)
     values ($1, 'bonus', $2, $3, 'success')`,
    [userId, amount, reference],
  );
  return { granted: true, balance: balance + amount };
};

/** True while the account still has its free first part (one report or one thesis). */
export const firstPartAvailableOn = async (client: BonusClient, userId: string): Promise<boolean> => {
  const used = await client.query(
    `select 1 from public.app_wallet_transactions
      where user_id = $1 and type = 'bonus' and status = 'success' and reference_id like $2 limit 1`,
    [userId, `${FIRST_PART_PREFIX}%`],
  );
  return !used.rows[0];
};

/** Uses the free first part. The caller must already hold the wallet lock. Null when it is gone. */
export const claimFirstPartOn = async (client: BonusClient, userId: string, target: string): Promise<string | null> => {
  if (!(await firstPartAvailableOn(client, userId))) return null;
  const reference = `${FIRST_PART_PREFIX}${target}`;
  await client.query(
    `insert into public.app_wallet_transactions (user_id, type, amount_coins, reference_id, status)
     values ($1, 'bonus', $2, $3, 'success')`,
    [userId, 0, reference],
  );
  return reference;
};

export const isFirstPartReference = (reference: string): boolean => reference.startsWith(FIRST_PART_PREFIX);

/** Gives the free first part back when the AI could not write it. */
export const releaseFirstPartOn = async (client: BonusClient, userId: string, reference: string): Promise<void> => {
  await client.query(
    `update public.app_wallet_transactions
        set status = 'failed', failure_message = 'Rédaction IA échouée : première partie gratuite rendue.'
      where user_id = $1 and reference_id = $2 and type = 'bonus' and status = 'success'`,
    [userId, reference],
  );
};
