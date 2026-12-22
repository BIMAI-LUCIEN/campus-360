// Who may have the AI write in a report or thesis, section by section. Without
// this, a patient student got the whole document free through the assistant.
//   paid document       every section, no limit but the daily AI quota
//   the free document   the first part only, FREE_SECTION_DRAFTS times in all
//   any other document  the AI advises, it does not write
// CV and letters keep their own AI credits. Pure rules and SQL on the caller's
// client (inside its transaction), for tests with a fake client.

import { claimFirstPartOn, lockBalance, releaseFirstPartOn, type BonusClient } from './bonus-core';
import { firstPartOf, unlockReference } from './document-unlock-core';

/** Introduction, first chapter, and one more try. */
export const FREE_SECTION_DRAFTS = 3;

type Section = { id: string; title: string };
export type LockReason = 'beyond_first_part' | 'free_part_used' | 'free_drafts_used';

export class WritingLockedError extends Error {
  constructor(public readonly reason: LockReason, public readonly price: number) {
    super(
      reason === 'beyond_first_part'
        ? `La première partie est gratuite, la suite est payante : ${price} FCFA pour tout le document.`
        : reason === 'free_part_used'
          ? `Tu as déjà utilisé ta première partie gratuite. Ce document coûte ${price} FCFA en entier.`
          : `Tu as utilisé tes ${FREE_SECTION_DRAFTS} rédactions gratuites. Le document entier coûte ${price} FCFA.`,
    );
  }
}

export const isPaidDocumentType = (type: string | null | undefined): boolean =>
  type !== 'cv' && type !== 'lettre_motivation';

// A CV or a letter is not a way around the price of a report: the AI stays on that document.
export const careerOnlyRule = (documentType: string | null | undefined): string =>
  isPaidDocumentType(documentType)
    ? ''
    : `- Ce document est ${documentType === 'cv' ? 'un CV' : 'une lettre de motivation'} : n'écris rien d'autre. Si on te demande un chapitre, un rapport, un mémoire ou un exposé, réponds en une phrase que cela se fait dans un document de ce type.`;

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/** "Chapitre 2", "II.", "Deuxième partie", a conclusion: never the first part, wherever it was moved. */
export const isLaterPart = (title: string): boolean =>
  /^((chapitre|partie)\s+([2-9]|1\d|ii|iii|iv|v|vi)\b|([2-9]|1\d)\s*[.):-]|(ii|iii|iv|v|vi)\s*[.):-]|(deuxieme|troisieme|quatrieme|cinquieme|sixieme)\b|conclusion)/.test(
    fold(title),
  );

export const inFirstPart = (sections: Section[], sectionId: string | undefined): boolean => {
  const section = firstPartOf(sections).find((s) => s.id === sectionId);
  return Boolean(section) && !isLaterPart(section!.title);
};

const draftPrefix = 'first-part-draft:';

export const isDocumentPaidOn = async (client: BonusClient, userId: string, documentId: string): Promise<boolean> => {
  const paid = await client.query(
    `select 1 from public.app_wallet_transactions
      where user_id = $1 and reference_id = $2 and type = 'purchase' and status = 'success' limit 1`,
    [userId, unlockReference(documentId)],
  );
  return Boolean(paid.rows[0]);
};

export type DraftPermit = { draftReference: string; claimedReference: string | null };

/**
 * Books one AI section draft. Null: nothing to give back (paid document).
 * Throws WritingLockedError when the student has to pay first.
 */
export const reserveSectionDraftOn = async (
  client: BonusClient,
  userId: string,
  input: { documentId: string; sectionId?: string; sections: Section[]; price: number; draftId: string },
): Promise<DraftPermit | null> => {
  // Same lock as every wallet movement: two parallel drafts are counted one after the other.
  await lockBalance(client, userId);
  if (await isDocumentPaidOn(client, userId, input.documentId)) return null;
  if (!inFirstPart(input.sections, input.sectionId)) throw new WritingLockedError('beyond_first_part', input.price);

  const target = `doc:${input.documentId}`;
  const held = await client.query(
    `select 1 from public.app_wallet_transactions
      where user_id = $1 and reference_id = $2 and type = 'bonus' and status = 'success' limit 1`,
    [userId, `first-part:${target}`],
  );
  const claimedReference = held.rows[0] ? null : await claimFirstPartOn(client, userId, target);
  if (!held.rows[0] && !claimedReference) throw new WritingLockedError('free_part_used', input.price);

  const used = await client.query(
    `select count(*)::int as drafts from public.app_wallet_transactions
      where user_id = $1 and type = 'bonus' and status = 'success' and reference_id like $2`,
    [userId, `${draftPrefix}%`],
  );
  if (Number(used.rows[0]?.drafts ?? 0) >= FREE_SECTION_DRAFTS) {
    throw new WritingLockedError('free_drafts_used', input.price);
  }

  const draftReference = `${draftPrefix}${input.documentId}:${input.draftId}`;
  await client.query(
    `insert into public.app_wallet_transactions (user_id, type, amount_coins, reference_id, status)
     values ($1, 'bonus', $2, $3, 'success')`,
    [userId, 0, draftReference],
  );
  return { draftReference, claimedReference };
};

/** The AI wrote nothing: the draft does not count, and the free part is free again. */
export const releaseSectionDraftOn = async (client: BonusClient, userId: string, permit: DraftPermit): Promise<void> => {
  await releaseFirstPartOn(client, userId, permit.draftReference);
  if (permit.claimedReference) await releaseFirstPartOn(client, userId, permit.claimedReference);
};
