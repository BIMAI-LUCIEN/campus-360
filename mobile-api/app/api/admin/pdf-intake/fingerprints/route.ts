import { NextResponse, type NextRequest } from 'next/server';

import { requireAdminService } from '@/lib/admin-service';
import { fingerprintCatalogue } from '@/lib/contributions-db';
import { mobileErrorResponse } from '@/lib/mobile-access';
import { enforceRateLimit } from '@/lib/route-rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Gives the catalogue PDFs that have none the fingerprint used to detect
// duplicates, a few per call. Called when the contributions tab opens.
export async function POST(request: NextRequest) {
  try {
    const access = await requireAdminService(request);
    if (access.response) return access.response;
    await enforceRateLimit(request, { bucket: 'admin-pdf-fingerprints', max: 120, windowMs: 60_000, userId: access.admin.appUserId });
    const body = (await request.json().catch(() => null)) as { after?: unknown } | null;
    const after = typeof body?.after === 'string' ? body.after.slice(0, 100) : '';
    return NextResponse.json(await fingerprintCatalogue(after));
  } catch (error) {
    return mobileErrorResponse(error, request);
  }
}
