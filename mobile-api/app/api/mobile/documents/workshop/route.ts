import { NextRequest, NextResponse } from 'next/server';

import { enforceAiQuota } from '@/lib/ai-quota';
import { inTransaction } from '@/lib/bonus';
import { normalizeHeadings } from '@/lib/document-render';
import { getDocumentById, getDocumentSections } from '@/lib/documents-db';
import { saveIfEmptyOn } from '@/lib/full-writing';
import { sanitizeHtml, stripCodeFence } from '@/lib/sanitize-html';
import { isBlankHtml } from '@/lib/section-versions-core';
import { stripRepeatedTitle } from '@/lib/writing-rules';
import { isFirstPartReference } from '@/lib/bonus-core';
import { callLlm, isLlmConfigured, writingModels } from '@/lib/llm';
import { MobileApiError, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { claimPremium, PREMIUM_USES, releasePremium } from '@/lib/premium';
import { buildWorkshopMessages, chargeWorkshop, refundWorkshop, workshopRequestSchema } from '@/lib/workshop';

export const runtime = 'nodejs';

export const OPTIONS = (request: NextRequest) => withCors(new NextResponse(null, { status: 204 }), request);

// AI writing workshop: paid before the AI runs, refunded when it fails.
export async function POST(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);

    const parsed = workshopRequestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      throw new MobileApiError(parsed.error.issues[0]?.message ?? 'Renseigne au moins le sujet du document.', 400);
    }
    if (!isLlmConfigured()) throw new MobileApiError("L'IA n'est pas disponible pour le moment.", 503);

    const userId = access.user.id;
    await enforceAiQuota(request, { userId, route: 'workshop' });
    // Checked before the payment: the chapter must have an empty section to go to.
    const { documentId, chapterTitle } = parsed.data;
    let sectionId: string | undefined;
    if (documentId) {
      const document = await getDocumentById(documentId, userId);
      const section = document && (await getDocumentSections(documentId)).find((s) => s.title === chapterTitle);
      if (!section) throw new MobileApiError('Ce chapitre n’est plus dans le document.', 404);
      if (!isBlankHtml(section.content_html)) throw new MobileApiError('Ce chapitre contient déjà du texte.', 409);
      sectionId = section.id;
    }
    const payment = await chargeWorkshop(userId, parsed.data);
    // Helium writes each paid step once; the plan, the free first part and any redo stay on Haiku.
    const paidStep = parsed.data.step !== 'plan' && !(payment.reference && isFirstPartReference(payment.reference));
    const premiumKey = `workshop:${parsed.data.generationId}:${parsed.data.chapterIndex ?? 'full'}`;
    const premium = paidStep && (await claimPremium(userId, premiumKey, PREMIUM_USES.workshopStep));
    const refund = async () => {
      if (premium) await releasePremium(userId, premiumKey);
      if (payment.reference) await refundWorkshop(userId, parsed.data, payment.reference).catch(() => undefined);
    };

    let content: string | null = null;
    try {
      content = await callLlm(buildWorkshopMessages(parsed.data), {
        temperature: 0.5,
        maxTokens: parsed.data.step === 'plan' ? 1200 : 2500,
        title: 'Campus 360 Atelier',
        timeoutMs: 60_000,
        userId,
        models: writingModels(premium),
      });
    } catch (error) {
      await refund();
      throw error;
    }
    const markdown = content?.trim();
    if (!markdown) {
      await refund();
      throw new MobileApiError("L'IA n'a pas pu rédiger le document. Tes coins t'ont été rendus, réessaie.", 502);
    }

    if (documentId && sectionId) {
      const target = sectionId;
      const html = sanitizeHtml(normalizeHeadings(stripRepeatedTitle(sanitizeHtml(stripCodeFence(markdown)), chapterTitle ?? '')));
      try {
        if (!html) throw new MobileApiError("L'IA n'a pas pu rédiger ce chapitre. Tes coins t'ont été rendus, réessaie.", 502);
        await inTransaction((client) => saveIfEmptyOn(client, documentId, target, html));
      } catch (error) {
        await refund();
        throw error;
      }
      return withCors(NextResponse.json({ content: html, payment }), request);
    }
    return withCors(NextResponse.json({ content: markdown, payment }), request);
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}
