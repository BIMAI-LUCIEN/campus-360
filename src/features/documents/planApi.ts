import { authFetchRaw } from '../auth/betterAuth';
import type { DocumentField, OutlineKind } from './documentOutlines';
import type { WritingProgress } from './fullWritingApi';

// The detailed plan of a report or thesis (/api/mobile/documents/:id/plan): proposed for
// free, corrected by the student, then validated. The sections only move at the validation.

export type PlanQuestion = { id: string; question: string; hint?: string };
export type PlanSubpart = {
  id: string;
  title: string;
  pages: number;
  questions?: PlanQuestion[];
  answers?: Record<string, string>;
  /** « Continuer sans » : the part will be shorter. */
  accepted?: boolean;
};
export type PlanPart = {
  id: string;
  sectionId: string | null;
  title: string;
  kind: 'front' | 'introduction' | 'chapter' | 'conclusion' | 'back';
  /** Asked by the school: cannot be removed. */
  locked: boolean;
  written: boolean;
  pages: number;
  subparts: PlanSubpart[];
};
export type DocumentPlan = {
  source: 'ai' | 'field';
  draft: boolean;
  parts: PlanPart[];
  pages: number;
  /** Sub-parts whose questions wait for an answer. */
  waiting: number;
  /** Why it cannot be validated yet. */
  error: string | null;
};
export type PlanView = {
  kind: OutlineKind;
  field: DocumentField | null;
  customField: string | null;
  targetPages: number;
  limits: { min: number; suggested: number; max: number };
  validatedAt: string | null;
  writing: WritingProgress | null;
  price: number;
  paid: boolean;
  plan: DocumentPlan | null;
};

export type ChatMessage = { role: 'user' | 'assistant'; content: string };
export type WrittenChange = { title: string; change: 'renamed' | 'removed'; to?: string };

export class WrittenChangesError extends Error {
  constructor(message: string, readonly changes: WrittenChange[]) {
    super(message);
  }
}

const request = async <T>(documentId: string, method: 'GET' | 'PUT' | 'POST', body?: unknown): Promise<T> => {
  let response: Response;
  try {
    response = await authFetchRaw(`/api/mobile/documents/${documentId}/plan`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  } catch (error) {
    // fetch() rejects with an English TypeError when the network is down.
    throw error instanceof TypeError ? new Error('Connexion impossible. Vérifie ton réseau et réessaie.') : error;
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string; code?: string; changes?: WrittenChange[] }) | null;
  if (response.ok && data) return data;
  const message = data?.error || `Erreur serveur (${response.status}).`;
  if (data?.code === 'WRITTEN_CHANGES') throw new WrittenChangesError(message, data.changes ?? []);
  throw new Error(message);
};

export const fetchPlan = (documentId: string) => request<PlanView>(documentId, 'GET');

/** `notice`: the AI did not answer, this is the usual plan of the field. */
export const proposePlan = (
  documentId: string,
  input: { messages?: ChatMessage[]; targetPages?: number; another?: boolean; withoutAi?: boolean } = {},
) => request<PlanView & { notice?: string }>(documentId, 'POST', { action: 'propose', ...input });

/** Saves the corrections. `restored`: locked parts put back; `merged`: titles used twice. */
export const savePlan = (documentId: string, parts: PlanPart[]) =>
  request<PlanView & { restored: string[]; merged: string[] }>(documentId, 'PUT', {
    parts: parts.map(({ id, title, pages, subparts }) => ({
      id,
      title,
      pages,
      subparts: subparts.map((s) => ({ id: s.id, title: s.title, pages: s.pages })),
    })),
  });

/** Looks for the sub-parts without enough information (free). */
export const checkPlan = (documentId: string) => request<PlanView>(documentId, 'POST', { action: 'check' });

export const answerPlan = (
  documentId: string,
  reply: { subpartId: string; answers?: Record<string, string>; accepted?: boolean; pages?: number },
) => request<PlanView>(documentId, 'POST', { action: 'answer', ...reply });

/** `keep`: the written parts go back into the plan; `accept`: the student agreed to change them. */
export const validatePlan = (documentId: string, choice: { keep?: boolean; accept?: boolean } = {}) =>
  request<PlanView>(documentId, 'POST', { action: 'validate', ...choice });
