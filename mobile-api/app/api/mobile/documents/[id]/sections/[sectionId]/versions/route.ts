import { NextRequest, NextResponse } from 'next/server';

import { getDocumentById, listSectionVersions } from '@/lib/documents-db';
import { corsPreflight, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';

export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const OPTIONS = async (request: NextRequest) => corsPreflight(request);

// Previous texts of a section, newest first. Restoring one is a normal save of the
// section (PATCH, snapshot 'restore'): same sanitizing, and the text it replaces is kept.
export async function GET(request: NextRequest, context: { params: Promise<{ id: string; sectionId: string }> }) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const { id, sectionId } = await context.params;
    const document = UUID_RE.test(sectionId) ? await getDocumentById(id, access.user.id) : null;
    if (!document) return withCors(NextResponse.json({ error: 'Document introuvable.' }, { status: 404 }), request);
    return withCors(NextResponse.json({ versions: await listSectionVersions(id, sectionId) }), request);
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}
