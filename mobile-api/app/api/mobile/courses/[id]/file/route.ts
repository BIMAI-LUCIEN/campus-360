import { NextRequest, NextResponse } from 'next/server';

import { getCourse } from '@/lib/courses';
import { databasePool } from '@/lib/database';
import { getFilesPublicBaseUrl, signFileUrl } from '@/lib/file-signing';
import { mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';

export const runtime = 'nodejs';

// Link to open a private course: it expires, and /api/files checks its signature
// (the PDF reader has no session).

export async function OPTIONS(request: NextRequest) {
  return withCors(new NextResponse(null, { status: 204 }), request);
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const course = await getCourse(databasePool, access.user.id, (await context.params).id);
    const link = signFileUrl(course.id, { baseUrl: getFilesPublicBaseUrl(request.nextUrl.origin) });
    const response = NextResponse.json(link);
    response.headers.set('Cache-Control', 'private, no-store');
    return withCors(response, request);
  } catch (error) {
    return mobileErrorResponse(error, request);
  }
}
