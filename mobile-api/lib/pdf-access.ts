import { fetchCatalogPdf } from './catalog-pdf';
import { databasePool } from './database';
import { readStoredFile } from './file-storage';
import { MobileApiError } from './mobile-error';
import { findAskedPdf, type AskedPdf } from './pdf-search';
import { ensurePdfText, type PdfText } from './pdf-text';

/** The PDF a student asks about, or 404: a private course of somebody else does not exist for them. */
export const requireAskedPdf = async (userId: string, asked: { documentId?: string; courseId?: string }): Promise<AskedPdf> => {
  const pdf = await findAskedPdf(databasePool, userId, asked);
  if (!pdf) throw new MobileApiError('Document non trouve.', 404);
  return pdf;
};

/** Its text, read from the file the first time. */
export const textOfPdf = (pdf: AskedPdf): Promise<PdfText> =>
  ensurePdfText(
    databasePool,
    { ...(pdf.kind === 'course' ? { courseId: pdf.id } : { documentId: pdf.id }), sourcePath: pdf.sourcePath },
    async () => (pdf.kind === 'course' ? readStoredFile(pdf.sourcePath) : Buffer.from(await fetchCatalogPdf(pdf.sourcePath))),
  );
