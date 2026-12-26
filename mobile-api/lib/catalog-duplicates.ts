import type { DedupExisting } from './pdf-dedup';
import type { DuplicateQuery } from './pdf-intake';

// Catalogue PDFs a new file may copy, for classifyDuplicate: student contributions,
// admin imports and « Mes cours » use the same lookup. The database is given by the caller.

export const MINHASH_SCAN = 3000;

type Row = Record<string, any>;

export const toExisting = (row: Row, kind: 'document' | 'upload'): DedupExisting => ({
  ref: String(row.id),
  kind,
  sha256: row.file_sha256 ?? '',
  fingerprint: row.text_fingerprint ?? null,
  minhash: Array.isArray(row.minhash) ? row.minhash.map(Number) : null,
  meta: { school: row.school ?? null, year: row.year ?? null, subject: row.subject ?? null },
});

/** Same file or same text, the recent rows carrying a MinHash, and for a sheet the rows with the same year. */
export const findCatalogDuplicates = async (
  db: { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> },
  query: DuplicateQuery,
): Promise<DedupExisting[]> => {
  const { rows } = await db.query(
    `select id, file_sha256, text_fingerprint, minhash, university as school, academic_year as year, subject
       from public.documents
      where status <> 'archived'
        and (file_sha256 = $1
             or ($2::text is not null and text_fingerprint = $2)
             or ($3 and id in (select id from public.documents where minhash is not null and status <> 'archived'
                               order by created_at desc limit ${MINHASH_SCAN}))
             or ($4::text is not null and academic_year = $4))`,
    [query.sha256, query.fingerprint ?? null, Boolean(query.minhash), query.meta?.year || null],
  );
  return rows.map((row) => toExisting(row, 'document'));
};
