import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { renderClientHtmlToPdf } from '@/lib/pdf-render';
import { enforceRateLimit, rateLimitFailedResponse } from '@/lib/route-rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 60;

// A CV page with its photo inlined (2 M characters at most, see cvPhoto.ts) plus the markup.
const bodySchema = z.object({ html: z.string().min(1).max(3_000_000) });

// One Chromium per render: more than two at once would starve the other services of the VPS.
const MAX_RENDERS = 2;
let renders = 0;

export const OPTIONS = (request: NextRequest) => withCors(new NextResponse(null, { status: 204 }), request);

/**
 * POST /api/mobile/stages/cv-pdf
 * The phone turns the CV into a PDF by itself; a browser cannot, so the web app asks here.
 */
export async function POST(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);

    try {
      await enforceRateLimit(request, { bucket: 'document-pdf-export', max: 20, windowMs: 60_000, userId: access.user.id });
    } catch (error) {
      const response = rateLimitFailedResponse(error);
      if (response) return withCors(response, request);
      throw error;
    }

    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return withCors(NextResponse.json({ error: 'CV illisible ou trop lourd.' }, { status: 400 }), request);
    }
    if (renders >= MAX_RENDERS) {
      return withCors(NextResponse.json({ error: 'Beaucoup de CV en préparation. Réessaie dans quelques secondes.' }, { status: 503 }), request);
    }

    renders += 1;
    try {
      const pdf = await renderClientHtmlToPdf(parsed.data.html);
      return withCors(
        NextResponse.json({ pdfBase64: pdf.toString('base64') }, { headers: { 'Cache-Control': 'no-store' } }),
        request,
      );
    } finally {
      renders -= 1;
    }
  } catch (error) {
    console.error('[cv-pdf] error:', error);
    return mobileErrorResponse(error, request);
  }
}
