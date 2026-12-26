import { consumeAiAllowance, refundAiAllowance } from '@/lib/ai-allowance';
import type { Allowance } from '@/lib/ai-allowance-core';
import { enforceAiQuota } from '@/lib/ai-quota';
import { buildZoneUserContent, parsePdfZone, PdfZoneError, visionModelsToTry, ZONE_SYSTEM_RULE, type PdfZone } from '@/lib/pdf-zone';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { corsPreflight, MobileApiError, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { openRouterFetch, outputTokensFor, modelRequestOptions, DRAFTING_MODELS } from '@/lib/llm';
import { requireAskedPdf, textOfPdf } from '@/lib/pdf-access';
import { checkAnswer, courseBlock, coursePassages, COURSE_RULES, withOneUse } from '@/lib/pdf-search';
import { unreadableMessage } from '@/lib/pdf-text';
import { databasePool } from '@/lib/database';

const bodySchema = z
  .object({
    question: z.string().max(4_000).optional().default('Explique ce cours'),
    // Extracted text of the PDF, cut to what the model is given anyway.
    pdfContext: z
      .any()
      .optional()
      .transform((value) => (typeof value === 'string' ? value.slice(0, 60_000) : value))
      .refine((value) => value === undefined || typeof value === 'string' || JSON.stringify(value).length <= 60_000, {
        message: 'Contexte trop long.',
      }),
    // Module 45: the PDF asked about and the page open in the reader. Without them (older
    // app), the answer only relies on pdfContext, as before.
    documentId: z.string().trim().min(1).max(128).optional(),
    courseId: z.string().trim().min(1).max(64).optional(),
    page: z.number().int().min(1).max(5_000).optional(),
    // Zone circled on a page (Module 30), checked by parsePdfZone.
    zone: z.unknown().optional(),
    messages: z
      .array(
        z
          .object({
            role: z.string().optional().default('user'),
            content: z.string().max(8_000).optional().default(''),
          })
          .passthrough(),
      )
      .max(40)
      .optional()
      .default([]),
  })
  .passthrough();

const CANDIDATE_MODELS = DRAFTING_MODELS;

export const runtime = 'nodejs';

export async function OPTIONS(request: NextRequest) {
  return corsPreflight(request);
}


export async function POST(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const userId = access.user.id;

    await enforceAiQuota(request, { userId, route: 'ai-pdf-chat' });

    const raw = (await request.json().catch(() => ({}))) as unknown;
    const parsed = bodySchema.safeParse(raw);
    // An invalid or oversized request is refused, never answered as another question.
    if (!parsed.success) throw new MobileApiError('Question trop longue ou invalide.', 400);
    const { question, pdfContext, messages } = parsed.data;
    const rawZone = parsed.data.zone;
    let zone: PdfZone | null = null;
    if (rawZone !== undefined && rawZone !== null) {
      try {
        zone = parsePdfZone(rawZone);
      } catch (error) {
        if (error instanceof PdfZoneError) throw new MobileApiError(error.message, 400);
        throw error;
      }
    }
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      return withCors(
        NextResponse.json({ error: "L'assistant est indisponible pour le moment." }, { status: 503 }),
        request,
      );
    }

    // The text is found before anything is counted: a scan or a locked PDF costs no use.
    const { documentId, courseId } = parsed.data;
    const openPage = zone?.page ?? parsed.data.page;
    let course: { block: string; pages: number[] } | null = null;
    if (documentId || courseId) {
      const pdf = await requireAskedPdf(userId, { documentId, courseId });
      const text = await textOfPdf(pdf);
      const problem = unreadableMessage(text);
      // A circled zone is an image: it can be explained even when the PDF has no text.
      if (problem && !zone) {
        return withCors(NextResponse.json({ error: problem.message, code: `PDF_${text.status.toUpperCase()}` }, { status: problem.status }), request);
      }
      const previous = [...messages].reverse().find((m) => m.role !== 'assistant' && m.content.trim() && m.content !== question);
      const passages = problem
        ? []
        : await coursePassages(databasePool, { textId: text.id, question, openPage, previousQuestion: previous?.content });
      course = { block: courseBlock(pdf, passages, openPage), pages: passages.map((p) => p.page) };
    }

    let contextStr = '';
    if (typeof pdfContext === 'string') {
      contextStr = pdfContext;
    } else if (typeof pdfContext === 'object' && pdfContext !== null) {
      contextStr = [
        `Titre : ${pdfContext.title ?? 'Document académique'}`,
        `Matière : ${pdfContext.subject ?? 'Non spécifiée'}`,
        `Niveau : ${pdfContext.level ?? 'Universitaire'}`,
        pdfContext.aiSummary ? `Résumé analytique : ${pdfContext.aiSummary}` : '',
        pdfContext.aiStudyPlan?.length
          ? `Plan d'étude structuré : \n${pdfContext.aiStudyPlan.map((s: string, i: number) => `${i + 1}. ${s}`).join('\n')}`
          : '',
        pdfContext.aiQuiz?.length
          ? `Questions et concepts clés du document : \n${pdfContext.aiQuiz.map((q: any, i: number) => `Q${i + 1}: ${q.question} -> R: ${q.answer}`).join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
    }

    const systemPrompt = [
      'Tu es le tuteur IA de Campus 360 : tu expliques le PDF de l’étudiant simplement et précisément.',
      'Ton rôle est d’apporter des explications limpides, intelligentes, rigoureuses et parfaitement adaptées à la demande de l’étudiant et à son cours universitaire.',
      '',
      'DIRECTIVES PÉDAGOGIQUES MAJEURES :',
      '1. INTERDICTION DE RÉPONSES GÉNÉRIQUES OU BANALES. Analyse le contenu réel du document et réponds avec précision.',
      '2. RIGOUREUX & ANALYTIQUE : Explique le "pourquoi" et le "comment", cite les concepts, définitions, formules et méthodes du cours.',
      '3. PÉDAGOGIE STRUCTURÉE : Formate ta réponse en Markdown soigné (mots clés en gras, étapes numérotées, exemples concrets, analogies pédagogiques).',
      '4. ADAPTATION : Si la question est courte (ex: "OK", "J"), demande-lui avec bienveillance sur quel chapitre, notion ou exercice du cours il souhaite travailler.',
      '5. Réponds toujours en français chaleureux, encourageant et stimulant.',
      zone ? ZONE_SYSTEM_RULE : '',
      '',
      '=== CONTEXTE ACADÉMIQUE DU COURS ===',
      contextStr || 'Document de cours académique.',
      '====================================',
    ]
      .filter(Boolean)
      .join('\n');

    const formattedMessages = (messages ?? []).map((m: any) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || ''),
    }));

    const asked = question || (zone ? 'Explique cette partie' : 'Explique ce cours');
    const lastText = course ? `${course.block}\n\nQuestion de l’étudiant : ${asked}` : asked;
    const conversation = [
      { role: 'system', content: course ? [COURSE_RULES, zone ? ZONE_SYSTEM_RULE.replace(/^6/, '7') : ''].filter(Boolean).join('\n') : systemPrompt },
      ...formattedMessages.filter((m) => m.content.trim().length > 0),
      { role: 'user', content: zone ? buildZoneUserContent(lastText, zone) : lastText },
    ];

    const preferredModel = process.env.OPENROUTER_MODEL || CANDIDATE_MODELS[0];
    const modelsToTry = zone
      ? visionModelsToTry(process.env.OPENROUTER_MODEL)
      : Array.from(new Set([preferredModel, ...CANDIDATE_MODELS]));

    const uses = {
      consume: () => consumeAiAllowance(userId),
      refund: (allowance: Allowance) => refundAiAllowance(userId, allowance),
    };
    return await withOneUse(uses, async (allowance) => {
      for (const model of modelsToTry) {
        try {
          const response = await openRouterFetch(userId, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              'HTTP-Referer': process.env.BETTER_AUTH_URL ?? 'https://api.campus360b.site',
              'X-OpenRouter-Title': 'Campus 360 AI Tutor',
            },
            body: JSON.stringify({
              model,
              messages: conversation,
              temperature: course ? 0.2 : 0.4,
              max_tokens: outputTokensFor(model, 1500),
              ...modelRequestOptions(model),
            }),
            signal: AbortSignal.timeout(60_000),
          });

          if (!response.ok) {
            console.warn(`[ai/pdf-chat] Model ${model} returned status: ${response.status}`);
            continue;
          }

          const payload = (await response.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };

          const aiAnswer = payload.choices?.[0]?.message?.content?.trim();
          if (aiAnswer) {
            return withCors(
              NextResponse.json({
                // answer, and for a PDF read by the server: pages cited, part outside the course.
                ...(course ? checkAnswer(aiAnswer, course.pages) : { answer: aiAnswer }),
                model,
                freeActionsLeft: allowance.remaining,
                passActive: allowance.pass,
              }),
              request,
            );
          }
        } catch (err) {
          console.warn(`[ai/pdf-chat] Model ${model} error:`, err);
        }
      }
      throw new MobileApiError(
        zone
          ? "L'IA ne peut pas lire cette zone pour le moment. Réessaie dans un instant."
          : "L'assistant est indisponible pour le moment.",
        503,
      );
    });
  } catch (error) {
    return mobileErrorResponse(error, request);
  }
}
