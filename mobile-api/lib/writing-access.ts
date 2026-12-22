import { NextResponse } from 'next/server';

import { fullWritingPrice, inTransaction } from './bonus';
import { databasePool } from './database';
import { getDocumentSections } from './documents-db';
import { claimPremium, PREMIUM_USES, releasePremium } from './premium';
import {
  isDocumentPaidOn,
  isPaidDocumentType,
  releaseSectionDraftOn,
  reserveSectionDraftOn,
  WritingLockedError,
} from './writing-access-core';

type AccessDocument = { id: string; template_type?: string | null };

/** True when the AI may write anywhere in this document: CV, letter, or a paid report or thesis. */
export const isWritingUnlocked = async (userId: string, document: AccessDocument): Promise<boolean> =>
  !isPaidDocumentType(document.template_type) || isDocumentPaidOn(databasePool, userId, document.id);

/**
 * Runs `write` (one AI draft of a section) if the student may have it, else answers
 * 402 WRITING_LOCKED with the price. A failed answer gives the free draft back.
 * `premium`: a paid document, whose first redos are written by the premium model.
 */
export const withSectionDraft = async (
  userId: string,
  document: AccessDocument,
  // Older app versions only send the title.
  section: { id?: string; title?: string },
  write: (premium: boolean) => Promise<NextResponse>,
): Promise<NextResponse> => {
  if (!isPaidDocumentType(document.template_type)) return write(false);

  const sections = await getDocumentSections(document.id);
  const sectionId = section.id ?? sections.find((s) => s.title === section.title)?.id;
  let permit;
  try {
    permit = await inTransaction((client) =>
      reserveSectionDraftOn(client, userId, {
        documentId: document.id,
        sectionId,
        sections,
        price: fullWritingPrice(document.template_type || 'stage'),
        draftId: crypto.randomUUID(),
      }),
    );
  } catch (error) {
    if (!(error instanceof WritingLockedError)) throw error;
    return NextResponse.json({ error: error.message, code: 'WRITING_LOCKED', price: error.price }, { status: 402 });
  }

  const premiumKey = `redo:${document.id}`;
  const premium = !permit && (await claimPremium(userId, premiumKey, PREMIUM_USES.documentRedo));
  const release = async () => {
    if (premium) await releasePremium(userId, premiumKey);
    if (!permit) return;
    const held = permit;
    await inTransaction((client) => releaseSectionDraftOn(client, userId, held)).catch((error) =>
      console.error('[writing-access] free draft not given back:', error),
    );
  };
  try {
    const response = await write(premium);
    if (!response.ok) await release();
    return response;
  } catch (error) {
    await release();
    throw error;
  }
};
