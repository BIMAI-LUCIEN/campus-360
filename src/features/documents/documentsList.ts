import { prefetchOnce } from '../../lib/prefetchOnce';
import { clearScreenCache, readScreenCache, writeScreenCache } from '../../lib/screenCache';
import { authFetch } from '../auth/betterAuth';

export type StudentDocument = {
  id: string;
  title: string;
  description?: string;
  template_type: string;
  font_family: string;
  line_spacing: number;
  margins: string;
  cover_template: string;
  cover_data: Record<string, any>;
  created_at: string;
  updated_at: string;
};

const DISK_KEY = 'campus360_documents_list';

// Kept in memory for the session and on the phone for the next one: « Créer » opens on it.
let documents: StudentDocument[] | null = null;
// Changes at every sign-out: an answer asked by the previous student is then ignored.
let owner = 0;

export const peekDocuments = () => documents;

export function setDocumentsCache(next: StudentDocument[]): void {
  documents = next;
  void writeScreenCache(DISK_KEY, next);
}

export const readStoredDocuments = async (): Promise<StudentDocument[] | null> => {
  const asked = owner;
  const stored = await readScreenCache<StudentDocument[]>(DISK_KEY);
  return asked === owner && documents === null && Array.isArray(stored) ? stored : null;
};

async function load(): Promise<StudentDocument[]> {
  const asked = owner;
  const res = await authFetch('/api/mobile/documents');
  if (!res.ok) throw new Error('Impossible de récupérer vos documents.');
  const data = await res.json();
  if (asked !== owner) return [];
  setDocumentsCache(data.documents || []);
  return documents!;
}

const request = prefetchOnce(load);
export const loadDocuments = () => request.take();
export const prefetchDocuments = (): void => {
  if (documents === null) request.start();
};

/** Sign-out: nothing of this student stays on the phone for the next one. */
export function forgetDocuments(): void {
  owner += 1;
  documents = null;
  request.drop();
  void clearScreenCache(DISK_KEY);
}
