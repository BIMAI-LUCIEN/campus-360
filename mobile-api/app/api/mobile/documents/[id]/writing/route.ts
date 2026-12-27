import { NextRequest, NextResponse } from 'next/server';

import { getDocumentById, getDocumentSections } from '@/lib/documents-db';
import { jobView } from '@/lib/full-writing';
import { corsPreflight, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';

export const runtime = 'nodejs';

export const OPTIONS = async (request: NextRequest) => corsPreflight(request);

// Progress of the AI writing started by generate-full, with the sections as they stand:
// the app shows each one as soon as it is written.
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const { id } = await context.params;
    const document = await getDocumentById(id, access.user.id);
    if (!document) return withCors(NextResponse.json({ error: 'Document introuvable.' }, { status: 404 }), request);
    const sections = await getDocumentSections(id);
    return withCors(
      NextResponse.json({
        writing: jobView(document.writing_job),
        cover_data: document.cover_data ?? {},
        sections: sections.map(({ id: sectionId, title, content_html, sort_order, is_system }) => ({
          id: sectionId, title, content_html, sort_order, is_system,
        })),
      }),
      request,
    );
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}
