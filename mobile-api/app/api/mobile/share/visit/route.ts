import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { creditShareVisit } from '@/lib/bonus';
import { clientIpFrom } from '@/lib/client-ip';
import { corsPreflight, mobileErrorResponse, withCors } from '@/lib/mobile-access';
import { isTrustedOrigin } from '@/lib/origins';
import { enforceRateLimit, rateLimitFailedResponse } from '@/lib/route-rate-limit';
import { isBotAgent, SHARE_CODE_RE, VISITOR_RE } from '@/lib/share-core';

export const runtime = 'nodejs';

const bodySchema = z.object({ code: z.string().regex(SHARE_CODE_RE), visitor: z.string().regex(VISITOR_RE) });

export const OPTIONS = (request: NextRequest) => corsPreflight(request);

// Public: called by campus360b.site/telecharger?ami=<code> once the page has been read for a
// few seconds. Always the same answer, so nobody can probe codes or learn what was credited.
export async function POST(request: NextRequest) {
  const done = () => withCors(NextResponse.json({ ok: true }), request);
  try {
    await enforceRateLimit(request, { bucket: 'wallet-share-visit', max: 10, windowMs: 60_000 });
    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    const origin = request.headers.get('origin') ?? '';
    if (!parsed.success || !isTrustedOrigin(origin, process.env) || isBotAgent(request.headers.get('user-agent'))) return done();
    await creditShareVisit({ ...parsed.data, ip: clientIpFrom(request.headers, process.env) });
    return done();
  } catch (error) {
    return withCors(rateLimitFailedResponse(error) ?? mobileErrorResponse(error, request), request);
  }
}
