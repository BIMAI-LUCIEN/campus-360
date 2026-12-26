import type { CampusDocument } from '../../types';
import { authFetchRaw } from '../auth/betterAuth';

export type PdfAssistantMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  // Page of the circled zone the question was about (the image itself is never stored).
  zonePage?: number;
  // Pages of the course cited by the AI (Module 45).
  pages?: number[];
  // General knowledge answer given apart when the course did not contain it.
  outside?: string | null;
  // Set on an error bubble so the student can retry in one tap.
  errorQuestion?: string;
  retryable?: boolean;
};

// Zone circled in the PDF viewer (Module 30): JPEG data URL cropped from the page.
export type PdfZone = { page: number; image: string };

export const buildPdfStudyContext = (document: CampusDocument) =>
  [
    `Titre: ${document.title}`,
    `Matiere: ${document.subject}`,
    `Niveau: ${document.level}`,
    `Enseignant: ${document.teacher}`,
    `Universite: ${document.university}`,
    `Description: ${document.description}`,
    `Resume IA: ${document.aiSummary ?? ''}`,
    `Tags: ${(document.aiTags ?? []).join(', ')}`,
    `Difficulte: ${document.aiDifficulty ?? 'standard'}`,
    `Plan: ${(document.studyPlan ?? []).join(' | ')}`,
    `Quiz: ${(document.quiz ?? []).map((item) => `${item.question} -> ${item.answer}`).join(' | ')}`,
    `Annee: ${document.academicYear}`,
    `Pages: ${document.pageCount}`,
  ].join('\n');

// Raised when the free AI actions of the day are used and no Revision Pass is active.
export class PassRequiredError extends Error {}

export class PdfAssistantError extends Error {
  code?: string;
  retryable: boolean;
  constructor(message: string, options: { code?: string; retryable?: boolean } = {}) {
    super(message);
    this.name = 'PdfAssistantError';
    this.code = options.code;
    this.retryable = options.retryable ?? true;
  }
}

export type PdfAssistantAnswer = {
  answer: string;
  outside: string | null;
  pages: number[];
  freeActionsLeft: number | null;
  passActive: boolean;
};

/** Fallback extraction of `[p. 12]` references when displaying older messages. */
export const extractCitedPages = (text: string): number[] => {
  const pages = new Set<number>();
  for (const match of text.matchAll(/\[p\.\s*(\d{1,4})\]/gi)) {
    const n = Number(match[1]);
    if (Number.isInteger(n) && n >= 1) pages.add(n);
  }
  return Array.from(pages).sort((a, b) => a - b);
};

export const askPdfAssistant = async ({
  document,
  question,
  messages,
  zone,
  page,
}: {
  document: CampusDocument;
  question: string;
  messages: PdfAssistantMessage[];
  zone?: PdfZone;
  page?: number;
}): Promise<PdfAssistantAnswer> => {
  const UNAVAILABLE = "L'assistant est indisponible pour le moment. Réessaie dans un instant.";
  let response: Response;
  try {
    response = await authFetchRaw('/api/ai/pdf-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        action: 'question',
        ...(document.courseId ? { courseId: document.courseId } : { documentId: document.id }),
        ...(page && page >= 1 ? { page } : {}),
        pdfContext: buildPdfStudyContext(document),
        messages: messages
          .filter((m) => !m.errorQuestion)
          .slice(-8)
          .map(({ role, content }) => ({ role, content })),
        ...(zone ? { zone } : {}),
      }),
    });
  } catch {
    throw new PdfAssistantError(UNAVAILABLE, { retryable: true });
  }

  const payload = (await response.json().catch(() => null)) as {
    answer?: string;
    outside?: string | null;
    pages?: unknown;
    code?: string;
    error?: string;
    message?: string;
    freeActionsLeft?: number;
    passActive?: boolean;
  } | null;
  if (response.status === 402) throw new PassRequiredError(payload?.error || payload?.message || UNAVAILABLE);
  if (response.status === 401) {
    throw new PdfAssistantError('Ta session a expiré. Reconnecte-toi pour poser ta question.', { retryable: false });
  }
  if (!response.ok) {
    const msg = payload?.message || payload?.error || UNAVAILABLE;
    const code = payload?.code;
    const retryable = response.status !== 422 && code !== 'PDF_SCAN';
    throw new PdfAssistantError(msg, { code, retryable });
  }
  if (!payload?.answer) throw new PdfAssistantError(UNAVAILABLE, { retryable: true });
  const pages = Array.isArray(payload.pages)
    ? payload.pages.map(Number).filter((n) => Number.isInteger(n) && n >= 1)
    : extractCitedPages(payload.answer);
  return {
    answer: payload.answer,
    outside: typeof payload.outside === 'string' && payload.outside.trim() ? payload.outside.trim() : null,
    pages,
    freeActionsLeft: typeof payload.freeActionsLeft === 'number' ? payload.freeActionsLeft : null,
    passActive: payload.passActive === true,
  };
};
