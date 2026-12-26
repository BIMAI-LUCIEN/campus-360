import { NextRequest, NextResponse } from 'next/server';

import { enforcePdfIntakeQuota } from '@/lib/ai-quota';
import { countUploads, recordIntake } from '@/lib/contributions-db';
import { checkBatchAllowance } from '@/lib/contributions-rules';
import { proposeCourse } from '@/lib/courses';
import { databasePool } from '@/lib/database';
import { readStoredFile } from '@/lib/file-storage';
import { FileValidationError } from '@/lib/file-validation';
import { MobileApiError, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { enforceRateLimit } from '@/lib/route-rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 60;

// The student offers a private course to everybody: from here it is a normal
// contribution (AI check, admin validation, counted in the reward per batch).

const json = (request: NextRequest, body: unknown, status = 200) =>
  withCors(NextResponse.json(body, { status }), request);

export async function OPTIONS(request: NextRequest) {
  return withCors(new NextResponse(null, { status: 204 }), request);
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const userId = access.user.id;
    await enforceRateLimit(request, { bucket: 'contributions-upload', max: 20, windowMs: 60_000, userId });
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as { rightsDeclared?: unknown } | null;

    const course = await proposeCourse(
      databasePool,
      { read: readStoredFile },
      { userId, id, rightsDeclared: body?.rightsDeclared === true },
      async (file) => {
        const allowance = checkBatchAllowance(await countUploads(userId, id));
        if (!allowance.ok) throw new MobileApiError(allowance.error, allowance.status);
        const upload = await recordIntake({
          ...file,
          declaredMime: 'application/pdf',
          batchId: id,
          uploaderId: userId,
          source: 'student',
          rightsDeclared: true,
          reserveQuota: () => enforcePdfIntakeQuota(request, { userId }),
        });
        return upload.id;
      },
    );
    return json(request, { course });
  } catch (error) {
    if (error instanceof FileValidationError) return json(request, { error: error.message }, error.status);
    return mobileErrorResponse(error, request);
  }
}
