import type { StageJob } from '../../types';
import { stitchColors } from '../../theme/stitch';
import {
  analyzeDeterministicMatch,
  isSkillCoveredByStudent,
  type MatchBreakdown,
} from './stageMatchingCore';

export interface MatchAnalysis {
  score: number; // Score réaliste et strict (0% à 100%)
  headline: string;
  badgeColor: string;
  matchedPoints: string[];
  strategicAdvice: string;
  keyStrengths: string[];
  matchedSkills?: string[];
  missingSkills?: string[];
  source?: 'deterministic' | 'ai' | 'cache';
  breakdown?: MatchBreakdown;
}

export { isSkillCoveredByStudent };

type MatchStudent = {
  major?: string;
  educationLevel?: string;
  university?: string;
  skills?: string[];
  location?: string;
  address?: string;
};

// Home, Stages and the offer detail score the same offers for the same profile: keep the last
// result per offer so opening a tab does not recompute the whole list.
const ANALYSIS_CACHE_MAX = 1000;
const analysisCache = new Map<string, { key: string; analysis: MatchAnalysis }>();

export function analyzeJobMatch(job: StageJob, student: MatchStudent): MatchAnalysis {
  const key = JSON.stringify([
    job.title, job.description, job.requirements, job.company?.industry, job.location, job.kind, job.contractType,
    student.major, student.educationLevel, student.university, student.skills, student.location, student.address,
  ]);
  const hit = analysisCache.get(job.id);
  if (hit && hit.key === key) return hit.analysis;
  const analysis = computeJobMatch(job, student);
  if (analysisCache.size >= ANALYSIS_CACHE_MAX) analysisCache.clear();
  analysisCache.set(job.id, { key, analysis });
  return analysis;
}

function computeJobMatch(job: StageJob, student: MatchStudent): MatchAnalysis {
  const result = analyzeDeterministicMatch(
    {
      title: job.title,
      description: job.description,
      requirements: job.requirements,
      industry: job.company?.industry,
      location: job.location,
      kind: job.kind,
      contractType: job.contractType,
    },
    {
      major: student.major,
      educationLevel: student.educationLevel,
      university: student.university,
      skills: student.skills,
      location: student.location,
      address: student.address,
    },
  );

  let headline = '';
  let badgeColor = '';

  if (result.score >= 85) {
    headline = `Match Exceptionnel (${result.score}%)`;
    badgeColor = stitchColors.emeraldTone;
  } else if (result.score >= 68) {
    headline = `Forte Adéquation (${result.score}%)`;
    badgeColor = stitchColors.emeraldDeep;
  } else if (result.score >= 48) {
    headline = `Profil Partiel (${result.score}%)`;
    badgeColor = stitchColors.warningTone;
  } else if (result.score >= 28) {
    headline = `Compétences à Renforcer (${result.score}%)`;
    badgeColor = stitchColors.warning;
  } else {
    headline = `Hors Profil (${result.score}%)`;
    badgeColor = stitchColors.error;
  }

  return {
    score: result.score,
    headline,
    badgeColor,
    matchedPoints: result.matchedPoints,
    strategicAdvice: result.strategicAdvice,
    keyStrengths: result.keyStrengths,
    matchedSkills: result.matchedDirect.length > 0 ? result.matchedDirect : result.keyStrengths,
    missingSkills: result.missingRequirements,
    source: 'deterministic',
    breakdown: result.breakdown,
  };
}
