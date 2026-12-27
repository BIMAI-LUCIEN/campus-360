import { NextRequest, NextResponse } from 'next/server';

import { CrossrefError, searchWorks } from '@/lib/crossref';
import { databasePool } from '@/lib/database';
import { isUuid } from '@/lib/document-files-db';
import { corsPreflight, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { listReferences } from '@/lib/references';
import { enforceRateLimit } from '@/lib/route-rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 30;

// Search for real works (module 46.9). Only the words searched reach Crossref.

export const OPTIONS = async (request: NextRequest) => corsPreflight(request);

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const { id } = await context.params;
    if (!isUuid(id)) return withCors(NextResponse.json({ error: 'Document introuvable.' }, { status: 404 }), request);
    const { references } = await listReferences(databasePool, { documentId: id, userId: access.user.id });
    const words = (request.nextUrl.searchParams.get('q') ?? '').trim();
    if (words.length < 3) return withCors(NextResponse.json({ error: 'Écris au moins 3 lettres.' }, { status: 400 }), request);
    await enforceRateLimit(request, { bucket: 'references-search', max: 40, windowMs: 10 * 60_000, userId: access.user.id });
    const known = new Set(references.map((r) => r.doi?.toLowerCase()).filter(Boolean));
    const works = (await searchWorks(words)).map(({ abstract, ...work }) => ({ ...work, hasAbstract: Boolean(abstract), added: known.has(work.doi!.toLowerCase()) }));
    return withCors(NextResponse.json({ works }), request);
  } catch (error) {
    if (error instanceof CrossrefError) return withCors(NextResponse.json({ error: error.message, code: 'CROSSREF_DOWN' }, { status: 502 }), request);
    return mobileErrorResponse(error, request);
  }
}
