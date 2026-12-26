import { findCatalogDuplicates } from './catalog-duplicates';
import { FileValidationError, validateUpload } from './file-validation';
import { MobileApiError } from './mobile-error';
import { classifyDuplicate, minhashSignature, normalizeText, sha256, textFingerprint } from './pdf-dedup';
import { ensurePdfText, extractPdfText, type PdfTextDb } from './pdf-text';
import { ExtractionError, MAX_PDF_PAGES } from './source-extraction';

// « Mes cours » (Module 45): the private PDFs of a student. The file stays on the VPS
// disk and is only served by a signed link; its text feeds the AI like a catalogue PDF.
// Database and disk are given by the caller, for tests on a throwaway Postgres.

export const FREE_COURSES = 3;
export const PASS_COURSES = 20;
export const MAX_COURSE_TITLE = 200;
/** A proposal older than this was cut (restart, crash): the student can send it again. */
const PROPOSAL_TIMEOUT_MINUTES = 5;

type Client = PdfTextDb & { release: () => void };
export type CourseDb = PdfTextDb & { connect: () => Promise<Client> };
export type CourseFiles = {
  save: (userId: string, extension: string, data: Buffer) => Promise<string>;
  read: (key: string) => Promise<Buffer>;
  remove: (key: string) => Promise<void>;
};

export type Course = {
  id: string;
  title: string;
  originalName: string;
  bytes: number;
  pageCount: number;
  /** The AI can read it: null while its text is being prepared. */
  readable: boolean | null;
  /** Contribution created from this course, when the student proposed it. */
  proposal: { status: string; reason: string | null; documentId: string | null } | null;
  createdAt: string;
};
export type CourseSpace = { count: number; limit: number; passActive: boolean };
export type CatalogueMatch = { id: string; title: string; exact: boolean };
export type ImportResult =
  | { course: Course; created: boolean; duplicate: null }
  | { course: null; created: false; duplicate: CatalogueMatch };

export class CourseLimitError extends MobileApiError {
  space: CourseSpace;
  constructor(space: CourseSpace) {
    super(
      space.passActive
        ? `Tu as déjà ${space.count} cours, le maximum. Supprime un cours pour en ajouter un autre.`
        : `Tu as déjà ${space.count} cours. Avec le Pass Révision, tu peux en garder ${PASS_COURSES}.`,
      space.passActive ? 409 : 402,
    );
    this.name = 'CourseLimitError';
    this.space = space;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const missing = () => new MobileApiError('Cours introuvable.', 404);

const SELECT = `select c.id, c.title, c.original_name, c.bytes, c.page_count, c.created_at, t.status as text_status,
         u.status as upload_status, u.reject_reason, u.document_id
    from public.app_courses c
    left join public.app_pdf_texts t on t.course_id = c.id
    left join public.pdf_uploads u on u.id = c.upload_id`;

const toCourse = (row: any): Course => ({
  id: String(row.id),
  title: row.title,
  originalName: row.original_name,
  bytes: Number(row.bytes),
  pageCount: Number(row.page_count),
  readable: !row.text_status || row.text_status === 'reading' ? null : row.text_status === 'ready',
  proposal: row.upload_status
    ? { status: row.upload_status, reason: row.reject_reason ?? null, documentId: row.document_id ?? null }
    : null,
  createdAt: new Date(row.created_at).toISOString(),
});

const courseSpace = async (db: PdfTextDb, userId: string): Promise<CourseSpace> => {
  const { rows } = await db.query(
    `select (select count(*)::int from public.app_courses where user_id = $1) as count,
            exists (select 1 from public.app_revision_passes
                     where user_id = $1 and starts_at <= now() and expires_at > now()) as pass`,
    [userId],
  );
  const passActive = Boolean(rows[0].pass);
  return { count: Number(rows[0].count), limit: passActive ? PASS_COURSES : FREE_COURSES, passActive };
};

export const listCourses = async (db: PdfTextDb, userId: string): Promise<CourseSpace & { courses: Course[] }> => {
  const { rows } = await db.query(`${SELECT} where c.user_id = $1 order by c.created_at desc, c.id`, [userId]);
  return { ...(await courseSpace(db, userId)), courses: rows.map(toCourse) };
};

export const getCourse = async (db: PdfTextDb, userId: string, id: string): Promise<Course> => {
  if (!UUID.test(id)) throw missing();
  const { rows } = await db.query(`${SELECT} where c.id = $1 and c.user_id = $2`, [id, userId]);
  if (!rows[0]) throw missing();
  return toCourse(rows[0]);
};

const findSameFile = async (db: PdfTextDb, userId: string, hash: string): Promise<Course | null> => {
  const { rows } = await db.query(`${SELECT} where c.user_id = $1 and c.file_sha256 = $2`, [userId, hash]);
  return rows[0] ? toCourse(rows[0]) : null;
};

const cleanTitle = (value: string) => value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_COURSE_TITLE);

const assertPdf = (buffer: Buffer, declaredMime: string | null) => {
  const notPdf = new FileValidationError("Ce fichier n'est pas un vrai PDF.", 400);
  try {
    if (validateUpload(buffer, 'source', declaredMime).extension !== 'pdf') throw notPdf;
  } catch (error) {
    // Empty and too heavy keep their own message.
    if (error instanceof FileValidationError && error.status === 422) throw notPdf;
    throw error;
  }
};

/** The catalogue PDF this file copies, if any. */
const findInCatalogue = async (
  db: PdfTextDb,
  file: { sha256: string; fingerprint: string | null; minhash: number[] | null },
): Promise<CatalogueMatch | null> => {
  const verdict = classifyDuplicate(file, await findCatalogDuplicates(db, file));
  if (verdict.verdict === 'unique') return null;
  // Only a PDF the student can open now is worth proposing.
  const { rows } = await db.query(
    `select id, title from public.documents where id = $1 and coalesce(status, 'published') = 'published' and coalesce(file_path, '') <> ''`,
    [verdict.match],
  );
  return rows[0] ? { id: String(rows[0].id), title: rows[0].title, exact: verdict.verdict !== 'probable' } : null;
};

/**
 * Adds a private PDF. A PDF already in the catalogue takes no place: it is returned as
 * `duplicate`, unless the student asks to keep their own copy (`keep`).
 */
export const importCourse = async (
  db: CourseDb,
  files: CourseFiles,
  input: { userId: string; buffer: Buffer; declaredMime: string | null; originalName: string; keep?: boolean },
): Promise<ImportResult> => {
  const { userId, buffer } = input;
  assertPdf(buffer, input.declaredMime);
  const hash = sha256(buffer);
  const same = await findSameFile(db, userId, hash);
  if (same) return { course: same, created: false, duplicate: null };

  // A scan has no text but can still be read by the student.
  const extracted = await extractPdfText(buffer).catch((error) => {
    if (!(error instanceof ExtractionError)) throw error;
    if (error.reason === 'protected') throw new FileValidationError('Ce PDF est protégé par un mot de passe. Enlève la protection, puis réessaie.', 422);
    if (error.reason !== 'scan') throw new FileValidationError('Ce PDF est abîmé : il ne peut pas être ouvert.', 400);
    return error;
  });
  // The catalogue is compared on its first pages (lib/contributions-db.ts): same cut here.
  const text = extracted instanceof ExtractionError ? '' : normalizeText(extracted.pages.slice(0, MAX_PDF_PAGES).map((page) => page.text));
  const prints = { sha256: hash, fingerprint: textFingerprint(text), minhash: minhashSignature(text) };
  if (!input.keep) {
    const duplicate = await findInCatalogue(db, prints);
    if (duplicate) return { course: null, created: false, duplicate };
  }

  // Refused before writing 20 Mo; the real check is under the lock below.
  const before = await courseSpace(db, userId);
  if (before.count >= before.limit) throw new CourseLimitError(before);

  const storageKey = await files.save(userId, 'pdf', buffer);
  let id: string | null = null;
  const client = await db.connect();
  try {
    await client.query('begin');
    // One import at a time per student: two sends cannot both take the last place.
    await client.query('select 1 from public.app_users where id = $1 for update', [userId]);
    const space = await courseSpace(client, userId);
    if (space.count >= space.limit && !(await findSameFile(client, userId, hash))) throw new CourseLimitError(space);
    const { rows } = await client.query(
      `insert into public.app_courses (user_id, title, original_name, storage_key, bytes, page_count, file_sha256, text_fingerprint, minhash)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (user_id, file_sha256) do nothing returning id`,
      [
        userId,
        cleanTitle(input.originalName.replace(/\.pdf$/i, '').replace(/_+/g, ' ')) || 'Mon cours',
        input.originalName,
        storageKey,
        buffer.length,
        extracted.pageCount ?? 0,
        hash,
        prints.fingerprint,
        prints.minhash,
      ],
    );
    id = rows[0] ? String(rows[0].id) : null;
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    await files.remove(storageKey).catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  if (!id) {
    // The same file arrived twice at the same time: the first one stays.
    await files.remove(storageKey).catch(() => undefined);
    return { course: (await findSameFile(db, userId, hash))!, created: false, duplicate: null };
  }

  // The text just read is stored now; if this fails, the first question reads the file again.
  await ensurePdfText(db, { courseId: id, sourcePath: storageKey }, async () => buffer, async () => {
    if (extracted instanceof ExtractionError) throw extracted;
    return extracted;
  }).catch((error) => console.warn('[courses] Text not stored:', error instanceof Error ? error.message : String(error)));
  return { course: await getCourse(db, userId, id), created: true, duplicate: null };
};

export const renameCourse = async (db: PdfTextDb, userId: string, id: string, title: string): Promise<Course> => {
  const clean = cleanTitle(title);
  if (!clean) throw new MobileApiError('Donne un titre à ton cours.', 400);
  if (!UUID.test(id)) throw missing();
  const { rows } = await db.query(
    'update public.app_courses set title = $3, updated_at = now() where id = $1 and user_id = $2 returning id',
    [id, userId, clean],
  );
  if (!rows[0]) throw missing();
  return getCourse(db, userId, id);
};

/** Removes the course with its text and its file. */
export const deleteCourse = async (db: PdfTextDb, files: Pick<CourseFiles, 'remove'>, userId: string, id: string): Promise<void> => {
  if (!UUID.test(id)) throw missing();
  const { rows } = await db.query('delete from public.app_courses where id = $1 and user_id = $2 returning storage_key', [id, userId]);
  if (!rows[0]) throw missing();
  // A file left on the disk is removed by the nightly purge.
  await files.remove(rows[0].storage_key).catch((error) => console.warn('[courses] File not removed:', error instanceof Error ? error.message : String(error)));
};

/** The file behind a signed link: the signature already proves the access. */
export const findCourseFile = async (db: PdfTextDb, id: string): Promise<{ storageKey: string; name: string } | null> => {
  if (!UUID.test(id)) return null;
  const { rows } = await db.query('select storage_key, original_name from public.app_courses where id = $1', [id]);
  return rows[0] ? { storageKey: rows[0].storage_key, name: rows[0].original_name || 'cours.pdf' } : null;
};

/**
 * Proposes a course to the catalogue: one normal contribution, whatever the number of taps.
 * `send` runs the existing contribution chain and returns the id of the upload.
 */
export const proposeCourse = async (
  db: PdfTextDb,
  files: Pick<CourseFiles, 'read'>,
  input: { userId: string; id: string; rightsDeclared: boolean },
  send: (file: { buffer: Buffer; originalName: string }) => Promise<string>,
): Promise<Course> => {
  const { userId, id } = input;
  if (!input.rightsDeclared) throw new MobileApiError('Confirme que tu as le droit de partager ce document.', 400);
  const course = await getCourse(db, userId, id);
  if (course.proposal) return course;
  const claim = await db.query(
    `update public.app_courses set proposing_at = now()
      where id = $1 and user_id = $2 and upload_id is null
        and (proposing_at is null or proposing_at < now() - make_interval(mins => ${PROPOSAL_TIMEOUT_MINUTES}))
      returning storage_key, original_name`,
    [id, userId],
  );
  if (!claim.rows[0]) {
    const now = await getCourse(db, userId, id);
    if (now.proposal) return now;
    throw new MobileApiError('Ta proposition est déjà en cours d’envoi.', 409);
  }
  try {
    const uploadId = await send({
      buffer: await files.read(claim.rows[0].storage_key),
      originalName: claim.rows[0].original_name || `${course.title}.pdf`,
    });
    await db.query('update public.app_courses set upload_id = $3, proposing_at = null, updated_at = now() where id = $1 and user_id = $2', [id, userId, uploadId]);
  } catch (error) {
    await db.query('update public.app_courses set proposing_at = null where id = $1', [id]).catch(() => undefined);
    throw error;
  }
  return getCourse(db, userId, id);
};
