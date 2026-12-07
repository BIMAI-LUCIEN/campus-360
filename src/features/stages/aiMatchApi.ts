import type { StageJob } from '../../types';
import { authFetchRaw } from '../auth/betterAuth';

export type AiMatchProfileInput = {
  major?: string;
  educationLevel?: string;
  university?: string;
  skills?: string[];
};

export type AiMatchResult = {
  jobId: string;
  score: number;
  verdict: string;
  matchedSkills: string[];
  missingSkills: string[];
  reasons: string[];
  advice: string;
  source: 'ai' | 'cache' | 'deterministic';
};

const RANK_TTL_MS = 6 * 60 * 60 * 1000;
const DETAIL_TTL_MS = 24 * 60 * 60 * 1000;

const rankMemoryCache = new Map<string, { at: number; matches: Record<string, AiMatchResult> }>();
const rankInFlight = new Map<string, Promise<Record<string, AiMatchResult>>>();
const detailMemoryCache = new Map<string, { at: number; match: AiMatchResult }>();
const detailInFlight = new Map<string, Promise<AiMatchResult | null>>();

export const profileMatchSignature = (profile?: AiMatchProfileInput | null): string => {
  if (!profile) return '';
  const skills = [...(profile.skills ?? [])].map((s) => s.trim()).filter(Boolean).sort();
  return [
    (profile.major ?? '').trim().toLowerCase(),
    (profile.educationLevel ?? '').trim().toLowerCase(),
    (profile.university ?? '').trim().toLowerCase(),
    skills.join('|').toLowerCase(),
  ].join('::');
};

const hasUsableProfile = (profile?: AiMatchProfileInput | null): boolean =>
  Boolean(
    (profile?.skills && profile.skills.length > 0) ||
    (profile?.major && profile.major.trim() && profile.major.trim() !== 'Non renseigné'),
  );

export function peekAiRankMatches(profile?: AiMatchProfileInput | null): Record<string, AiMatchResult> | null {
  const sig = profileMatchSignature(profile);
  const hit = rankMemoryCache.get(sig);
  if (!hit || Date.now() - hit.at >= RANK_TTL_MS) return null;
  return hit.matches;
}

export async function fetchAiRankMatches(
  profile?: AiMatchProfileInput | null,
  force = false,
): Promise<Record<string, AiMatchResult>> {
  if (!hasUsableProfile(profile)) return {};
  const sig = profileMatchSignature(profile);
  if (!force) {
    const cached = peekAiRankMatches(profile);
    if (cached) return cached;
  }
  const pending = rankInFlight.get(sig);
  if (pending) return pending;

  const request = (async () => {
    try {
      const response = await authFetchRaw('/api/mobile/stages/ai-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'rank',
          profile: {
            major: profile?.major || undefined,
            educationLevel: profile?.educationLevel || undefined,
            university: profile?.university || undefined,
            skills: (profile?.skills ?? []).slice(0, 20),
          },
        }),
      });
      if (!response.ok) return {};
      const payload = (await response.json().catch(() => null)) as {
        matches?: Record<string, AiMatchResult>;
      } | null;
      const matches = payload?.matches && typeof payload.matches === 'object' ? payload.matches : {};
      if (Object.keys(matches).length > 0) {
        rankMemoryCache.set(sig, { at: Date.now(), matches });
      }
      return matches;
    } catch {
      return {};
    }
  })();

  rankInFlight.set(sig, request);
  try {
    return await request;
  } finally {
    rankInFlight.delete(sig);
  }
}

export function peekAiDetailMatch(jobId: string, profile?: AiMatchProfileInput | null): AiMatchResult | null {
  const key = `${jobId}::${profileMatchSignature(profile)}`;
  const hit = detailMemoryCache.get(key);
  if (!hit || Date.now() - hit.at >= DETAIL_TTL_MS) return null;
  return hit.match;
}

export async function fetchAiDetailMatch(
  jobId: string,
  profile?: AiMatchProfileInput | null,
  force = false,
): Promise<AiMatchResult | null> {
  if (!jobId || !hasUsableProfile(profile)) return null;
  const key = `${jobId}::${profileMatchSignature(profile)}`;
  if (!force) {
    const cached = peekAiDetailMatch(jobId, profile);
    if (cached) return cached;
  }
  const pending = detailInFlight.get(key);
  if (pending) return pending;

  const request = (async () => {
    try {
      const response = await authFetchRaw('/api/mobile/stages/ai-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'detail',
          jobId,
          profile: {
            major: profile?.major || undefined,
            educationLevel: profile?.educationLevel || undefined,
            university: profile?.university || undefined,
            skills: (profile?.skills ?? []).slice(0, 20),
          },
        }),
      });
      if (!response.ok) return null;
      const payload = (await response.json().catch(() => null)) as { match?: AiMatchResult } | null;
      const match = payload?.match ?? null;
      if (match) {
        detailMemoryCache.set(key, { at: Date.now(), match });
      }
      return match;
    } catch {
      return null;
    }
  })();

  detailInFlight.set(key, request);
  try {
    return await request;
  } finally {
    detailInFlight.delete(key);
  }
}

export function mergeAiMatchIntoJobs(
  jobs: StageJob[],
  aiMatches: Record<string, AiMatchResult> | null | undefined,
): StageJob[] {
  if (!aiMatches || Object.keys(aiMatches).length === 0) return jobs;
  return jobs
    .map((job) => {
      const ai = aiMatches[job.id];
      if (!ai) return job;
      return {
        ...job,
        matchScore: ai.score,
        matchHeadline: `${ai.verdict} (${ai.score}%)`,
        matchReasons: ai.reasons.length > 0 ? ai.reasons : job.matchReasons,
        matchingSkills: ai.matchedSkills.length > 0 ? ai.matchedSkills : job.matchingSkills,
        matchMissingSkills: ai.missingSkills,
        matchAdvice: ai.advice,
        matchSource: ai.source,
      };
    })
    .sort((a, b) => {
      if (a.isSponsored && !b.isSponsored) return -1;
      if (!a.isSponsored && b.isSponsored) return 1;
      return (b.matchScore || 0) - (a.matchScore || 0);
    });
}
