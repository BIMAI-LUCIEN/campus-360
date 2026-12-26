import { ExtractionError, extractSource, type ExtractedSource } from './source-extraction';

// Text of a PDF (catalogue or « Mes cours »), read once and stored page by page
// (Module 45). The database and the download are given by the caller, so the whole
// chain is tested on a throwaway Postgres without network.

export type PdfTextDb = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };

/** One PDF: its owner row, and where its file is now. */
export type PdfRef = { documentId?: string; courseId?: string; sourcePath: string };

export type PdfTextStatus = 'reading' | 'ready' | 'scan' | 'failed';
export type PdfTextError = 'protected' | 'damaged' | 'download';
export type PdfText = {
  id: string;
  status: PdfTextStatus;
  method: 'text' | 'image';
  pageCount: number;
  pagesRead: number;
  error: PdfTextError | null;
};
export type PdfPage = { page: number; text: string; readable: boolean };

// The longest PDF of the catalogue has 527 pages (document sources stay at 200).
export const MAX_READ_PAGES = 600;
/** A reading older than this was cut (restart, crash): another request takes it over. */
export const READING_TIMEOUT_MINUTES = 10;
// Under this average, the "text" is only a stamp such as « Scanned by CamScanner ».
const MIN_CHARS_PER_PAGE = 25;
// tsvector refuses very long texts; a real page has a few thousand characters.
const MAX_PAGE_CHARS = 60_000;

const COLUMNS = 'id, source_path, status, method, page_count, pages_read, error';

const owner = (ref: PdfRef): ['document_id' | 'course_id', string] => {
  if (ref.documentId && !ref.courseId) return ['document_id', ref.documentId];
  if (ref.courseId && !ref.documentId) return ['course_id', ref.courseId];
  throw new Error('A PDF text belongs to the catalogue or to a course.');
};

const toText = (row: any): PdfText => ({
  id: String(row.id),
  status: row.status,
  method: row.method,
  pageCount: Number(row.page_count),
  pagesRead: Number(row.pages_read),
  error: row.error ?? null,
});

const isScan = (pages: { text: string }[]) =>
  pages.reduce((sum, p) => sum + p.text.replace(/\s/g, '').length, 0) < MIN_CHARS_PER_PAGE * pages.length;

/** What is stored for this exact file, without reading anything. */
export const findPdfText = async (db: PdfTextDb, ref: PdfRef): Promise<PdfText | null> => {
  const [column, id] = owner(ref);
  const { rows } = await db.query(
    `select ${COLUMNS} from public.app_pdf_texts where ${column} = $1 and source_path = $2`,
    [id, ref.sourcePath],
  );
  return rows[0] ? toText(rows[0]) : null;
};

/** Takes the reading for this process, or null when the text is there or being read elsewhere. */
const claim = async (db: PdfTextDb, ref: PdfRef): Promise<string | null> => {
  const [column, id] = owner(ref);
  // The admin replaced the file: the old text, its pages and its summaries go together.
  await db.query(`delete from public.app_pdf_texts where ${column} = $1 and source_path <> $2`, [id, ref.sourcePath]);
  const { rows } = await db.query(
    `insert into public.app_pdf_texts as t (${column}, source_path) values ($1, $2)
     on conflict (${column}) where ${column} is not null do update
        set status = 'reading', error = null, started_at = now(), updated_at = now()
      where (t.status = 'failed' and t.error = 'download')
         or (t.status = 'reading' and t.method = 'text' and t.started_at < now() - make_interval(mins => ${READING_TIMEOUT_MINUTES}))
     returning id`,
    [id, ref.sourcePath],
  );
  return rows[0] ? String(rows[0].id) : null;
};

const finish = (db: PdfTextDb, textId: string, status: PdfTextStatus, error: PdfTextError | null, pageCount = 0) =>
  db.query(
    `update public.app_pdf_texts set status = $2, error = $3, page_count = $4, updated_at = now() where id = $1`,
    [textId, status, error, pageCount],
  );

const storePages = (db: PdfTextDb, textId: string, pages: { page: number; text: string }[], pageCount: number) => {
  // Postgres refuses the NUL character, which some PDFs contain.
  const texts = pages.map((p) => p.text.replace(/\u0000/g, '').slice(0, MAX_PAGE_CHARS).trim());
  // One statement: the text is never "ready" with half of its pages.
  return db.query(
    `with stored as (
       insert into public.app_pdf_text_pages (text_id, page, content, status)
       select $1, p.page, p.content, case when p.content = '' then 'unreadable' else 'readable' end
         from unnest($2::integer[], $3::text[]) as p(page, content)
       on conflict (text_id, page) do nothing
     )
     update public.app_pdf_texts
        set status = 'ready', method = 'text', error = null, page_count = $4, pages_read = $5, updated_at = now()
      where id = $1`,
    [textId, pages.map((p) => p.page), texts, pageCount, texts.filter(Boolean).length],
  );
};

/** Text of a PDF file, up to the longest course accepted. */
export const extractPdfText = (data: Buffer): Promise<ExtractedSource> =>
  extractSource(data, 'application/pdf', null, { maxPdfPages: MAX_READ_PAGES });

const read = async (db: PdfTextDb, textId: string, download: () => Promise<Buffer>, extract: typeof extractPdfText): Promise<void> => {
  let data: Buffer;
  try {
    data = await download();
  } catch (error) {
    console.warn('[pdf-text] Download failed:', error instanceof Error ? error.message : String(error));
    await finish(db, textId, 'failed', 'download');
    return;
  }
  try {
    const extracted = await extract(data);
    if (isScan(extracted.pages)) await finish(db, textId, 'scan', null, extracted.pageCount);
    else await storePages(db, textId, extracted.pages, extracted.pageCount);
  } catch (error) {
    if (!(error instanceof ExtractionError)) throw error;
    if (error.reason === 'scan') await finish(db, textId, 'scan', null, error.pageCount);
    else await finish(db, textId, 'failed', error.reason === 'protected' ? 'protected' : 'damaged');
  }
};

// Two requests on the same PDF share one reading in this process; the claim in the
// database covers the other processes.
const inFlight = new Map<string, Promise<PdfText>>();

/**
 * The stored text of a PDF, read on the first request. `reading` means that another
 * process is on it: ask again in a moment. A failed download is tried again next time.
 * `extract` lets an import store the text it has just read.
 */
export const ensurePdfText = (
  db: PdfTextDb,
  ref: PdfRef,
  download: () => Promise<Buffer>,
  extract: typeof extractPdfText = extractPdfText,
): Promise<PdfText> => {
  const key = `${owner(ref).join(':')}:${ref.sourcePath}`;
  const running = inFlight.get(key);
  if (running) return running;
  const work = (async () => {
    const stored = await findPdfText(db, ref);
    if (stored && stored.status !== 'reading' && stored.error !== 'download') return stored;
    const textId = await claim(db, ref);
    if (textId) {
      try {
        await read(db, textId, download, extract);
      } catch (error) {
        // Unexpected (database cut, memory): retried by the next request.
        await finish(db, textId, 'failed', 'download').catch(() => undefined);
        throw error;
      }
    }
    const text = await findPdfText(db, ref);
    if (!text) throw new Error('The PDF was removed while it was being read.');
    return text;
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, work);
  return work;
};

/** The pages of a text, in order; `only` limits them to some page numbers. */
export const loadPdfPages = async (db: PdfTextDb, textId: string, only?: number[]): Promise<PdfPage[]> => {
  const { rows } = await db.query(
    `select page, content, status from public.app_pdf_text_pages
      where text_id = $1 and ($2::integer[] is null or page = any($2)) order by page`,
    [textId, only ?? null],
  );
  return rows.map((row) => ({ page: Number(row.page), text: String(row.content), readable: row.status === 'readable' }));
};

/** What the student is told when the AI cannot use a PDF; null when its text is ready. */
export const unreadableMessage = (text: PdfText): { message: string; status: number } | null => {
  if (text.status === 'ready') return null;
  if (text.status === 'reading') return { message: 'Le texte de ce PDF est en préparation. Réessaie dans une minute.', status: 409 };
  if (text.status === 'scan') {
    return { message: "Ce PDF est un document scanné : l'IA ne peut pas lire son texte. Entoure une partie de la page pour lui poser ta question dessus.", status: 422 };
  }
  if (text.error === 'protected') return { message: "Ce PDF est protégé par un mot de passe : l'IA ne peut pas le lire.", status: 422 };
  if (text.error === 'damaged') return { message: "Ce PDF est abîmé : l'IA ne peut pas le lire.", status: 422 };
  return { message: "Ce PDF n'a pas pu être chargé. Réessaie dans un instant.", status: 503 };
};
