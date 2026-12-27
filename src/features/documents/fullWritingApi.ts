import { authFetchRaw, authFetchRawAt, mobileApiBaseUrl } from '../auth/betterAuth';

// AI writing of a whole report or thesis: the first part is free once per
// account, the rest is paid in coins and written from what is already there.

export type WritingFailure = { ok: false; code?: string; price?: number; message: string };
export type WritingResult = { ok: true; remainingCredits?: number; unlockedOnly?: boolean; running?: boolean } | WritingFailure;

/** The AI will not write this section until the document is paid. */
export class WritingLockedError extends Error {}

/** Request to the editor's AI assistant (mobile-api); the server's message is the error text. */
export const assistantFetch = async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
  const res = await authFetchRawAt(mobileApiBaseUrl, path, init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (res.ok) return data;
  const message = data.error || `Erreur serveur (${res.status}).`;
  throw data.code === 'WRITING_LOCKED' ? new WritingLockedError(message) : new Error(message);
};

export type WritingProgress = {
  id: string;
  state: 'running' | 'done' | 'partial' | 'failed' | 'interrupted';
  scope: 'first_part' | 'full' | 'chapter';
  total: number;
  done: number;
  /** Paid or offered sections the AI still has to write, without a new payment. */
  owed: { id: string; title: string }[];
};
export type WrittenSection = { id: string; title: string; content_html: string; sort_order: number; is_system: boolean };

export const fetchWriting = (documentId: string) =>
  assistantFetch<{ writing: WritingProgress | null; sections: WrittenSection[]; cover_data?: Record<string, string | boolean> }>(`/api/mobile/documents/${documentId}/writing`);

/** Asks for the writing; the server answers at once and goes on by itself (`running`). */
export const writeDocument = async (input: {
  documentId: string;
  documentType: string;
  scope: 'first_part' | 'full' | 'chapter';
  /** Chapter to write, for a thesis paid chapter by chapter; absent for a relaunch. */
  sectionId?: string;
  messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
  background?: boolean;
}): Promise<WritingResult> => {
  const response = await authFetchRaw('/api/mobile/documents/generate-full', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...input,
      messages: input.messages ?? [],
      generationId: `${input.documentType}-${input.documentId}-${input.scope}-${Date.now()}`,
    }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    remainingCredits?: number;
    unlockedOnly?: boolean;
    background?: boolean;
    code?: string;
    price?: number;
    error?: string;
  };
  if (response.ok) {
    return { ok: true, remainingCredits: data.remainingCredits, unlockedOnly: data.unlockedOnly, running: data.background === true };
  }
  return {
    ok: false,
    code: data.code,
    price: data.price,
    message: data.error || "L'IA n'a pas pu tout rédiger. Réessaie dans un instant.",
  };
};
