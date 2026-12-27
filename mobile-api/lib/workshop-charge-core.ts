// Payment of the writing workshop (contexte.md §19), on a pg client inside the
// caller's transaction, for tests with a fake client.
//   plan               free (report plan; thesis plan + problem statement)
//   first part         free once per account: a report's first part, or chapter 1
//                      of a thesis paid by chapter (lib/bonus-core.ts)
//   REPORT / CV full   one price per generationId
//   THESIS chapter     flat price once (all chapters), or one price per chapter;
//                      a chapter already covered is never paid again

import {
  claimFirstPartOn,
  fundsMessage,
  isFirstPartReference,
  readWalletOn,
  releaseFirstPartOn,
  type Wallet,
} from './bonus-core';
import { giveReportCreditBackOn, REPORT_CREDIT, takeReportCreditOn } from './document-unlock-core';

export type WorkshopClient = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };

export type WorkshopStep = {
  type: 'REPORT' | 'THESIS' | 'CV';
  step: 'plan' | 'first_part' | 'full' | 'chapter';
  generationId: string;
  thesisMode?: 'forfait' | 'chapitre';
  chapterIndex?: number;
};

export type WorkshopPrices = { REPORT: number; CV: number; THESIS_FLAT: number; THESIS_CHAPTER: number };

export class WorkshopFundsError extends Error {
  constructor(public readonly price: number, wallet: Wallet | null) {
    super(fundsMessage('ce document coûte', price, wallet));
  }
}

export class WorkshopFirstPartUsedError extends Error {
  constructor(price: number) {
    super(`Tu as déjà utilisé ta première partie gratuite. Le rapport complet coûte ${price} FCFA.`);
  }
}

/**
 * One chapter of a thesis whose plan is validated. The chapter is known by its section, so a
 * plan changed later never moves a payment from one chapter to another.
 */
export const thesisChapterStep = (generationId: string, sectionId: string): WorkshopStep => ({
  type: 'THESIS',
  step: 'chapter',
  thesisMode: 'chapitre',
  generationId,
  // Far above the numbers 1 to 12 of the purchases made before the plans.
  chapterIndex: 1000 + parseInt(sectionId.replace(/-/g, '').slice(0, 7), 16),
});

export const workshopReference = (input: WorkshopStep): string => {
  const base = `workshop:${input.generationId}`;
  if (input.type !== 'THESIS' || input.step !== 'chapter') return base;
  return input.thesisMode === 'forfait' ? `${base}:forfait` : `${base}:ch${input.chapterIndex}`;
};

export const chargeWorkshopOn = async (
  client: WorkshopClient,
  userId: string,
  input: WorkshopStep,
  prices: WorkshopPrices,
): Promise<{ charged: number; reference: string | null }> => {
  if (input.step === 'plan') return { charged: 0, reference: null };

  const wallet = await readWalletOn(client, userId, true);
  const reference = workshopReference(input);

  if (input.step === 'first_part') {
    const gift = await claimFirstPartOn(client, userId, `workshop:${input.generationId}`);
    if (!gift) throw new WorkshopFirstPartUsedError(prices.REPORT);
    return { charged: 0, reference: gift };
  }

  let price: number;
  let gift: string | null = null;
  if (input.type === 'THESIS') {
    const thesis = await client.query(
      'select mode, chapters from public.app_thesis_purchases where user_id = $1 and generation_id = $2 for update',
      [userId, input.generationId],
    );
    const row = thesis.rows[0];
    const chapters: number[] = (row?.chapters ?? []).map(Number);
    if (row?.mode === 'forfait' || chapters.includes(Number(input.chapterIndex))) return { charged: 0, reference: null };
    const flat = input.thesisMode === 'forfait';
    price = flat ? prices.THESIS_FLAT : prices.THESIS_CHAPTER;
    if (!flat && Number(input.chapterIndex) === 1) {
      gift = await claimFirstPartOn(client, userId, `workshop:${input.generationId}`);
      if (gift) price = 0;
    }
    if (!wallet || wallet.usable < price) throw new WorkshopFundsError(price, wallet);
    await client.query(
      `insert into public.app_thesis_purchases (user_id, generation_id, mode, chapters)
       values ($1, $2, $3, $4)
       on conflict (user_id, generation_id) do update
         set mode = excluded.mode, chapters = excluded.chapters, updated_at = now()`,
      [userId, input.generationId, flat ? 'forfait' : 'chapitre', flat ? chapters : [...chapters, Number(input.chapterIndex)]],
    );
  } else {
    const already = await client.query(
      `select 1 from public.app_wallet_transactions
        where user_id = $1 and reference_id = $2 and type = 'purchase' and status = 'success' limit 1`,
      [userId, reference],
    );
    if (already.rows[0]) return { charged: 0, reference: null };
    price = input.type === 'REPORT' ? prices.REPORT : prices.CV;
    if (input.type === 'REPORT' && (await takeReportCreditOn(client, userId, reference))) return { charged: 0, reference };
    if (!wallet || wallet.usable < price) throw new WorkshopFundsError(price, wallet);
  }

  if (gift) return { charged: 0, reference: gift };

  await client.query(
    'update public.app_wallets set balance_coins = balance_coins - $1, updated_at = now() where user_id = $2',
    [price, userId],
  );
  await client.query(
    `insert into public.app_wallet_transactions (user_id, type, amount_coins, reference_id, status)
     values ($1, 'purchase', $2, $3, 'success')`,
    [userId, -price, reference],
  );
  return { charged: price, reference };
};

const releaseChapter = (client: WorkshopClient, userId: string, input: WorkshopStep) =>
  client.query(
    `update public.app_thesis_purchases set chapters = array_remove(chapters, $3), updated_at = now()
      where user_id = $1 and generation_id = $2`,
    [userId, input.generationId, Number(input.chapterIndex)],
  );

/** Gives the coins back (and the thesis chapter or flat price) when the AI could not write. */
export const refundWorkshopOn = async (
  client: WorkshopClient,
  userId: string,
  input: WorkshopStep,
  reference: string,
): Promise<void> => {
  if (isFirstPartReference(reference)) {
    await releaseFirstPartOn(client, userId, reference);
    if (input.type === 'THESIS') await releaseChapter(client, userId, input);
    return;
  }
  const removed = await client.query(
    `update public.app_wallet_transactions
        set status = 'failed', failure_message = 'Rédaction IA échouée : coins rendus.'
      where user_id = $1 and reference_id = $2 and type = 'purchase' and status = 'success'
      returning amount_coins, pack_type`,
    [userId, reference],
  );
  if (removed.rows[0]?.pack_type === REPORT_CREDIT) return giveReportCreditBackOn(client, userId);
  const amount = Math.abs(Number(removed.rows[0]?.amount_coins ?? 0));
  if (amount <= 0) return;
  await client.query(
    'update public.app_wallets set balance_coins = balance_coins + $1, updated_at = now() where user_id = $2',
    [amount, userId],
  );
  if (input.type !== 'THESIS') return;
  if (input.thesisMode === 'forfait') {
    await client.query(
      `update public.app_thesis_purchases set mode = 'chapitre', updated_at = now() where user_id = $1 and generation_id = $2`,
      [userId, input.generationId],
    );
  } else {
    await releaseChapter(client, userId, input);
  }
};
