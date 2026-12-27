// Length of a report or thesis: the pages asked by the student, shared between the parts
// and converted into words for the AI with the style of the document. Only the body counts
// (introduction, chapters, conclusion): never the cover, the contents, the lists, the
// bibliography nor the appendices.
// This file exists twice, identical except for the import paths:
//   mobile-api/lib/writing-length.ts  and  src/features/documents/writingLength.ts

import { MARGINS_CM } from './document-render';
import type { DocumentStyle, StyleFont } from './document-style';

export type LengthKind = 'stage' | 'memoire';
export const LENGTH_LIMITS: Record<LengthKind, { min: number; suggested: number; max: number }> = {
  stage: { min: 10, suggested: 30, max: 50 },
  memoire: { min: 20, suggested: 60, max: 100 },
};
/** A chapter, in any plan and in a thesis paid chapter by chapter. */
export const CHAPTER_MAX_PAGES = 20;

const kindOf = (documentType: string | null | undefined): LengthKind => (documentType === 'memoire' ? 'memoire' : 'stage');
export const lengthLimits = (documentType: string | null | undefined) => LENGTH_LIMITS[kindOf(documentType)];

/** Why this length is refused, in the student's words; null when it is fine. */
export const lengthError = (documentType: string | null | undefined, pages: number): string | null => {
  const { min, max } = lengthLimits(documentType);
  const what = kindOf(documentType) === 'memoire' ? 'Un mémoire' : 'Un rapport';
  if (!Number.isInteger(pages) || pages < min) return `${what} compte au moins ${min} pages.`;
  if (pages > max) return `${what} est limité à ${max} pages (sans la garde, le sommaire, la bibliographie ni les annexes).`;
  return null;
};

/**
 * Shares `total` between the parts by weight, in steps of `unit`, with nothing lost: the sum
 * is always `total`. Null when the bounds make it impossible.
 */
export const sharePages = (total: number, weights: number[], bounds: { unit?: number; min?: number; max?: number } = {}): number[] | null => {
  const unit = bounds.unit ?? 1;
  const steps = Math.round(total / unit);
  const min = Math.ceil((bounds.min ?? unit) / unit);
  const max = Math.floor((bounds.max ?? total) / unit);
  if (weights.length === 0 || steps < min * weights.length || steps > max * weights.length) return null;
  const sum = weights.reduce((a, w) => a + Math.max(0, w), 0);
  const ideal = weights.map((w) => (sum > 0 ? (Math.max(0, w) / sum) * steps : steps / weights.length));
  const shares = ideal.map((value) => Math.min(max, Math.max(min, Math.floor(value))));
  // One step at a time to the part that is the furthest from what it should have.
  for (let left = steps - shares.reduce((a, b) => a + b, 0); left !== 0; left += left > 0 ? -1 : 1) {
    const sign = Math.sign(left);
    let pick = -1;
    shares.forEach((share, i) => {
      if (sign > 0 ? share >= max : share <= min) return;
      if (pick < 0 || (ideal[i] - share) * sign > (ideal[pick] - shares[pick]) * sign) pick = i;
    });
    shares[pick] += sign;
  }
  return shares.map((share) => share * unit);
};

/** Pages of the introduction, of each chapter and of the conclusion. Their sum is `total`. */
export const shareBodyPages = (total: number, chapters: number): { introduction: number; chapters: number[]; conclusion: number } | null => {
  const introduction = Math.min(4, Math.max(1, Math.round(total * 0.06)));
  const conclusion = Math.min(3, Math.max(1, Math.round(total * 0.045)));
  const shares = sharePages(total - introduction - conclusion, Array.from({ length: chapters }, () => 1), { max: CHAPTER_MAX_PAGES });
  return shares && { introduction, chapters: shares, conclusion };
};

// Measured on PDFs exported by the app (4 000 words of a real report, headings included,
// 2026-12-27; tests/writing-length.test.mjs measures again): words per page =
// factor of the font × printed surface (cm²) ÷ (size² × (line spacing + 0.265)).
const FONT_FACTOR: Record<StyleFont, number> = {
  'Times New Roman': 302,
  Garamond: 308,
  Cambria: 282,
  Calibri: 293,
  Georgia: 277,
  Arial: 270,
};
const HEADINGS_SPACING = 0.265;

export const wordsPerPage = (style: DocumentStyle): number => {
  const { bodyFont, bodySize, lineSpacing } = style.typography;
  const margin = MARGINS_CM[style.page.margins];
  const surface = (21 - 2 * margin) * (29.7 - 2 * margin);
  return Math.round((FONT_FACTOR[bodyFont] * surface) / (bodySize ** 2 * (lineSpacing + HEADINGS_SPACING)));
};

/** Words of a part that starts on a new page and must end on page `pages`: its last page is not full. */
export const wordsForPages = (pages: number, style: DocumentStyle): number =>
  Math.round(Math.max(0.5, pages - 0.35) * wordsPerPage(style));

/** Pages printed by a text, for « environ N pages ». */
export const pagesForWords = (words: number, style: DocumentStyle): number => words / wordsPerPage(style);

export const countWords = (html: string | null | undefined): number =>
  (html ?? '').replace(/<[^>]*>|&nbsp;/g, ' ').split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
