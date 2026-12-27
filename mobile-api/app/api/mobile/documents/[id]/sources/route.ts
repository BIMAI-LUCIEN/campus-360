import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { databasePool } from '@/lib/database';
import { listDocumentFiles, toPublicFile } from '@/lib/document-files-db';
import { getDocumentById } from '@/lib/documents-db';
import { mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { requireAskedPdf, textOfPdf } from '@/lib/pdf-access';
import { addPdfSource } from '@/lib/pdf-source';
import { unreadableMessage } from '@/lib/pdf-text';
import { readReferencesQuietly } from '@/lib/reference-reader';
import { enforceRateLimit } from '@/lib/route-rate-limit';
import { parsePublicUrl, SafeFetchError } from '@/lib/safe-fetch';
import { ingestTextSource, ingestUrlSource } from '@/lib/source-ingest';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Sources of a document. Files (PDF, DOCX, TXT) are uploaded to the files host
// via /documents/[id]/files; this route lists every source and adds the kinds
// that need no upload: a web page (fetched server-side), pasted text, and a PDF
// already known to the app (catalogue or « Mes cours »).

type RouteContext = { params: Promise<{ id: string }> };

const json = (request: NextRequest, body: unknown, status = 200) =>
  withCors(NextResponse.json(body, { status }), request);

export async function OPTIONS(request: NextRequest) {
  return withCors(new NextResponse(null, { status: 204 }), request);
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: documentId } = await context.params;
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);

    const document = await getDocumentById(documentId, access.user.id);
    if (!document) return json(request, { error: 'Document introuvable.' }, 404);

    const sources = await listDocumentFiles(documentId, access.user.id, 'source');
    return json(request, { sources: sources.map(toPublicFile) });
  } catch (error) {
    return mobileErrorResponse(error, request);
  }
}

const roleSchema = z.enum(['reference', 'personal']).optional();

const addSourceSchema = z.union([
  z.object({
    url: z.string().trim().min(1).max(2048),
    title: z.string().trim().max(200).optional(),
    role: roleSchema,
  }),
  z.object({
    text: z.string().trim().min(1).max(200_000),
    title: z.string().trim().min(1).max(200),
    role: roleSchema,
  }),
  z.object({ catalogueId: z.string().min(1).max(200) }),
  z.object({ courseId: z.string().uuid() }),
]);

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: documentId } = await context.params;
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const userId = access.user.id;

    await enforceRateLimit(request, { bucket: 'document-sources-add', max: 20, windowMs: 10 * 60_000, userId });

    const document = await getDocumentById(documentId, userId);
    if (!document) return json(request, { error: 'Document introuvable.' }, 404);

    const parsed = addSourceSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return json(request, { error: 'Indiquez une adresse web, un texte avec un titre ou un PDF.' }, 400);
    }

    if ('catalogueId' in parsed.data || 'courseId' in parsed.data) {
      const asked = 'courseId' in parsed.data ? { courseId: parsed.data.courseId } : { documentId: parsed.data.catalogueId };
      const pdf = await requireAskedPdf(userId, asked);
      const text = await textOfPdf(pdf);
      const problem = unreadableMessage(text);
      if (problem) return json(request, { error: problem.message }, problem.status);
      const added = await addPdfSource(databasePool, { documentId, userId }, pdf, text);
      if (!added) return json(request, { error: 'Ce PDF ne contient aucun texte exploitable.' }, 422);
      if (added.created) void readReferencesQuietly({ documentId, userId });
      return json(request, { source: toPublicFile(added.file), alreadyAdded: !added.created });
    }

    if ('url' in parsed.data) {
      try {
        parsePublicUrl(parsed.data.url);
      } catch (error) {
        if (error instanceof SafeFetchError) return json(request, { error: error.message, code: error.code }, 400);
        throw error;
      }
      const file = await ingestUrlSource({ documentId, userId, url: parsed.data.url, title: parsed.data.title, sourceRole: parsed.data.role });
      return json(request, { source: toPublicFile(file) });
    }

    const file = await ingestTextSource({ documentId, userId, title: parsed.data.title, text: parsed.data.text, sourceRole: parsed.data.role });
    return json(request, { source: toPublicFile(file) });
  } catch (error) {
    return mobileErrorResponse(error, request);
  }
}
