import { authFetchRaw } from '../auth/betterAuth';
import { PassRequiredError } from './pdfAssistant';

export type StudyKind = 'summary' | 'plan' | 'quiz';

export type StudyQuizQuestion = {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  /** Page of the course this question comes from, when available. */
  page?: number;
};

export type StudyProgress = { done: number; total: number };

export type StudyResponse = {
  summary?: string;
  plan?: string[];
  quiz?: StudyQuizQuestion[];
  /** Already written for this PDF: no AI action was counted. */
  stored?: boolean;
  freeActionsLeft?: number;
  passActive?: boolean;
};

export type StudyStatus = {
  summary: string | null;
  plan: string[] | null;
  pageCount: number;
  long: boolean;
  state: 'reading' | 'ready' | 'scan' | 'failed' | string;
  problem: string | null;
  /** True for a private scan course <= 40 pages eligible for Pass OCR (Decision E1). */
  canScanWithPass?: boolean;
  maxScanPages?: number;
};

export class PdfStudyError extends Error {
  code?: string;
  retryable: boolean;
  constructor(message: string, options: { code?: string; retryable?: boolean } = {}) {
    super(message);
    this.name = 'PdfStudyError';
    this.code = options.code;
    this.retryable = options.retryable ?? true;
  }
}

const UNAVAILABLE = "L'IA n'a pas pu préparer ce contenu. Réessaie dans un instant.";
const MAX_PROGRESS_STEPS = 16;

type PdfTarget = { documentId?: string; courseId?: string };

const targetQuery = ({ documentId, courseId }: PdfTarget) =>
  courseId ? `courseId=${encodeURIComponent(courseId)}` : `documentId=${encodeURIComponent(documentId ?? '')}`;

/** Free check: already stored summary/plan, whether the course is long, and if the AI can read it. */
export const fetchPdfStudyStatus = async (target: PdfTarget): Promise<StudyStatus | null> => {
  try {
    const response = await authFetchRaw(`/api/ai/pdf-study?${targetQuery(target)}`);
    if (!response.ok) return null;
    const payload = (await response.json().catch(() => null)) as StudyStatus | null;
    return payload;
  } catch {
    return null;
  }
};

/** Summary, revision plan or a new quiz, written by the AI from the whole PDF's text. */
export const generatePdfStudy = async ({
  documentId,
  courseId,
  kind,
  avoid = [],
  onProgress,
}: {
  documentId?: string;
  courseId?: string;
  kind: StudyKind;
  avoid?: string[];
  onProgress?: (progress: StudyProgress) => void;
}): Promise<StudyResponse> => {
  const body = JSON.stringify({
    ...(courseId ? { courseId } : { documentId }),
    kind,
    avoid: avoid.slice(-40),
  });

  for (let step = 0; step < MAX_PROGRESS_STEPS; step += 1) {
    let response: Response;
    try {
      response = await authFetchRaw('/api/ai/pdf-study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
    } catch {
      throw new PdfStudyError(UNAVAILABLE, { retryable: true });
    }
    const payload = (await response.json().catch(() => null)) as
      | (StudyResponse & { error?: string; code?: string; progress?: StudyProgress })
      | null;

    if (response.status === 202 && payload?.progress) {
      onProgress?.(payload.progress);
      continue;
    }
    if (response.status === 402) throw new PassRequiredError(payload?.error || UNAVAILABLE);
    if (response.status === 401) throw new PdfStudyError('Ta session a expiré. Reconnecte-toi.', { retryable: false });
    if (!response.ok || !payload) {
      const code = payload?.code;
      const retryable = response.status !== 422 && code !== 'PDF_SCAN';
      throw new PdfStudyError(payload?.error || UNAVAILABLE, { code, retryable });
    }
    return payload;
  }

  throw new PdfStudyError("La préparation du cours prend plus de temps que prévu. Appuie sur Réessayer pour continuer là où l'IA s'est arrêtée.", {
    retryable: true,
  });
};
