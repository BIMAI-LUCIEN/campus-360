import { sanitizeHtml, stripCodeFence } from '@/lib/sanitize-html';
import { enforceAiQuota } from '@/lib/ai-quota';
import { aiCost } from '@/lib/free-launch';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { careerContextText, careerOfferSchema } from '@/lib/career-context';
import { cvBackgroundSchema } from '@/lib/cv-background';
import { getCvBackground } from '@/lib/cv-background-db';
import { databasePool } from '@/lib/database';
import { cvModels, modelRequestOptions, openRouterFetch, outputTokensFor } from '@/lib/llm';
import { getDocumentById } from '@/lib/documents-db';
import { corsPreflight, requireMobileUser, mobileErrorResponse, MobileApiError, withCors } from '@/lib/mobile-access';

export const runtime = 'nodejs';

// Free during the V1 launch (see lib/free-launch.ts).

export async function OPTIONS(request: NextRequest) {
  return corsPreflight(request);
}

const generateSchema = z.object({
  type: z.enum(['cv', 'lettre_motivation']),
  formData: z.record(z.string(), z.any()).optional(),
  answers: z.record(z.string(), z.any()).optional(),
  documentId: z.string().uuid(),
  generationId: z.string().trim().min(8).max(200),
  offer: careerOfferSchema.nullish(),
  background: cvBackgroundSchema.nullish(),
});

export async function POST(request: NextRequest) {
  try {
    const creditCost = aiCost('careerDoc');
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const user = access.user;

    await enforceAiQuota(request, { userId: user.id, route: 'generate' });

    const body = await request.json().catch(() => ({}));
    const parsed = generateSchema.safeParse(body);
    if (!parsed.success) {
      return withCors(NextResponse.json({ error: 'Données invalides.' }, { status: 400 }), request);
    }

    const { type, documentId, generationId } = parsed.data;
    const formData = parsed.data.formData || parsed.data.answers || {};
    const document = await getDocumentById(documentId, user.id);
    if (!document || document.template_type !== type) {
      return withCors(NextResponse.json({ error: 'Document introuvable.' }, { status: 404 }), request);
    }

    const sectionTitle = type === 'cv' ? 'CV généré' : 'Lettre de motivation';
    const previous = await databasePool.query(
      `select w.ia_credits, s.content_html
         from public.app_wallet_transactions tx
         join public.app_wallets w on w.user_id = tx.user_id
         left join public.app_document_sections s
           on s.document_id = $3 and lower(s.title) = lower($4)
        where tx.user_id = $1
          and tx.type = 'ai_generation'
          and tx.reference_id = $2
          and tx.status = 'success'
        limit 1`,
      [user.id, generationId, documentId, sectionTitle],
    );
    if (previous.rows[0]) {
      return withCors(
        NextResponse.json({
          html: String(previous.rows[0].content_html || ''),
          remainingCredits: Number(previous.rows[0].ia_credits ?? 0),
          creditsUsed: 0,
          idempotentReplay: true,
        }),
        request,
      );
    }

    const walletCheck = await databasePool.query(
      'select ia_credits from public.app_wallets where user_id = $1 limit 1',
      [user.id],
    );
    const availableCredits = Number(walletCheck.rows[0]?.ia_credits ?? 0);
    if (availableCredits < creditCost) {
      return withCors(
        NextResponse.json(
          { error: 'Crédits IA insuffisants.', code: 'INSUFFICIENT_AI_CREDITS' },
          { status: 402 },
        ),
        request,
      );
    }

    const conversation = String(formData.conversation || '').trim();
    const { conversation: _conversation, ...sentProfile } = formData;
    // The account is the reference for who is writing, even if the client sent nothing.
    const profile = {
      ...sentProfile,
      fullName: String(sentProfile.fullName || '').trim() || user.name || '',
      email: String(sentProfile.email || '').trim() || user.email || '',
    };
    const identityRule = `Reprends tels quels le nom, l'e-mail et le téléphone du profil. N'invente jamais une identité ou des coordonnées : si une donnée manque, écris [à compléter].`;
    const careerContext = careerContextText(
      parsed.data.background ?? (await getCvBackground(user.id).catch(() => null)),
      parsed.data.offer,
    );
    const contextBlock = careerContext ? `\n\n${careerContext}` : '';
    const apiKey = process.env.OPENROUTER_API_KEY;
    let systemPrompt: string;
    let userPrompt: string;

    if (type === 'cv') {
      systemPrompt = [
        `Tu es un rédacteur professionnel de CV en français.`,
        `Produis un CV moderne d'une à deux pages, factuel et compatible avec les logiciels de recrutement.`,
        `Structure attendue : identité et coordonnées, titre ciblé, profil, expériences et projets, formation, compétences, langues et certifications.`,
        `N'invente aucune expérience, compétence, date, entreprise ou certification.`,
        identityRule,
        `Si une offre est fournie, cible le titre, le profil et l'ordre des expériences sur elle, en reprenant ses mots-clés quand le parcours les justifie.`,
        `Utilise uniquement les balises HTML TipTap autorisées et ne retourne aucun markdown.`,
      ].join('\n');
      userPrompt = `Rédige le CV à partir de cette conversation guidée, du profil confirmé et du parcours.\n\nConversation :\n${conversation}\n\nProfil :\n${JSON.stringify(profile)}${contextBlock}`;
    } else {
      systemPrompt = [
        `Tu es un rédacteur professionnel de lettres de motivation en français.`,
        `Produis une lettre personnalisée, convaincante et normalement limitée à une page.`,
        `Structure attendue : expéditeur, destinataire, date, objet, salutation, entreprise, candidat, collaboration, conclusion et signature.`,
        `N'invente aucune expérience, compétence, entreprise ou motivation.`,
        identityRule,
        `Si une offre est fournie, adresse la lettre à cette entreprise pour ce poste et relie le parcours à ses exigences.`,
        `Utilise uniquement les balises HTML TipTap autorisées et ne retourne aucun markdown.`,
      ].join('\n');
      userPrompt = `Rédige la lettre à partir de cette conversation guidée, du profil confirmé et du parcours.\n\nConversation :\n${conversation}\n\nProfil :\n${JSON.stringify(profile)}${contextBlock}`;
    }

    let safeHtml = '';
    if (apiKey) {
      // Free during the launch: the premium model only writes what credits pay for.
      for (const model of cvModels(creditCost > 0)) {
        try {
          const openrouterRes = await openRouterFetch(user.id, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              'HTTP-Referer': process.env.BETTER_AUTH_URL ?? 'https://api.campus360b.site',
              'X-Title': 'Campus 360 Document Generator',
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
              ],
              temperature: 0.45,
              max_tokens: outputTokensFor(model, 2800),
              ...modelRequestOptions(model),
            }),
          });
          if (!openrouterRes.ok) continue;
          const aiData = (await openrouterRes.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          safeHtml = sanitizeHtml(stripCodeFence(aiData.choices?.[0]?.message?.content ?? ''));
          if (safeHtml) break;
        } catch (error) {
          console.warn(`[AI Generate] Model ${model} error:`, error);
        }
      }

      if (!safeHtml) {
        throw new MobileApiError('Le service IA est momentanément indisponible.', 503);
      }
    } else {
      throw new MobileApiError('Le service IA n’est pas configuré.', 503);
    }

    const client = await databasePool.connect();
    let remainingCredits = availableCredits;
    try {
      await client.query('begin');
      const walletResult = await client.query(
        'select ia_credits from public.app_wallets where user_id = $1 for update',
        [user.id],
      );
      const walletCredits = Number(walletResult.rows[0]?.ia_credits ?? 0);

      const replay = await client.query(
        `select id from public.app_wallet_transactions
          where user_id = $1 and type = 'ai_generation' and reference_id = $2 and status = 'success'
          limit 1`,
        [user.id, generationId],
      );

      if (replay.rows.length === 0) {
        if (walletCredits < creditCost) {
          throw new MobileApiError('Crédits IA insuffisants.', 402);
        }
        remainingCredits = walletCredits - creditCost;
        await client.query(
          'update public.app_wallets set ia_credits = $2, updated_at = now() where user_id = $1',
          [user.id, remainingCredits],
        );
        await client.query(
          `insert into public.app_wallet_transactions
             (user_id, type, amount_coins, reference_id, status)
           values ($1, 'ai_generation', 0, $2, 'success')`,
          [user.id, generationId],
        );
      } else {
        remainingCredits = walletCredits;
      }

      const updated = await client.query(
        `update public.app_document_sections
            set content_html = $3, updated_at = now()
          where id = (
            select id from public.app_document_sections
             where document_id = $1 and lower(title) = lower($2)
             order by sort_order asc
             limit 1
          )
          returning id`,
        [documentId, sectionTitle, safeHtml],
      );
      if (updated.rows.length === 0) {
        await client.query(
          `insert into public.app_document_sections
             (document_id, title, content_html, sort_order, is_system)
           values ($1, $2, $3, 0, false)`,
          [documentId, sectionTitle, safeHtml],
        );
      }
      await client.query(
        'update public.app_documents set updated_at = now() where id = $1 and user_id = $2',
        [documentId, user.id],
      );
      await client.query('commit');
    } catch (error) {
      await client.query('rollback').catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    return withCors(
      NextResponse.json({
        html: safeHtml,
        remainingCredits,
        creditsUsed: creditCost,
      }),
      request,
    );
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}
