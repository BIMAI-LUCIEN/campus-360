import { databasePool } from './database';

// Gemini Helium costs about 15 times Haiku: each paid document or application has
// a fixed number of Helium answers, then Haiku takes over (contexte.md §27).
export const PREMIUM_USES = {
  /** Full writing of a paid report or thesis. */
  documentDraft: 1,
  /** Sections rewritten afterwards by the assistant. */
  documentRedo: 3,
  /** CV of a paid application, corrections included. */
  applicationCv: 3,
  /** One workshop report, CV or thesis chapter. */
  workshopStep: 1,
} as const;

type Queryable = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };

/** Takes one premium answer for `key`; one statement, so parallel requests cannot exceed `max`. */
export const claimPremiumOn = async (client: Queryable, userId: string, key: string, max: number): Promise<boolean> => {
  const result = await client.query(
    `insert into public.app_premium_uses as p (user_id, key, uses) values ($1, $2, 1)
     on conflict (user_id, key) do update set uses = p.uses + 1, updated_at = now() where p.uses < $3
     returning uses`,
    [userId, key, max],
  );
  return Boolean(result.rows[0]);
};

export const releasePremiumOn = async (client: Queryable, userId: string, key: string): Promise<void> => {
  await client.query(
    `update public.app_premium_uses set uses = greatest(0, uses - 1), updated_at = now() where user_id = $1 and key = $2`,
    [userId, key],
  );
};

/** Never blocks what the student paid for: on a database error the standard model answers. */
export const claimPremium = (userId: string, key: string, max: number): Promise<boolean> =>
  claimPremiumOn(databasePool, userId, key, max).catch((error) => {
    console.error('[premium] claim failed:', error);
    return false;
  });

/** Gives the premium answer back when the AI wrote nothing. */
export const releasePremium = (userId: string, key: string): Promise<void> =>
  releasePremiumOn(databasePool, userId, key).catch((error) => console.error('[premium] release failed:', error));
