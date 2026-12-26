import { NextRequest, NextResponse } from 'next/server';

import { sanitizeFileName } from '@/lib/contributions-rules';
import { CourseLimitError, importCourse, listCourses } from '@/lib/courses';
import { databasePool } from '@/lib/database';
import { canStoreFiles, deleteStoredFile, readStoredFile, saveFile } from '@/lib/file-storage';
import { FileValidationError, MAX_SOURCE_BYTES } from '@/lib/file-validation';
import { mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { enforceRateLimit } from '@/lib/route-rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 60;

// « Mes cours » (Module 45): the private PDFs of the signed-in student.

const MAX_REQUEST_BYTES = MAX_SOURCE_BYTES + 512 * 1024;
const TOO_HEAVY = 'Fichier trop volumineux (maximum 20 Mo).';

const json = (request: NextRequest, body: unknown, status = 200) => {
  const response = NextResponse.json(body, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  return withCors(response, request);
};

export async function OPTIONS(request: NextRequest) {
  return withCors(new NextResponse(null, { status: 204 }), request);
}

export async function GET(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    return json(request, await listCourses(databasePool, access.user.id));
  } catch (error) {
    return mobileErrorResponse(error, request);
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const userId = access.user.id;
    await enforceRateLimit(request, { bucket: 'courses-import', max: 20, windowMs: 10 * 60_000, userId });
    if (!canStoreFiles()) return json(request, { error: "L'import de cours est indisponible pour le moment." }, 503);
    if (Number(request.headers.get('content-length') || 0) > MAX_REQUEST_BYTES) return json(request, { error: TOO_HEAVY }, 413);

    const form = await request.formData().catch(() => null);
    const entry = form?.get('file');
    if (!form || !(entry instanceof Blob)) return json(request, { error: 'Requête invalide : fichier PDF requis.' }, 400);
    if (entry.size > MAX_REQUEST_BYTES) return json(request, { error: TOO_HEAVY }, 413);

    const result = await importCourse(
      databasePool,
      { save: saveFile, read: readStoredFile, remove: deleteStoredFile },
      {
        userId,
        buffer: Buffer.from(await entry.arrayBuffer()),
        declaredMime: entry.type || null,
        originalName: sanitizeFileName(entry instanceof File ? entry.name : 'cours.pdf'),
        keep: form.get('keep') === 'true',
      },
    );
    return json(request, result, result.created ? 201 : 200);
  } catch (error) {
    if (error instanceof CourseLimitError) {
      return json(request, { error: error.message, code: error.status === 402 ? 'PASS_REQUIRED' : 'COURSES_FULL', ...error.space }, error.status);
    }
    if (error instanceof FileValidationError) return json(request, { error: error.message }, error.status);
    return mobileErrorResponse(error, request);
  }
}
