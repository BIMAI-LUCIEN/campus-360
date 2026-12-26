// Full AI writing of a report or thesis in the editor: the first part is free
// once per account, the rest is paid in coins. Pure rules and SQL on the
// caller's client, for tests with a fake client.

import {
  claimFirstPartOn,
  fundsMessage,
  isFirstPartReference,
  lockBalance,
  readWalletOn,
  releaseFirstPartOn,
  type BonusClient,
  type Wallet,
} from './bonus-core';

export type WriteScope = 'first_part' | 'full';
type Section = { id: string; title: string; content_html?: string | null; later_part?: boolean };

export class FirstPartUsedError extends Error {}
export class UnlockFundsError extends Error {
  constructor(public readonly price: number, wallet: Wallet | null) {
    super(fundsMessage('la rédaction complète coûte', price, wallet));
  }
}

/** pack_type of a report written with the one included in a Pack Soutenance. */
export const REPORT_CREDIT = 'report_credit';

/** Uses a report already paid in a pack. The caller holds the wallet lock. */
export const takeReportCreditOn = async (client: BonusClient, userId: string, reference: string): Promise<boolean> => {
  const taken = await client.query(
    `update public.app_wallets set report_credits = report_credits - 1, updated_at = now()
      where user_id = $1 and report_credits > 0 returning report_credits`,
    [userId],
  );
  if (!taken.rows[0]) return false;
  await client.query(
    `insert into public.app_wallet_transactions (user_id, type, amount_coins, reference_id, status, pack_type)
     values ($1, 'purchase', $2, $3, 'success', $4)`,
    [userId, 0, reference, REPORT_CREDIT],
  );
  return true;
};

export const giveReportCreditBackOn = async (client: BonusClient, userId: string): Promise<void> => {
  await client.query(
    'update public.app_wallets set report_credits = report_credits + 1, updated_at = now() where user_id = $1',
    [userId],
  );
};

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const isChapter = (title: string) =>
  /^(chapitre|partie\b|(premiere|deuxieme|troisieme|quatrieme) partie|[ivx]+\s*[.):-]|\d+\s*[.):-])/.test(fold(title));

/** "Chapitre 2", "II.", "Deuxième partie", a conclusion: never the first part, wherever it was moved. */
export const isLaterPart = (title: string): boolean =>
  /^((chapitre|partie)\s+([2-9]|1\d|ii|iii|iv|v|vi)\b|([2-9]|1\d)\s*[.):-]|(ii|iii|iv|v|vi)\s*[.):-]|(deuxieme|troisieme|quatrieme|cinquieme|sixieme)\b|conclusion)/.test(
    fold(title),
  );

/** Everything up to the first chapter included; without chapters, up to the introduction. */
export const firstPartOf = <T extends Section>(all: T[]): T[] => {
  // A chapter of the paid part stays out, wherever it was moved and whatever its new name.
  const sections = all.filter((s) => !s.later_part && !isLaterPart(s.title));
  let end = sections.findIndex((s) => isChapter(s.title));
  if (end < 0) end = sections.findIndex((s) => fold(s.title).startsWith('introduction'));
  // A plan without either: its first real section.
  if (end < 0) end = sections.findIndex((s) => !/^(page de garde|sommaire|table des|liste des|dedicace|remerciement|resume|abstract)/.test(fold(s.title)));
  return sections.slice(0, end < 0 ? 1 : end + 1);
};

// Written last, from the real text: never part of the free first part.
const isSummary = (title: string) => /^(resume|abstract)\b/.test(fold(title));
const isEmpty = (section: Section) => !String(section.content_html ?? '').replace(/<[^>]*>|&nbsp;/g, '').trim();

/** Sections the AI writes: never over text that is already there when the rest is paid. */
export const sectionsToWrite = <T extends Section>(sections: T[], scope: WriteScope): T[] =>
  (scope === 'first_part' ? firstPartOf(sections).filter((s) => !isSummary(s.title)) : sections).filter(isEmpty);

export const unlockReference = (documentId: string): string => `doc-full:${documentId}`;

/** First part: uses the free one. Full: debits the price once per document. */
export const payForWritingOn = async (
  client: BonusClient,
  userId: string,
  input: { documentId: string; scope: WriteScope; price: number; isReport?: boolean; retry?: boolean },
): Promise<{ charged: number; reference: string | null }> => {
  const wallet = await readWalletOn(client, userId, true);
  const reference = unlockReference(input.documentId);
  const paid = await client.query(
    `select 1 from public.app_wallet_transactions
      where user_id = $1 and reference_id = $2 and type = 'purchase' and status = 'success' limit 1`,
    [userId, reference],
  );
  if (paid.rows[0]) return { charged: 0, reference: null };

  if (input.scope === 'first_part') {
    // Sections that failed in this document's own free part are written again without a new gift.
    if (input.retry) {
      const held = await client.query(
        `select 1 from public.app_wallet_transactions
          where user_id = $1 and reference_id = $2 and type = 'bonus' and status = 'success' limit 1`,
        [userId, `first-part:doc:${input.documentId}`],
      );
      if (held.rows[0]) return { charged: 0, reference: null };
    }
    const gift = await claimFirstPartOn(client, userId, `doc:${input.documentId}`);
    if (!gift) throw new FirstPartUsedError();
    return { charged: 0, reference: gift };
  }

  if (input.isReport && (await takeReportCreditOn(client, userId, reference))) return { charged: 0, reference };
  if (!wallet || wallet.usable < input.price) throw new UnlockFundsError(input.price, wallet);
  await client.query(
    'update public.app_wallets set balance_coins = balance_coins - $1, updated_at = now() where user_id = $2',
    [input.price, userId],
  );
  await client.query(
    `insert into public.app_wallet_transactions (user_id, type, amount_coins, reference_id, status)
     values ($1, 'purchase', $2, $3, 'success')`,
    [userId, -input.price, reference],
  );
  return { charged: input.price, reference };
};

/** Gives back the coins or the free first part when nothing was written. */
export const refundWritingOn = async (client: BonusClient, userId: string, reference: string): Promise<void> => {
  if (isFirstPartReference(reference)) return releaseFirstPartOn(client, userId, reference);
  await lockBalance(client, userId);
  const removed = await client.query(
    `update public.app_wallet_transactions
        set status = 'failed', failure_message = 'Rédaction IA échouée : coins rendus.'
      where user_id = $1 and reference_id = $2 and type = 'purchase' and status = 'success'
      returning amount_coins, pack_type`,
    [userId, reference],
  );
  if (removed.rows[0]?.pack_type === REPORT_CREDIT) return giveReportCreditBackOn(client, userId);
  const amount = Math.abs(Number(removed.rows[0]?.amount_coins ?? 0));
  if (amount > 0) {
    await client.query(
      'update public.app_wallets set balance_coins = balance_coins + $1, updated_at = now() where user_id = $2',
      [amount, userId],
    );
  }
};
