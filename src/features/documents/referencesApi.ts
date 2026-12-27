import { authFetchRaw } from '../auth/betterAuth';
import type { CitationStyle, Reference } from './citationStyle';

// The works of a report or thesis (/api/mobile/documents/:id/references). Every answer
// carries the whole list.

export type DocumentReference = Reference & {
  origin: 'source' | 'crossref' | 'manual';
  file_id: string | null;
  hasAbstract: boolean;
  cited: boolean;
  /** « auteur », « année », « éditeur ou revue »; empty once checked. */
  missing: string[];
};
export type ReferencesView = {
  /** Null on a document started before citations: nothing changes in it. */
  style: CitationStyle | null;
  /** Reference sources not read yet. */
  pending: number;
  /** Section of a bibliography typed by the student. */
  ownBibliography: string | null;
  references: DocumentReference[];
};
export type WorkFields = Pick<Reference, 'authors' | 'year' | 'title' | 'container' | 'publisher' | 'doi' | 'url'>;
export type FoundWork = WorkFields & { hasAbstract: boolean; added: boolean };

const request = async <T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
  let response: Response;
  try {
    response = await authFetchRaw(path, { method: init.method, ...(init.body ? { body: JSON.stringify(init.body) } : {}) });
  } catch (error) {
    throw error instanceof TypeError ? new Error('Connexion impossible. Vérifie ton réseau et réessaie.') : error;
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || `Erreur serveur (${response.status}).`);
  return data;
};
const pathOf = (documentId: string) => `/api/mobile/documents/${documentId}/references`;
const act = <T = unknown>(documentId: string, body: Record<string, unknown>) => request<ReferencesView & T>(pathOf(documentId), { method: 'POST', body });

export const fetchReferences = (documentId: string) => request<ReferencesView>(pathOf(documentId));
export const searchReferences = async (documentId: string, words: string): Promise<FoundWork[]> =>
  (await request<{ works: FoundWork[] }>(`${pathOf(documentId)}/search?q=${encodeURIComponent(words)}`)).works;
/** Reads the title, authors and year of the reference sources (AI). */
export const readReferences = (documentId: string) => act<{ read: number; failed: number }>(documentId, { action: 'read' });
export const addReferenceByDoi = (documentId: string, doi: string) => act<{ id: string; added: boolean }>(documentId, { action: 'add-doi', doi });
export const addReference = (documentId: string, work: WorkFields) => act<{ id: string; added: boolean }>(documentId, { action: 'add', work });
export const setReferenceStyle = (documentId: string, style: CitationStyle) => act(documentId, { action: 'style', style });
export const switchToAutoBibliography = (documentId: string) => act<{ section: { sectionId: string; html: string } }>(documentId, { action: 'auto-bibliography' });
export const changeReference = (documentId: string, id: string, input: { changes?: Partial<WorkFields>; verified?: boolean }) =>
  request<ReferencesView>(pathOf(documentId), { method: 'PATCH', body: { id, ...input } });
export const removeReference = (documentId: string, id: string) =>
  request<ReferencesView>(`${pathOf(documentId)}?reference=${encodeURIComponent(id)}`, { method: 'DELETE' });

/** Text of each citation of a section, by its class, to refresh them under the caret. */
export const citationLabels = (html: string): Record<string, string> =>
  Object.fromEntries(Array.from(html.matchAll(/<cite\b[^>]*\bclass="([^"]*\bdoc-cite\b[^"]*)"[^>]*>([\s\S]*?)<\/cite>/gi), (m) => [m[1], m[2]]));
