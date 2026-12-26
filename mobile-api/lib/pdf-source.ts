import { chunkPages } from './chunking';
import type { DocumentFileRow } from './document-files-db';
import type { AskedPdf } from './pdf-search';
import { loadPdfPages, type PdfText, type PdfTextDb } from './pdf-text';

// A PDF of the catalogue or of « Mes cours » as a source of a report (Module 45): its
// stored text is reused, nothing is uploaded or read again. The database is given by the caller.

/**
 * Adds the PDF once to the document, as a reference with its pages. Added twice, the first
 * row is returned. null: this document does not belong to the student, or the text is empty.
 */
export const addPdfSource = async (
  db: PdfTextDb,
  target: { documentId: string; userId: string },
  pdf: AskedPdf,
  text: PdfText,
): Promise<{ file: DocumentFileRow; created: boolean } | null> => {
  const { documentId, userId } = target;
  const column = pdf.kind === 'course' ? 'course_id' : 'catalogue_id';
  const findExisting = async () =>
    (await db.query(`select * from public.app_document_files where document_id = $1 and user_id = $2 and ${column} = $3`, [documentId, userId, pdf.id])).rows[0];
  const existing = await findExisting();
  if (existing) return { file: existing, created: false };

  const chunks = chunkPages((await loadPdfPages(db, text.id)).filter((page) => page.readable));
  if (!chunks.length) return null;
  // One statement: the source never appears without its text.
  const { rows } = await db.query(
    `with added as (
       insert into public.app_document_files
         (document_id, user_id, kind, origin, original_name, title, mime, bytes, source_role, status, page_count, ${column})
       select d.id, d.user_id, 'source', $4, $5, $5, 'application/pdf', 0, 'reference', 'ready', $6, $3
         from public.app_documents d where d.id = $1 and d.user_id = $2
       on conflict (document_id, ${column}) where ${column} is not null do nothing
       returning *
     ), stored as (
       insert into public.app_document_chunks (file_id, document_id, user_id, page, position, content)
       select a.id, a.document_id, a.user_id, c.page, c.position, c.content
         from added a cross join unnest($7::int[], $8::int[], $9::text[]) as c(page, position, content)
     )
     select * from added`,
    [
      documentId,
      userId,
      pdf.id,
      pdf.kind,
      pdf.title.slice(0, 255) || 'PDF',
      text.pageCount,
      chunks.map((c) => c.page),
      chunks.map((c) => c.position),
      chunks.map((c) => c.content),
    ],
  );
  if (rows[0]) return { file: rows[0], created: true };
  const added = await findExisting();
  return added ? { file: added, created: false } : null;
};
