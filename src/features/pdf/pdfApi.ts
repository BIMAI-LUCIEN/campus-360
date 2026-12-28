import { readScreenCache, writeScreenCache } from '../../lib/screenCache';
import type { CampusDocument, CampusPdfPack } from '../../types';
import { isSupabaseConfigured, publicEnv } from '../../config/env';
import { authFetch, getStudentAccount } from '../auth/betterAuth';

type SupabaseDocumentRow = {
  id: string;
  title: string;
  description: string;
  university: string;
  faculty: string;
  subject: string;
  teacher: string | null;
  level: string;
  academic_year: string;
  price_coins: number;
  page_count: number;
  file_path: string;
  preview_path: string | null;
  file_size: string | null;
  kind?: string | null;
  always_free?: boolean | null;
  status: CampusDocument['status'];
  commission_rate: number;
  rating: number;
  sales_count: number;
  downloads_count: number;
  ai_summary?: string | null;
  ai_tags?: string[] | null;
  ai_difficulty?: string | null;
  suggested_price_coins?: number | null;
  quality_score?: number | null;
  ai_study_plan?: string[] | null;
  ai_quiz?: Array<{ question: string; answer: string }> | null;
  created_at: string;
};

type SupabasePackRow = {
  id: string;
  title: string;
  description: string;
  university: string | null;
  faculty: string | null;
  level: string | null;
  semester: string | null;
  pack_type: CampusPdfPack['packType'] | null;
  price_coins: number;
  original_price_coins: number | null;
  discount_percent: number | null;
  status: CampusPdfPack['status'];
  sales_count: number;
  revenue_coins: number;
  ai_summary: string | null;
  ai_confidence: number | null;
  created_at: string;
};

type SupabasePackItemRow = {
  pack_id: string;
  document_id: string;
  sort_order: number | null;
};

export type CreatePdfDocumentInput = {
  title: string;
  description: string;
  university: string;
  faculty: string;
  subject: string;
  teacher?: string;
  level: string;
  academicYear: string;
  price: number;
  pageCount: number;
  filePath: string;
  previewPath?: string;
  fileSize?: string;
  status: CampusDocument['status'];
  commissionRate: number;
};

export type PdfAnalyticsEventType =
  | 'catalog_view'
  | 'search'
  | 'preview_open'
  | 'purchase_start'
  | 'purchase_success'
  | 'purchase_failed'
  | 'reader_open'
  | 'assistant_question'
  | 'free_pdf_claim';

type PdfAnalyticsInput = {
  eventType: PdfAnalyticsEventType;
  documentId?: string;
  metadata?: Record<string, unknown>;
  accessToken?: string;
};

const getBaseUrl = () => publicEnv.supabaseUrl.replace(/\/$/, '');
let memoryAnalyticsSessionId = '';

const getStorage = () => {
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
  } catch {
    return null;
  }
};

const getAnalyticsSessionId = () => {
  const key = 'campus-360.analytics-session';
  const storage = getStorage();
  const existing = storage?.getItem(key) ?? memoryAnalyticsSessionId;
  if (existing) return existing;

  const next = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  memoryAnalyticsSessionId = next;
  storage?.setItem(key, next);
  return next;
};

const isSupabaseJwt = (token?: string) =>
  Boolean(token && token !== 'better-auth' && token.split('.').length === 3);

const getHeaders = (accessToken?: string) => {
  const token = isSupabaseJwt(accessToken) ? accessToken : publicEnv.supabaseAnonKey;
  return {
    apikey: publicEnv.supabaseAnonKey,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
};

const assertConfigured = () => {
  if (!isSupabaseConfigured()) {
    throw new Error('Service PDF indisponible.');
  }
};

const mapDocumentRow = (row: SupabaseDocumentRow): CampusDocument => ({
  id: row.id,
  title: row.title,
  description: row.description,
  university: row.university,
  faculty: row.faculty,
  subject: row.subject,
  teacher: row.teacher ?? 'Non renseigne',
  level: row.level,
  academicYear: row.academic_year,
  // Reading every PDF is free (modèle v2): only the AI on a PDF is limited.
  price: 0,
  pageCount: row.page_count,
  fileSize: row.file_size ?? 'PDF',
  filePath: row.file_path,
  previewPath: row.preview_path ?? undefined,
  previewPages: row.preview_path ? 1 : 0,
  rating: Number(row.rating ?? 0),
  sales: row.sales_count,
  downloads: row.downloads_count,
  uploaderName: 'Campus 360',
  status: row.status,
  kind: (row.kind as any) || undefined,
  alwaysFree: true,
  commissionRate: row.commission_rate,
  createdAt: new Date(row.created_at).toLocaleDateString('fr-FR'),
  aiSummary: row.ai_summary ?? undefined,
  aiTags: row.ai_tags ?? undefined,
  aiDifficulty: row.ai_difficulty ?? undefined,
  suggestedPrice: row.suggested_price_coins ?? undefined,
  qualityScore: row.quality_score ?? undefined,
  studyPlan: row.ai_study_plan ?? undefined,
  quiz: row.ai_quiz ?? undefined,
});

const mapPackRow = (
  row: SupabasePackRow,
  documentIds: string[],
  documents: CampusDocument[],
): CampusPdfPack => {
  const includedDocuments = documents.filter((document) => documentIds.includes(document.id));
  const originalPrice =
    row.original_price_coins ??
    includedDocuments.reduce((sum, document) => sum + document.price, 0);
  const pageCount = includedDocuments.reduce((sum, document) => sum + document.pageCount, 0);

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    university: row.university ?? 'Multi-etablissements',
    faculty: row.faculty ?? 'Transversal',
    level: row.level ?? 'Tous niveaux',
    semester: row.semester ?? 'Libre',
    packType: row.pack_type ?? 'transversal',
    price: row.price_coins,
    originalPrice,
    discountPercent:
      row.discount_percent ?? (originalPrice > 0 ? Math.max(0, Math.round(100 - (row.price_coins / originalPrice) * 100)) : 0),
    documentIds,
    documentCount: documentIds.length,
    pageCount,
    status: row.status,
    sales: row.sales_count,
    revenue: row.revenue_coins,
    aiSummary: row.ai_summary ?? undefined,
    aiConfidence: row.ai_confidence ?? undefined,
    createdAt: new Date(row.created_at).toLocaleDateString('fr-FR'),
  };
};

const handleResponse = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Request failed with status ${response.status}`);
  }

  return response.json() as Promise<T>;
};

// Explicit columns: the duplicate-detection fields (file_sha256, minhash,
// embedding, contributor_id) must not reach the app.
const CATALOGUE_COLUMNS = [
  'id', 'title', 'description', 'university', 'faculty', 'subject', 'teacher', 'level', 'academic_year',
  'price_coins', 'page_count', 'file_path', 'preview_path', 'file_size', 'kind', 'always_free', 'status',
  'commission_rate', 'rating', 'sales_count', 'downloads_count', 'ai_summary', 'ai_tags', 'ai_difficulty',
  'suggested_price_coins', 'quality_score', 'ai_study_plan', 'ai_quiz', 'created_at',
].join(',');

const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
const CATALOG_DISK_KEY = 'campus360_pdf_catalog';
let catalogCache: { at: number; documents: CampusDocument[]; packs: CampusPdfPack[] } | null = null;
let catalogInFlight: Promise<{ documents: CampusDocument[]; packs: CampusPdfPack[] }> | null = null;

/** Catalogue of the last visit, shown while the server answers. Null once the server has answered. */
export const readStoredPdfCatalog = async (): Promise<{ documents: CampusDocument[]; packs: CampusPdfPack[] } | null> => {
  const stored = await readScreenCache<{ documents: CampusDocument[]; packs: CampusPdfPack[] }>(CATALOG_DISK_KEY);
  return !catalogCache && Array.isArray(stored?.documents) && Array.isArray(stored?.packs) ? stored : null;
};

/**
 * Fetches documents, packs and pack items in parallel (single round-trip instead of
 * waiting for documents before requesting packs) with a short in-memory TTL cache.
 */
export const listPublishedPdfCatalog = async (options?: {
  force?: boolean;
}): Promise<{ documents: CampusDocument[]; packs: CampusPdfPack[] }> => {
  if (!isSupabaseConfigured()) {
    throw new Error('Catalogue indisponible pour le moment.');
  }
  if (!options?.force && catalogCache && Date.now() - catalogCache.at < CATALOG_CACHE_TTL_MS) {
    return { documents: catalogCache.documents, packs: catalogCache.packs };
  }
  if (catalogInFlight) return catalogInFlight;

  const request = (async () => {
    const base = getBaseUrl();
    const headers = getHeaders();
    const [docsRes, packsRes, itemsRes] = await Promise.all([
      fetch(`${base}/rest/v1/documents?select=${CATALOGUE_COLUMNS}&order=created_at.desc`, { headers }),
      fetch(`${base}/rest/v1/pdf_packs?status=eq.published&select=*&order=created_at.desc`, { headers }).catch(() => null),
      fetch(`${base}/rest/v1/pdf_pack_items?select=pack_id,document_id,sort_order`, { headers }).catch(() => null),
    ]).catch(() => {
      throw new Error('Catalogue indisponible pour le moment. Vérifie ta connexion et réessaie.');
    });

    if (!docsRes.ok) {
      throw new Error('Catalogue indisponible pour le moment.');
    }

    const [docRows, packRows, itemRows] = await Promise.all([
      docsRes.json() as Promise<SupabaseDocumentRow[]>,
      packsRes && packsRes.ok ? (packsRes.json() as Promise<SupabasePackRow[]>).catch(() => []) : Promise.resolve([]),
      itemsRes && itemsRes.ok ? (itemsRes.json() as Promise<SupabasePackItemRow[]>).catch(() => []) : Promise.resolve([]),
    ]);

    const documents = Array.isArray(docRows) ? docRows.map(mapDocumentRow) : [];
    const safePacks = Array.isArray(packRows) ? packRows : [];
    const safeItems = Array.isArray(itemRows) ? itemRows : [];
    const remotePacks = safePacks.map((pack) => {
      const documentIds = safeItems
        .filter((item) => item.pack_id === pack.id)
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        .map((item) => item.document_id);
      return mapPackRow(pack, documentIds, documents);
    });
    const packs = remotePacks.length ? remotePacks : buildSuggestedPacks(documents);
    catalogCache = { at: Date.now(), documents, packs };
    void writeScreenCache(CATALOG_DISK_KEY, { documents, packs });
    return { documents, packs };
  })();

  catalogInFlight = request;
  try {
    return await request;
  } finally {
    catalogInFlight = null;
  }
};

export const listPublishedPdfDocuments = async (): Promise<CampusDocument[]> => {
  if (!isSupabaseConfigured()) {
    throw new Error('Catalogue indisponible pour le moment.');
  }
  let response: Response;
  try {
    response = await fetch(`${getBaseUrl()}/rest/v1/documents?select=${CATALOGUE_COLUMNS}&order=created_at.desc`, {
      headers: getHeaders(),
    });
  } catch {
    throw new Error('Catalogue indisponible pour le moment. Vérifie ta connexion et réessaie.');
  }
  if (!response.ok) {
    throw new Error('Catalogue indisponible pour le moment.');
  }
  const rows = (await response.json()) as SupabaseDocumentRow[];
  return Array.isArray(rows) ? rows.map(mapDocumentRow) : [];
};

export const listPublishedPdfPacks = async (documents: CampusDocument[]): Promise<CampusPdfPack[]> => {
  if (!isSupabaseConfigured()) {
    return [];
  }

  const [packRows, itemRows] = await Promise.all([
    handleResponse<SupabasePackRow[]>(
      await fetch(`${getBaseUrl()}/rest/v1/pdf_packs?status=eq.published&select=*&order=created_at.desc`, {
        headers: getHeaders(),
      }),
    ).catch(() => []),
    handleResponse<SupabasePackItemRow[]>(
      await fetch(`${getBaseUrl()}/rest/v1/pdf_pack_items?select=pack_id,document_id,sort_order`, {
        headers: getHeaders(),
      }),
    ).catch(() => []),
  ]);

  return packRows.map((pack) => {
    const documentIds = itemRows
      .filter((item) => item.pack_id === pack.id)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((item) => item.document_id);
    return mapPackRow(pack, documentIds, documents);
  });
};

export const buildSuggestedPacks = (documents: CampusDocument[]): CampusPdfPack[] => {
  const published = documents.filter((document) => document.status !== 'archived');
  const groups = new Map<string, CampusDocument[]>();

  for (const document of published) {
    const key = [document.university, document.faculty, document.level, document.subject].join('|');
    groups.set(key, [...(groups.get(key) ?? []), document]);
  }

  return Array.from(groups.entries())
    .filter(([, items]) => items.length >= 2)
    .slice(0, 6)
    .map(([key, items], index) => {
      const [university, faculty, level, subject] = key.split('|');
      const originalPrice = items.reduce((sum, document) => sum + document.price, 0);
      const price = Math.max(100, Math.round(originalPrice * 0.82 / 50) * 50);
      const pageCount = items.reduce((sum, document) => sum + document.pageCount, 0);
      return {
        id: `local-pack-${index}-${key}`,
        title: `Pack ${subject} - ${level}`,
        description: `Parcours de revision avec ${items.length} PDF classes pour avancer plus vite.`,
        university,
        faculty,
        level,
        semester: 'Semestre à confirmer',
        packType: 'course_bundle',
        price,
        originalPrice,
        discountPercent: originalPrice > 0 ? Math.max(0, Math.round(100 - (price / originalPrice) * 100)) : 0,
        documentIds: items.map((document) => document.id),
        documentCount: items.length,
        pageCount,
        status: 'published',
        sales: items.reduce((sum, document) => sum + document.sales, 0),
        revenue: 0,
        aiSummary: `Pack suggéré automatiquement à partir des PDF ${subject}.`,
        aiConfidence: 72,
        createdAt: new Date().toLocaleDateString('fr-FR'),
      } satisfies CampusPdfPack;
    });
};

export const recordPdfAnalyticsEvent = async ({
  eventType,
  documentId,
  metadata,
  accessToken,
}: PdfAnalyticsInput): Promise<void> => {
  if (!isSupabaseConfigured()) return;

  try {
    if (accessToken) {
      await authFetch('/api/mobile/events', {
        method: 'POST',
        body: JSON.stringify({
          eventType,
          documentId,
          metadata: metadata ?? {},
          sessionId: getAnalyticsSessionId(),
        }),
      });
    } else {
      await fetch(`${getBaseUrl()}/rest/v1/rpc/record_document_event`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          event_type: eventType,
          target_document_id: documentId ?? null,
          event_metadata: metadata ?? {},
          analytics_session_id: getAnalyticsSessionId(),
        }),
      });
    }
  } catch {
    // Analytics must never block reading, previewing or buying PDFs.
  }
};

export const listPurchasedPdfIds = async (): Promise<string[]> =>
  (await getStudentAccount()).purchasedDocumentIds;

export const listPurchasedPackIds = async (): Promise<string[]> =>
  (await getStudentAccount()).purchasedPackIds;

export const createPdfDocument = async (
  input: CreatePdfDocumentInput,
  accessToken: string,
): Promise<CampusDocument> => {
  assertConfigured();

  const url = `${getBaseUrl()}/rest/v1/documents?select=${CATALOGUE_COLUMNS}`;
  const rows = await handleResponse<SupabaseDocumentRow[]>(
    await fetch(url, {
      method: 'POST',
      headers: {
        ...getHeaders(accessToken),
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        title: input.title,
        description: input.description,
        university: input.university,
        faculty: input.faculty,
        subject: input.subject,
        teacher: input.teacher ?? null,
        level: input.level,
        academic_year: input.academicYear,
        price_coins: input.price,
        page_count: input.pageCount,
        file_path: input.filePath,
        preview_path: input.previewPath ?? null,
        file_size: input.fileSize ?? null,
        status: input.status,
        commission_rate: input.commissionRate,
      }),
    }),
  );

  return mapDocumentRow(rows[0]);
};

export const createSignedPdfUrl = async (
  bucket: 'documents' | 'document-previews',
  path: string,
  accessToken?: string,
  expiresInSeconds = 900,
): Promise<string> => {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  assertConfigured();

  if (bucket === 'documents' || bucket === 'document-previews') {
    try {
      const payload = await handleResponse<{ url: string }>(
        await authFetch('/api/mobile/pdf/signed-url', {
          method: 'POST',
          body: JSON.stringify({ bucket, path, expiresIn: expiresInSeconds }),
        }),
      );
      if (payload?.url) return payload.url;
    } catch (err) {
      console.warn('[pdfApi] authFetch signed-url failed, attempting direct production API call:', err);
      try {
        const prodApiUrl = `${publicEnv.authUrl.replace(/\/$/, '')}/api/mobile/pdf/signed-url`;
        const res = await fetch(prodApiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bucket, path, expiresIn: expiresInSeconds }),
        });
        if (res.ok) {
          const payload = (await res.json()) as { url: string };
          if (payload?.url) return payload.url;
        }
      } catch (prodErr) {
        console.warn('[pdfApi] Production API signed-url fallback failed:', prodErr);
      }
    }
  }

  const cleanPath = path.replace(/^\/+/, '').replace(/^documents\//, '');
  const url = `${getBaseUrl()}/storage/v1/object/sign/${bucket}/${cleanPath}`;
  const response = await handleResponse<{ signedURL: string }>(
    await fetch(url, {
      method: 'POST',
      headers: getHeaders(accessToken),
      body: JSON.stringify({ expiresIn: expiresInSeconds }),
    }),
  );

  return `${getBaseUrl()}/storage/v1${response.signedURL}`;
};

export const uploadPdfBlob = async (
  bucket: 'documents' | 'document-previews',
  path: string,
  file: Blob,
  accessToken: string,
): Promise<string> => {
  assertConfigured();

  const url = `${getBaseUrl()}/storage/v1/object/${bucket}/${path}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      apikey: publicEnv.supabaseAnonKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/pdf',
      'x-upsert': 'true',
    },
    body: file,
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Upload failed with status ${response.status}`);
  }

  return path;
};
