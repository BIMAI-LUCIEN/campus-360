import { NextRequest, NextResponse } from 'next/server';

import { enforceAiQuota } from '@/lib/ai-quota';
import { getCourse } from '@/lib/courses';
import { databasePool } from '@/lib/database';
import { readStoredFile } from '@/lib/file-storage';
import { corsPreflight, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { CourseScanError, scanPrivateCourse } from '@/lib/pdf-scan';

export const runtime = 'nodejs';
export const maxDuration = 120;

// Decision E1 (Module 45.5): reads a private scanned PDF of « Mes cours » once
// by vision, reserved to students with an active Revision Pass, up to 40 pages.

const json = (request: NextRequest, body: unknown, status = 200) => {
  const response = NextResponse.json(body, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  return withCors(response, request);
};

export async function OPTIONS(request: NextRequest) {
  return corsPreflight(request);
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const userId = access.user.id;
    const { id } = await context.params;

    await enforceAiQuota(request, { userId, route: 'course-scan' });

    const outcome = await scanPrivateCourse(
      {
        db: databasePool,
        readFile: readStoredFile,
        budgetMs: 45_000,
      },
      { userId, courseId: id },
    );

    if (outcome.status === 'partial') {
      return json(request, { progress: { done: outcome.done, total: outcome.total } }, 202);
    }

    const course = await getCourse(databasePool, userId, id);
    return json(request, { course, scan: outcome }, 200);
  } catch (error) {
    if (error instanceof CourseScanError) {
      return json(request, { error: error.message, code: error.code }, error.status);
    }
    return mobileErrorResponse(error, request);
  }
}
