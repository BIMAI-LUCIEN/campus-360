import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { corsPreflight, mobileErrorResponse, requireMobileUser, MobileApiError, withCors } from '@/lib/mobile-access';
import { enforceAiQuota } from '@/lib/ai-quota';
import { callLlm, isLlmConfigured } from '@/lib/llm';

export const runtime = 'nodejs';

export async function OPTIONS(request: NextRequest) {
  return corsPreflight(request);
}

// Scraped reports often lack a field, company or level: null is accepted like a missing value.
const requestSchema = z.object({
  title: z.string().trim().min(3).max(300),
  field: z.string().trim().nullish().transform((v) => v || 'Informatique / Général'),
  company: z.string().trim().nullish().transform((v) => v || undefined),
  level: z.string().trim().nullish().transform((v) => v || 'Licence'),
  abstract: z.string().trim().max(4000).nullish().transform((v) => v || undefined),
  tableOfContents: z.array(z.string().max(300)).max(40).nullish().transform((v) => v ?? undefined),
});

export async function POST(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);

    await enforceAiQuota(request, { userId: access.user.id, route: 'defense-coach' });

    const body = await request.json().catch(() => null);
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      throw new MobileApiError('Données de document invalides.', 400);
    }

    const { title, field, company, level, abstract, tableOfContents } = parsed.data;

    if (!isLlmConfigured()) {
      throw new MobileApiError('Coach indisponible pour le moment.', 503);
    }

    const prompt = `
Tu es l'Agent Coach IA de Soutenance Académique de Campus 360 (Cameroun & Afrique Francophone).
Travail de l'étudiant :
Titre : ${title}
Filière : ${field}
Niveau : ${level}
Entreprise : ${company || 'Entreprise'}
Résumé : ${abstract || 'Rapport de stage académique'}
Sommaire : ${(tableOfContents || []).join(', ')}

Limites strictes, pour une soutenance de 15 minutes :
- presentation_plan : 8 diapositives au maximum, 4 points courts par diapositive, notes orales de 2 phrases.
- jury_simulation : 6 questions au maximum, réponse recommandée en 3 phrases au plus.
- defense_tips : 6 conseils au maximum, une phrase chacun.

Réponds uniquement avec ce JSON strict, sans balises markdown ni texte autour :
{
  "presentation_plan": [
    {
      "slide_number": 1,
      "title": "Titre",
      "timing_minutes": 2.0,
      "bullet_points": ["point 1", "point 2"],
      "speaker_notes": "Ce que l'étudiant doit dire au jury..."
    }
  ],
  "jury_simulation": [
    {
      "question": "Question piège du jury",
      "trap_context": "Ce que le jury cherche à vérifier",
      "recommended_answer": "La réponse idéale pour obtenir 18/20"
    }
  ],
  "defense_tips": [
    "Conseil 1", "Conseil 2"
  ]
}
`;

    // Low effort and a bounded answer keep the call well under the app's 45 s read timeout.
    const raw = await callLlm([{ role: 'user', content: prompt }], {
      userId: access.user.id,
      temperature: 0.3,
      maxTokens: 3500,
      effort: 'low',
      timeoutMs: 40_000,
      title: 'Campus 360 Defense Coach API',
    });

    const coaching = raw ? parseCoaching(raw) : null;
    if (!coaching) {
      // No generic fallback: the student must not mistake a canned answer for their own coaching.
      throw new MobileApiError('Le coach IA n’a pas pu préparer ta soutenance. Réessaie dans un instant.', 502);
    }

    return withCors(NextResponse.json({ success: true, coaching }), request);
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}

type Coaching = {
  presentation_plan: unknown[];
  jury_simulation: unknown[];
  defense_tips: unknown[];
};

function parseCoaching(raw: string): Coaching | null {
  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first === -1 || last <= first) return null;
  try {
    const parsed = JSON.parse(raw.slice(first, last + 1)) as Partial<Coaching>;
    const plan = Array.isArray(parsed.presentation_plan) ? parsed.presentation_plan : [];
    const jury = Array.isArray(parsed.jury_simulation) ? parsed.jury_simulation : [];
    const tips = Array.isArray(parsed.defense_tips) ? parsed.defense_tips : [];
    if (plan.length === 0 || jury.length === 0) return null;
    return { presentation_plan: plan, jury_simulation: jury, defense_tips: tips };
  } catch {
    return null;
  }
}
