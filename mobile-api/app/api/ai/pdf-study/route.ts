import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { consumeAiAllowance, refundAiAllowance } from '@/lib/ai-allowance';
import type { Allowance } from '@/lib/ai-allowance-core';
import { enforceAiQuota } from '@/lib/ai-quota';
import { databasePool } from '@/lib/database';
import { corsPreflight, MobileApiError, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { requireAskedPdf, textOfPdf } from '@/lib/pdf-access';
import { MAX_COURSE_SCAN_PAGES } from '@/lib/pdf-scan';
import { withOneUse, type AskedPdf } from '@/lib/pdf-search';
import {
  courseParts,
  findStoredStudy,
  MAX_AVOID,
  storeStudy,
  studyCourse,
  StudyOutputError,
  type AskStudy,
  type StudyKind,
  type StudyResult,
} from '@/lib/pdf-study';
import { loadPdfPages, unreadableMessage } from '@/lib/pdf-text';
import { openRouterFetch, outputTokensFor, modelRequestOptions, DRAFTING_MODELS } from '@/lib/llm';

export const runtime = 'nodejs';
export const maxDuration = 120;

const target = {
  documentId: z.string().trim().min(1).max(128).optional(),
  courseId: z.string().trim().min(1).max(64).optional(),
};
const bodySchema = z
  .object({
    ...target,
    kind: z.enum(['summary', 'plan', 'quiz']),
    // Questions of the quizzes already taken, so the next one asks something else.
    avoid: z.array(z.string().max(500)).max(MAX_AVOID).optional().default([]),
  })
  .refine((body) => Boolean(body.documentId || body.courseId));

// Under this, the PDF holds almost nothing to revise.
const MIN_COURSE_CHARS = 300;
const UNAVAILABLE = "L'IA n'a pas pu préparer ce contenu. Réessaie dans un instant.";
// The notes of a very long course (500 pages: 70 parts) start with the cheapest model.
const MANY_PARTS = 12;
const CHEAP_MODEL = 'google/gemini-2.5-flash-lite';

/** Everything the two methods need about a PDF; `problem` when the AI cannot read it. */
const openCourse = async (userId: string, asked: { documentId?: string; courseId?: string }) => {
  const pdf = await requireAskedPdf(userId, asked);
  const text = await textOfPdf(pdf);
  const problem = unreadableMessage(text);
  const pages = problem ? [] : (await loadPdfPages(databasePool, text.id)).filter((page) => page.readable);
  const parts = courseParts(pages).length;
  return { pdf, text, problem, pages, parts };
};

// Older content written on the catalogue sheet. On a long course it was made from a
// sample of the text only: it stays in the database, but is not served any more.
const sheetResult = async (pdf: AskedPdf, kind: StudyKind, parts: number): Promise<StudyResult | null> => {
  if (pdf.kind !== 'catalogue' || parts > 1 || kind === 'quiz') return null;
  const { rows } = await databasePool.query<{ ai_summary: string | null; ai_study_plan: unknown }>(
    'select ai_summary, ai_study_plan from public.documents where id = $1',
    [pdf.id],
  );
  const row = rows[0];
  if (kind === 'summary') return row?.ai_summary?.trim() ? { kind, summary: row.ai_summary.trim() } : null;
  return Array.isArray(row?.ai_study_plan) && row.ai_study_plan.length ? { kind, plan: row.ai_study_plan.map(String) } : null;
};

const askModels = (userId: string, apiKey: string): AskStudy => async (messages, { task, parts }, parse) => {
  const preferred = process.env.OPENROUTER_MODEL || DRAFTING_MODELS[0];
  const first = task === 'notes' && parts > MANY_PARTS ? [CHEAP_MODEL] : [];
  for (const model of Array.from(new Set([...first, preferred, ...DRAFTING_MODELS]))) {
    try {
      const response = await openRouterFetch(userId, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.BETTER_AUTH_URL ?? 'https://api.campus360b.site',
          'X-OpenRouter-Title': task === 'notes' ? 'Campus 360 Course Notes' : 'Campus 360 Revision',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: task === 'quiz' ? 0.8 : 0.3,
          max_tokens: outputTokensFor(model, task === 'notes' ? 1500 : 3000, task === 'notes' ? 'low' : undefined),
          ...modelRequestOptions(model, task === 'notes' ? 'low' : undefined),
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) {
        console.warn(`[ai/pdf-study] Model ${model} returned status: ${response.status}`);
        continue;
      }
      const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = payload.choices?.[0]?.message?.content;
      if (!content) continue;
      // An unusable answer moves on to the next model instead of failing.
      return parse(content);
    } catch (error) {
      console.warn(`[ai/pdf-study] Model ${model} failed:`, error instanceof StudyOutputError ? error.message : error);
    }
  }
  return null;
};

export async function OPTIONS(request: NextRequest) {
  return corsPreflight(request);
}

/** What is already written for this PDF, and whether the AI can read it. Free, no AI call. */
export async function GET(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const params = request.nextUrl.searchParams;
    const asked = z.object(target).parse({ documentId: params.get('documentId') ?? undefined, courseId: params.get('courseId') ?? undefined });
    const { pdf, text, problem, parts } = await openCourse(access.user.id, asked);
    const read = async (kind: 'summary' | 'plan') => (await findStoredStudy(databasePool, text.id, kind)) ?? (await sheetResult(pdf, kind, parts));
    const [summary, plan] = await Promise.all([read('summary'), read('plan')]);
    const canScanWithPass =
      pdf.kind === 'course' && text.status === 'scan' && text.pageCount > 0 && text.pageCount <= MAX_COURSE_SCAN_PAGES;
    const problemMessage =
      pdf.kind === 'course' && text.status === 'scan' && text.pageCount > MAX_COURSE_SCAN_PAGES
        ? `Ce scan compte ${text.pageCount} pages : la lecture complète par l'IA est limitée à ${MAX_COURSE_SCAN_PAGES} pages. Entoure une partie de la page pour poser ta question dessus.`
        : (problem?.message ?? null);
    return withCors(
      NextResponse.json({
        summary: summary?.kind === 'summary' ? summary.summary : null,
        plan: plan?.kind === 'plan' ? plan.plan : null,
        pageCount: text.pageCount,
        long: parts > 1,
        state: text.status,
        problem: problemMessage,
        canScanWithPass,
        maxScanPages: MAX_COURSE_SCAN_PAGES,
      }),
      request,
    );
  } catch (error) {
    return mobileErrorResponse(error, request);
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const userId = access.user.id;

    const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) throw new MobileApiError('Demande invalide.', 400);
    const { documentId, courseId, kind, avoid } = parsed.data;
    const { pdf, text, problem, pages, parts } = await openCourse(userId, { documentId, courseId });

    // Content already written for this PDF is free, and shared for the catalogue.
    const stored = (await findStoredStudy(databasePool, text.id, kind, avoid)) ?? (await sheetResult(pdf, kind, parts));
    if (stored) return withCors(NextResponse.json({ ...stored, stored: true }), request);
    if (problem) {
      return withCors(NextResponse.json({ error: problem.message, code: `PDF_${text.status.toUpperCase()}` }, { status: problem.status }), request);
    }
    if (pages.reduce((sum, page) => sum + page.text.length, 0) < MIN_COURSE_CHARS) {
      throw new MobileApiError("Ce PDF contient trop peu de texte : l'IA ne peut pas en tirer ce contenu.", 422);
    }

    await enforceAiQuota(request, { userId, route: 'ai-pdf-study' });
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      return withCors(NextResponse.json({ error: "L'assistant est indisponible pour le moment." }, { status: 503 }), request);
    }

    // The student only pays for content they received, once, however long the course is.
    const uses = {
      consume: () => consumeAiAllowance(userId),
      refund: (allowance: Allowance) => refundAiAllowance(userId, allowance),
    };
    return await withOneUse(uses, async (allowance) => {
      const run = await studyCourse(
        { db: databasePool, ask: askModels(userId, apiKey) },
        {
          textId: text.id,
          pages,
          kind,
          document: { title: pdf.title, subject: pdf.subject, level: pdf.level, description: pdf.description },
          avoid,
        },
      ).catch((error) => {
        throw error instanceof StudyOutputError ? new MobileApiError(UNAVAILABLE, 503) : error;
      });
      if (run.status === 'partial') {
        // Not finished: nothing is counted, and the app asks again to go on.
        await uses.refund(allowance);
        return withCors(NextResponse.json({ progress: { done: run.done, total: run.total } }, { status: 202 }), request);
      }
      const { result } = run;
      await storeStudy(databasePool, text.id, result);
      // The sheet of a short catalogue PDF shows it too; never overwrites what the admin wrote meanwhile.
      if (pdf.kind === 'catalogue' && parts === 1 && result.kind === 'summary') {
        await databasePool.query(
          `update public.documents set ai_summary = $2, updated_at = now() where id::text = $1 and coalesce(ai_summary, '') = ''`,
          [pdf.id, result.summary],
        );
      } else if (pdf.kind === 'catalogue' && parts === 1 && result.kind === 'plan') {
        await databasePool.query(
          `update public.documents set ai_study_plan = $2::jsonb, updated_at = now()
           where id::text = $1 and jsonb_array_length(coalesce(ai_study_plan, '[]'::jsonb)) = 0`,
          [pdf.id, JSON.stringify(result.plan)],
        );
      }
      return withCors(NextResponse.json({ ...result, freeActionsLeft: allowance.remaining, passActive: allowance.pass }), request);
    });
  } catch (error) {
    return mobileErrorResponse(error, request);
  }
}
