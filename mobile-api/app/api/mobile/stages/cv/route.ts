import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { enforceAiQuota } from '@/lib/ai-quota';
import { cvBackgroundSchema, cvBackgroundToText } from '@/lib/cv-background';
import { getCvBackground } from '@/lib/cv-background-db';
import { buildCvFillMessages, buildKitCoverLetter, cvFillRequestSchema, juryAnswersText, parseCvFill } from '@/lib/cv-fill';
import { cvToText, officialCvSchema } from '@/lib/cv-schema';
import { callLlm, cvModels, isLlmConfigured } from '@/lib/llm';
import { MobileApiError, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { claimPremium, PREMIUM_USES, releasePremium } from '@/lib/premium';
import { chargeStageApplication, hasPaidStageJury, isCharged, refundStageApplication } from '@/lib/stage-charge';
import { upsertStageKitLetter } from '@/lib/stage-kits';
import { getStageJob } from '@/lib/stages-db';

export const runtime = 'nodejs';

export const OPTIONS = (request: NextRequest) => withCors(new NextResponse(null, { status: 204 }), request);

const responseSchema = z.object({
  question: z.string().trim().max(300),
  reponse: z.string().trim().max(600),
});

const requestSchema = cvFillRequestSchema.extend({
  background: cvBackgroundSchema.optional(),
  currentCv: officialCvSchema.optional(),
  precisions: z.array(responseSchema).max(10).optional(),
  answers: z.array(responseSchema).max(8).optional(),
}).refine((input) => !input.answers?.length || Boolean(input.currentCv));

// Fills the CV of an application with the AI, from the student's profile and
// notes, targeted at the offer. The application is paid here, before the AI
// runs: once per user and offer (stage-charge), so regenerating or sending
// later is not charged again. The coins come back if the AI fails.
export async function POST(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);

    const parsed = requestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new MobileApiError('Données du CV invalides.', 400);
    if (!isLlmConfigured()) throw new MobileApiError("L'IA n'est pas disponible pour le moment.", 503);

    // The price comes from the stored offer, never from the client.
    // LINK offers are allowed here so the student can purchase the application kit
    // (CV + cover letter + ready answers) before applying on the external site.
    // Expired or unavailable offers return null from getStageJob -> 404.
    const job = await getStageJob(parsed.data.jobId, access.user.id);
    if (!job || (job.expiresAt && new Date(job.expiresAt).getTime() <= Date.now())) {
      throw new MobileApiError('Offre de stage indisponible ou expirée.', 404);
    }

    const userId = access.user.id;
    const { background, currentCv, precisions, answers, notes } = parsed.data;
    const correcting = Boolean(answers?.length);
    if (correcting && !(await hasPaidStageJury(userId, job.id))) {
      throw new MobileApiError('Le premier passage du jury est requis avant la correction.', 402);
    }

    await enforceAiQuota(request, { userId, route: 'cv-fill' });

    // Once edited, the draft is the reference: importing an older profile here
    // would reintroduce entries the student just removed.
    const reference = currentCv
      ? cvToText({ ...currentCv, detailsPersonnels: { nom: '', prenom: '', email: '', telephone: '' } })
      : cvBackgroundToText(background ?? (await getCvBackground(userId).catch(() => null)));
    const input = {
      ...parsed.data,
      notes: [juryAnswersText(answers), juryAnswersText(precisions), notes, reference]
        .filter(Boolean).join('\n\n').slice(0, 12000),
    };
    const messages = buildCvFillMessages(input);

    const payment = await chargeStageApplication(userId, job);
    const premiumKey = `cv:${job.id}`;
    const premium = await claimPremium(userId, premiumKey, PREMIUM_USES.applicationCv);
    const refund = async () => {
      if (premium) await releasePremium(userId, premiumKey);
      if (isCharged(payment)) await refundStageApplication(userId, job.id).catch(() => undefined);
    };

    let cv = null;
    try {
      for (const model of cvModels(premium)) {
        const raw = await callLlm(messages, {
          temperature: 0.3,
          maxTokens: 3500,
          title: 'Campus 360 CV application',
          userId,
          models: [model],
          timeoutMs: 45_000,
        });
        cv = parseCvFill(raw, input);
        if (cv) break;
      }
    } catch (error) {
      await refund();
      throw error;
    }
    if (!cv) {
      await refund();
      throw new MobileApiError("L'IA n'a pas pu remplir le CV. Tes coins ou crédits t'ont été rendus, réessaie.", 502);
    }

    let kit = undefined;
    if (job.applyMethod === 'LINK' && !correcting) {
      const letter = buildKitCoverLetter(input, access.user.name);
      kit = await upsertStageKitLetter(userId, job.id, letter).catch(() => undefined);
    }

    return withCors(NextResponse.json({ cv, payment, ...(kit ? { kit } : {}) }), request);
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}
