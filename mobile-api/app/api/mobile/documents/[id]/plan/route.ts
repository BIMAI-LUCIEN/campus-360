import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { enforceAiQuota } from '@/lib/ai-quota';
import { fullWritingPrice, inTransaction } from '@/lib/bonus';
import { databasePool } from '@/lib/database';
import { WrittenChangesError } from '@/lib/document-plan';
import { interviewAnswersSchema } from '@/lib/interview';
import { listDocumentFiles } from '@/lib/document-files-db';
import { answerMaterial, checkMaterial, loadPlanOn, planView, proposePlan, savePlanEdit, validatePlan, WritingRunningError, type PlanDocument } from '@/lib/document-plan-db';
import { callLlm } from '@/lib/llm';
import { corsPreflight, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { retrieveSourcesContext } from '@/lib/source-context';
import { isWritingUnlocked } from '@/lib/writing-access';

export const runtime = 'nodejs';
export const maxDuration = 120;

export const OPTIONS = async (request: NextRequest) => corsPreflight(request);

type RouteContext = { params: Promise<{ id: string }> };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const subpartSchema = z.object({ id: z.string().max(64).optional(), title: z.string().max(400), pages: z.number().min(0).max(100) });
const editSchema = z.object({
  parts: z
    .array(
      z.object({
        id: z.string().max(64),
        title: z.string().max(400),
        pages: z.number().min(0).max(100).optional(),
        subparts: z.array(subpartSchema).max(20).optional(),
      }),
    )
    .min(1)
    .max(60),
});

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('propose'),
    messages: z
      .array(z.object({ role: z.enum(['user', 'assistant', 'system']), content: z.string().min(1).max(8000) }))
      .max(200)
      .optional(),
    targetPages: z.number().int().min(1).max(500).optional(),
    withoutAi: z.boolean().optional(),
    another: z.boolean().optional(),
  }),
  // What is missing before writing (module 46.7).
  z.object({ action: z.literal('check') }),
  z.object({
    action: z.literal('answer'),
    subpartId: z.string().max(64),
    answers: interviewAnswersSchema.optional(),
    accepted: z.boolean().optional(),
    pages: z.number().min(0.5).max(20).optional(),
  }),
  z.object({ action: z.literal('validate'), accept: z.boolean().optional(), keep: z.boolean().optional() }),
]);

const FALLBACK_NOTICE = 'L’IA n’a pas répondu : voici le plan habituel de ta filière. Tu peux le modifier ou redemander une proposition.';

const view = async (userId: string, doc: PlanDocument) => ({
  ...planView(doc),
  price: fullWritingPrice(doc.kind),
  paid: await isWritingUnlocked(userId, { id: doc.id, template_type: doc.kind }),
});

const withDocument = async (
  request: NextRequest,
  context: RouteContext,
  answer: (userId: string, documentId: string) => Promise<NextResponse>,
): Promise<NextResponse> => {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const { id } = await context.params;
    if (!UUID_RE.test(id)) return withCors(NextResponse.json({ error: 'Document introuvable.' }, { status: 404 }), request);
    return withCors(await answer(access.user.id, id), request);
  } catch (error) {
    if (error instanceof WrittenChangesError) {
      return withCors(NextResponse.json({ error: error.message, code: 'WRITTEN_CHANGES', changes: error.changes }, { status: 409 }), request);
    }
    if (error instanceof WritingRunningError) {
      return withCors(NextResponse.json({ error: error.message, code: 'WRITING_RUNNING' }, { status: 409 }), request);
    }
    return withCors(mobileErrorResponse(error, request), request);
  }
};

export const GET = (request: NextRequest, context: RouteContext) =>
  withDocument(request, context, async (userId, id) => NextResponse.json(await view(userId, await loadPlanOn(databasePool, id, userId))));

// The student's corrections, saved as they are made. Never calls the AI.
export const PUT = (request: NextRequest, context: RouteContext) =>
  withDocument(request, context, async (userId, id) => {
    const parsed = editSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'Plan invalide.' }, { status: 400 });
    const { doc, restored, merged } = await savePlanEdit(inTransaction, id, userId, parsed.data.parts);
    return NextResponse.json({ ...(await view(userId, doc)), restored, merged });
  });

// Free: nothing here touches the wallet.
export const POST = (request: NextRequest, context: RouteContext) =>
  withDocument(request, context, async (userId, id) => {
    const parsed = actionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'Demande invalide.' }, { status: 400 });
    const input = parsed.data;
    if (input.action === 'validate') return NextResponse.json(await view(userId, await validatePlan(inTransaction, id, userId, input)));

    if (input.action === 'answer') return NextResponse.json(await view(userId, await answerMaterial(inTransaction, id, userId, input)));

    // Someone else's document costs no AI request.
    await loadPlanOn(databasePool, id, userId);
    const sourcesFor = async (_doc: PlanDocument, question: string) => (await retrieveSourcesContext({ documentId: id, userId, question, limit: 8 }))?.context;
    if (input.action === 'check') {
      const sourceIds = (await listDocumentFiles(id, userId, 'source')).filter((f) => f.status === 'ready').map((f) => f.id);
      const doc = await checkMaterial(
        inTransaction,
        id,
        userId,
        sourceIds,
        async (messages) => {
          await enforceAiQuota(request, { userId, route: 'document-plan' });
          return callLlm(messages, { temperature: 0.2, maxTokens: 1500, title: 'Campus 360 Material Check', userId, timeoutMs: 40_000 });
        },
        sourcesFor,
      );
      return NextResponse.json(await view(userId, doc));
    }
    if (!input.withoutAi) await enforceAiQuota(request, { userId, route: 'document-plan' });
    const { doc, fallback } = await proposePlan(
      inTransaction,
      id,
      userId,
      input,
      (messages) => callLlm(messages, { temperature: 0.4, maxTokens: 2500, title: 'Campus 360 Document Plan', userId, timeoutMs: 40_000 }),
      sourcesFor,
    );
    return NextResponse.json({ ...(await view(userId, doc)), ...(fallback ? { notice: FALLBACK_NOTICE } : {}) });
  });
