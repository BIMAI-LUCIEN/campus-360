// Alert scoring for new published offers, backed by the unified matching core.
import {
  fieldMatches as coreFieldMatches,
  normalizeText,
  scoreOfferForAlert,
  type MatchJobInput,
} from './stage-matching-core';

export const STRONG_MATCH = 60;

export type AlertStudent = { skills: readonly string[]; faculty?: string | null };
export type AlertJob = {
  title: string;
  description?: string | null;
  requirements: readonly string[];
  industry?: string | null;
};

export { normalizeText };

export const fieldMatches = (faculty: string | null | undefined, job: AlertJob): boolean =>
  coreFieldMatches(faculty, job as MatchJobInput);

/** 0-100: how well a newly published offer fits this student. */
export const scoreJobForStudent = (student: AlertStudent, job: AlertJob): number =>
  scoreOfferForAlert(student, job as MatchJobInput);
