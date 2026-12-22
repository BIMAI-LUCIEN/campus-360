// "+50 when a friend opens my link". Android never says whether a shared message
// was sent, so the proof is the visit: the page of the link, opened in a real
// browser by someone else. Pure rules and SQL on the caller's client, for tests.

import { claimDailyOn, dailyReference, doualaDay, lockBalance, type BonusClient } from './bonus-core';

export const SHARE_CODE_RE = /^[a-z0-9]{10}$/;
export const VISITOR_RE = /^[A-Za-z0-9-]{16,64}$/;

/** Link previews (WhatsApp, Facebook, Telegram...), crawlers and scripts. */
export const isBotAgent = (agent: string | null | undefined): boolean =>
  !agent || !/mozilla/i.test(agent) || /bot|crawl|spider|preview|facebookexternalhit|whatsapp\/|headless|curl|python|axios|node/i.test(agent);

/** The student's link, created on first use; remembers where they are, to ignore their own visits. */
export const ownShareCodeOn = async (
  client: BonusClient,
  userId: string,
  newCode: string,
  ownerIpHash: string,
): Promise<string> => {
  const row = await client.query(
    `insert into public.app_share_links (user_id, code, owner_ip_hash) values ($1, $2, $3)
     on conflict (user_id) do update set owner_ip_hash = excluded.owner_ip_hash
     returning code`,
    [userId, newCode, ownerIpHash],
  );
  return String(row.rows[0].code);
};

/**
 * Credits today's share when this visit is a new person. One visitor counts once per
 * 30 days, one connection once per 7 days (mobile operators share addresses).
 * Returns the owner to notify, or null when nothing was credited.
 */
export const creditShareVisitOn = async (
  client: BonusClient,
  input: { code: string; visitorHash: string; ipHash: string; amount: number; now?: Date },
): Promise<string | null> => {
  const now = input.now ?? new Date();
  const link = await client.query('select user_id, owner_ip_hash from public.app_share_links where code = $1', [input.code]);
  const owner = link.rows[0];
  if (!owner || owner.owner_ip_hash === input.ipHash) return null;
  const userId = String(owner.user_id);
  // Parallel visits of one link wait here.
  if ((await lockBalance(client, userId)) === null) return null;

  const already = await client.query(
    `select 1 from public.app_wallet_transactions
      where user_id = $1 and reference_id = $2 and type = 'bonus' and status = 'success' limit 1`,
    [userId, dailyReference('share', doualaDay(now))],
  );
  if (already.rows[0]) return null;

  await client.query(`delete from public.app_share_visits where created_at < now() - interval '30 days'`);
  const seen = await client.query(
    `select 1 from public.app_share_visits
      where user_id = $1 and (visitor_hash = $2 or (ip_hash = $3 and created_at > now() - interval '7 days')) limit 1`,
    [userId, input.visitorHash, input.ipHash],
  );
  if (seen.rows[0]) return null;
  await client.query('insert into public.app_share_visits (user_id, visitor_hash, ip_hash) values ($1, $2, $3)', [
    userId,
    input.visitorHash,
    input.ipHash,
  ]);
  const { granted } = await claimDailyOn(client, userId, 'share', input.amount, now);
  return granted ? userId : null;
};
