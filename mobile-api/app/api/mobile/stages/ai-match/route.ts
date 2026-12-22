import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { enforceAiQuota } from '@/lib/ai-quota';
import { databasePool } from '@/lib/database';
import { callLlm, isLlmConfigured } from '@/lib/llm';
import { MobileApiError, corsPreflight, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { enforceRateLimit } from '@/lib/route-rate-limit';
import { analyzeOfferWithAi, rankOffersWithAi, type AiJobCandidate } from '@/lib/stage-ai-match';
import { getStageJob, listStageJobs } from '@/lib/stages-db';

export const runtime = 'nodejs';

export const OPTIONS = (request: NextRequest) => corsPreflight(request);

const profileHintSchema = z
  .object({
    major: z.string().trim().max(120).optional(),
    educationLevel: z.string().trim().max(60).optional(),
    university: z.string().trim().max(120).optional(),
    skills: z.array(z.string().trim().min(2).max(60)).max(20).optional(),
  })
  .optional();

const requestSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('detail'),
    jobId: z.string().trim().uuid('Identifiant offre invalide.'),
    profile: profileHintSchema,
  }).strict(),
  z.object({
    mode: z.literal('rank'),
    profile: profileHintSchema,
  }).strict(),
]);

const loadStudentSkills = async (userId: string, betterAuthUserId: string, email: string): Promise<string[]> => {
  const result = await databasePool.query<{ skills: string[] | null }>(
    `select skills
       from public.stage_students
      where app_user_id = $1 or auth_id = $2 or lower(email) = lower($3)
      order by (app_user_id = $1) desc
      limit 1`,
    [userId, betterAuthUserId, email],
  );
  const raw = result.rows[0]?.skills;
  return Array.isArray(raw) ? raw.map(String) : [];
};

const toCandidate = (job: Awaited<ReturnType<typeof listStageJobs>>[number]): AiJobCandidate => ({
  id: job.id,
  title: job.title,
  description: job.description,
  requirements: job.requirements,
  industry: job.company?.industry,
  location: job.location,
  kind: job.kind,
  companyName: job.company?.name,
});

export async function POST(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const user = access.user;

    const parsed = requestSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      throw new MobileApiError('Requête de matching invalide.', 400);
    }

    // Burst protection even on cached reads.
    await enforceRateLimit(request, { bucket: 'stage-ai-match-read', max: 60, windowMs: 600_000, userId: user.id });

    const dbSkills = await loadStudentSkills(user.id, user.betterAuthUserId, user.email).catch(() => []);
    const hint = parsed.data.profile;
    const student = {
      major: hint?.major?.trim() || user.faculty || '',
      educationLevel: hint?.educationLevel?.trim() || user.level || '',
      university: hint?.university?.trim() || user.university || '',
      skills: hint?.skills && hint.skills.length > 0 ? hint.skills : dbSkills,
    };

    const beforeAiCall = async () => {
      if (!isLlmConfigured()) throw new MobileApiError("L'IA n'est pas disponible pour le moment.", 503);
      await enforceAiQuota(request, { userId: user.id, route: 'stage-match' });
    };

    if (parsed.data.mode === 'detail') {
      const job = await getStageJob(parsed.data.jobId, user.id);
      if (!job) throw new MobileApiError('Offre introuvable ou expirée.', 404);

      const match = await analyzeOfferWithAi(student, toCandidate(job), {
        userId: user.id,
        beforeAiCall,
        callModel: (messages) =>
          callLlm(messages, {
            temperature: 0.2,
            maxTokens: 500,
            effort: 'low',
            timeoutMs: 25_000,
            title: 'Campus 360 AI Stage Match',
            userId: user.id,
          }),
      });
      return withCors(NextResponse.json({ match }), request);
    }

    const jobs = await listStageJobs({});
    const ranked = await rankOffersWithAi(student, jobs.map(toCandidate), {
      userId: user.id,
      beforeAiCall,
      callModel: (messages) =>
        callLlm(messages, {
          temperature: 0.2,
          maxTokens: 900,
          effort: 'low',
          timeoutMs: 30_000,
          title: 'Campus 360 AI Stage Rank',
          userId: user.id,
        }),
    });
    return withCors(NextResponse.json(ranked), request);
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}
