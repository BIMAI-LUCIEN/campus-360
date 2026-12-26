import { NextRequest, NextResponse } from 'next/server';

import { deleteCourse, getCourse, renameCourse } from '@/lib/courses';
import { databasePool } from '@/lib/database';
import { deleteStoredFile } from '@/lib/file-storage';
import { mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';

export const runtime = 'nodejs';

type RouteContext = { params: Promise<{ id: string }> };

const json = (request: NextRequest, body: unknown, status = 200) =>
  withCors(NextResponse.json(body, { status }), request);

export async function OPTIONS(request: NextRequest) {
  return withCors(new NextResponse(null, { status: 204 }), request);
}

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    return json(request, { course: await getCourse(databasePool, access.user.id, (await context.params).id) });
  } catch (error) {
    return mobileErrorResponse(error, request);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const body = (await request.json().catch(() => null)) as { title?: unknown } | null;
    const title = typeof body?.title === 'string' ? body.title : '';
    return json(request, { course: await renameCourse(databasePool, access.user.id, (await context.params).id, title) });
  } catch (error) {
    return mobileErrorResponse(error, request);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    await deleteCourse(databasePool, { remove: deleteStoredFile }, access.user.id, (await context.params).id);
    return json(request, { deleted: true });
  } catch (error) {
    return mobileErrorResponse(error, request);
  }
}
