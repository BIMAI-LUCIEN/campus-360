import { Platform } from 'react-native';

import type { CampusDocument } from '../../types';
import { authFetchRawAt, filesBaseUrl, getAuthHeaders, mobileApiBaseUrl } from '../auth/betterAuth';
import type { ContributionStatus, PickedPdf } from './contributionsApi';
import { PassRequiredError } from './pdfAssistant';

// Client for « Mes cours » (Module 45): private PDFs of the signed-in student.

export const MAX_COURSE_MB = 20;
export const MAX_COURSE_SCAN_PAGES = 40;
const MAX_SCAN_STEPS = 20;
const UPLOAD_TIMEOUT_MS = 120_000;
const UPDATE_REQUIRED = 'Cette fonction arrive bientôt. Mettez à jour l’application.';

export type CourseProposal = {
  status: ContributionStatus | string;
  reason: string | null;
  documentId: string | null;
};

export type StudentCourse = {
  id: string;
  title: string;
  originalName: string;
  bytes: number;
  pageCount: number;
  /** The AI can read it: null while its text is being prepared, false for a scan. */
  readable: boolean | null;
  proposal: CourseProposal | null;
  createdAt: string;
};

export type CourseSpace = {
  count: number;
  limit: number;
  passActive: boolean;
};

export type CatalogueMatch = {
  id: string;
  title: string;
  exact: boolean;
};

export type CourseImportResult =
  | { course: StudentCourse; created: boolean; duplicate: null }
  | { course: null; created: false; duplicate: CatalogueMatch };

export class CourseLimitClientError extends Error {
  code: 'PASS_REQUIRED' | 'COURSES_FULL';
  space: CourseSpace;
  constructor(message: string, code: 'PASS_REQUIRED' | 'COURSES_FULL', space: CourseSpace) {
    super(message);
    this.name = 'CourseLimitClientError';
    this.code = code;
    this.space = space;
  }
}

const loadDocumentPicker = async () => {
  try {
    return await import('expo-document-picker');
  } catch {
    throw new Error(UPDATE_REQUIRED);
  }
};

/** Picks one PDF from the device; refuses files over 20 Mo before upload. */
export const pickCoursePdf = async (): Promise<PickedPdf | null> => {
  const DocumentPicker = await loadDocumentPicker();
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    multiple: false,
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  if (typeof asset.size === 'number' && asset.size > MAX_COURSE_MB * 1024 * 1024) {
    throw new Error(`Fichier trop volumineux (maximum ${MAX_COURSE_MB} Mo).`);
  }
  return {
    uri: asset.uri,
    name: asset.name || 'cours.pdf',
    size: asset.size,
    webFile: (asset as { file?: Blob }).file,
  };
};

const readError = async (res: Response, fallback: string) => {
  const payload = (await res.json().catch(() => null)) as { error?: string } | null;
  return payload?.error || fallback;
};

export const listMyCourses = async (): Promise<CourseSpace & { courses: StudentCourse[] }> => {
  let res: Response;
  try {
    res = await authFetchRawAt(mobileApiBaseUrl, '/api/mobile/courses');
  } catch {
    throw new Error('Connexion impossible. Vérifie ton réseau et réessaie.');
  }
  if (!res.ok) throw new Error(await readError(res, `Chargement impossible (${res.status}).`));
  return (await res.json()) as CourseSpace & { courses: StudentCourse[] };
};

export const importMyCourse = async (
  file: PickedPdf,
  options: { keep?: boolean; onProgress?: (fraction: number) => void } = {},
): Promise<CourseImportResult> => {
  const headers = await getAuthHeaders();
  const form = new FormData();
  if (Platform.OS === 'web' && file.webFile) {
    form.append('file', file.webFile, file.name);
  } else {
    form.append('file', { uri: file.uri, name: file.name, type: 'application/pdf' } as unknown as Blob);
  }
  if (options.keep) form.append('keep', 'true');

  return new Promise<CourseImportResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${filesBaseUrl}/api/mobile/courses`);
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    Object.entries(headers).forEach(([key, value]) => {
      const lower = key.toLowerCase();
      if (lower !== 'content-type' && lower !== 'cookie') xhr.setRequestHeader(key, value);
    });
    if (Platform.OS === 'web') xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && options.onProgress) {
        options.onProgress(Math.min(1, event.loaded / event.total));
      }
    };
    xhr.onload = () => {
      let payload: any = null;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && payload) {
        options.onProgress?.(1);
        resolve(payload as CourseImportResult);
        return;
      }
      if ((xhr.status === 402 || xhr.status === 409) && (payload?.code === 'PASS_REQUIRED' || payload?.code === 'COURSES_FULL')) {
        reject(
          new CourseLimitClientError(
            payload.error || 'Limite atteinte.',
            payload.code,
            {
              count: Number(payload.count ?? 0),
              limit: Number(payload.limit ?? 3),
              passActive: Boolean(payload.passActive),
            },
          ),
        );
        return;
      }
      reject(new Error(payload?.error || `Envoi impossible (${xhr.status}). Réessaie.`));
    };
    xhr.onerror = () => reject(new Error('Connexion impossible. Vérifie ton réseau et réessaie.'));
    xhr.ontimeout = () => reject(new Error("L'envoi a pris trop de temps. Réessaie avec une meilleure connexion."));
    xhr.send(form);
  });
};

export const renameMyCourse = async (courseId: string, title: string): Promise<StudentCourse> => {
  let res: Response;
  try {
    res = await authFetchRawAt(mobileApiBaseUrl, `/api/mobile/courses/${courseId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
  } catch {
    throw new Error('Connexion impossible. Vérifie ton réseau et réessaie.');
  }
  if (!res.ok) throw new Error(await readError(res, `Modification impossible (${res.status}).`));
  return ((await res.json()) as { course: StudentCourse }).course;
};

export const deleteMyCourse = async (courseId: string): Promise<void> => {
  let res: Response;
  try {
    res = await authFetchRawAt(mobileApiBaseUrl, `/api/mobile/courses/${courseId}`, { method: 'DELETE' });
  } catch {
    throw new Error('Connexion impossible. Vérifie ton réseau et réessaie.');
  }
  if (!res.ok && res.status !== 404) throw new Error(await readError(res, `Suppression impossible (${res.status}).`));
};

export const getCourseFileUrl = async (courseId: string): Promise<{ url: string; expiresAt?: string }> => {
  let res: Response;
  try {
    res = await authFetchRawAt(filesBaseUrl, `/api/mobile/courses/${courseId}/file`);
  } catch {
    throw new Error('Connexion impossible. Vérifie ton réseau et réessaie.');
  }
  if (!res.ok) throw new Error(await readError(res, `Ouverture impossible (${res.status}).`));
  return (await res.json()) as { url: string; expiresAt?: string };
};

export const proposeMyCourse = async (courseId: string, rightsDeclared: boolean): Promise<StudentCourse> => {
  let res: Response;
  try {
    res = await authFetchRawAt(mobileApiBaseUrl, `/api/mobile/courses/${courseId}/propose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rightsDeclared }),
    });
  } catch {
    throw new Error('Connexion impossible. Vérifie ton réseau et réessaie.');
  }
  if (!res.ok) throw new Error(await readError(res, `Proposition impossible (${res.status}).`));
  return ((await res.json()) as { course: StudentCourse }).course;
};

export type CourseScanProgress = { done: number; total: number };
export type CourseScanResponse = {
  course: StudentCourse;
  scan: { status: 'ready'; alreadyReady?: boolean; readable: number; unreadable: number[]; pageCount: number };
};

/**
 * Decision E1: OCRs a private scanned course once via vision (Pass Révision, <= 40 pages).
 * Loops on HTTP 202 progress updates until ready.
 */
export const scanMyCourse = async (
  courseId: string,
  onProgress?: (progress: CourseScanProgress) => void,
): Promise<CourseScanResponse> => {
  for (let step = 0; step < MAX_SCAN_STEPS; step += 1) {
    let res: Response;
    try {
      res = await authFetchRawAt(mobileApiBaseUrl, `/api/mobile/courses/${courseId}/scan`, { method: 'POST' });
    } catch {
      throw new Error('Connexion impossible. Vérifie ton réseau et réessaie.');
    }
    const payload = (await res.json().catch(() => null)) as
      | (CourseScanResponse & { error?: string; code?: string; progress?: CourseScanProgress })
      | null;

    if (res.status === 202 && payload?.progress) {
      onProgress?.(payload.progress);
      continue;
    }
    if (res.status === 402) {
      throw new PassRequiredError(
        payload?.error ||
          `La lecture IA des cours scannés (jusqu'à ${MAX_COURSE_SCAN_PAGES} pages) est incluse dans le Pass Révision.`,
      );
    }
    if (!res.ok || !payload?.course) {
      throw new Error(payload?.error || `Lecture du scan impossible (${res.status}).`);
    }
    return payload;
  }
  throw new Error('La lecture du scan continue : appuie à nouveau sur Lire le scan pour finir les dernières pages.');
};

export const formatCourseBytes = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`;

/** Adapts a private course so SimplePdfReaderModal opens it with the exact same tools as a catalogue PDF. */
export const courseToCampusDocument = (course: StudentCourse): CampusDocument => ({
  id: `course:${course.id}`,
  courseId: course.id,
  title: course.title,
  description: '',
  university: 'Mes cours',
  faculty: 'Espace privé',
  subject: 'Cours privé',
  teacher: '',
  level: `${course.pageCount || 1} page${course.pageCount > 1 ? 's' : ''}`,
  academicYear: '',
  price: 0,
  pageCount: course.pageCount,
  filePath: '',
  fileSize: formatCourseBytes(course.bytes),
  previewPages: course.pageCount,
  rating: 0,
  sales: 0,
  downloads: 0,
  uploaderName: 'Moi',
  status: 'published',
  kind: 'cours',
  alwaysFree: true,
  commissionRate: 0,
  createdAt: course.createdAt,
});
