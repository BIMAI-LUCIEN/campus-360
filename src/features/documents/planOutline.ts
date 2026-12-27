import type { PlanPart } from './planApi';

// A thesis paid chapter by chapter: what each payment writes, along the validated plan.
// Same rule as `sectionsForChapter` on the server (document-plan.ts).

export type ChapterOffer = {
  sectionId: string;
  title: string;
  pages: number;
  /** Written with the chapter, for the same price. */
  extra: string | null;
};

export const chapterOffers = (parts: PlanPart[]): ChapterOffer[] => {
  const chapters = parts.filter((p) => p.kind === 'chapter');
  const waiting = (kind: PlanPart['kind']) => parts.some((p) => p.kind === kind && !p.written);
  const left = chapters.filter((p) => !p.written);
  return left
    .filter((p): p is PlanPart & { sectionId: string } => Boolean(p.sectionId))
    .map((p) => {
      const extra = [
        p === chapters[0] && waiting('introduction') ? 'l’introduction' : '',
        left.length === 1 && waiting('conclusion') ? 'la conclusion' : '',
      ].filter(Boolean).join(' et ');
      return {
        sectionId: p.sectionId,
        title: p.title,
        pages: p.subparts.length > 0 ? p.subparts.reduce((sum, s) => sum + s.pages, 0) : p.pages,
        extra: extra || null,
      };
    });
};
