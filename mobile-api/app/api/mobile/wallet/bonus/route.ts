import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { bonusState, claimDailyLogin } from '@/lib/bonus';
import { clientIpFrom } from '@/lib/client-ip';
import { corsPreflight, MobileApiError, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { enforceRateLimit, rateLimitFailedResponse } from '@/lib/route-rate-limit';

export const runtime = 'nodejs';

const bodySchema = z.object({ kind: z.literal('login') });

export const OPTIONS = (request: NextRequest) => corsPreflight(request);

// GET: today's free coins, the share link and the free first part. POST: collects today's visit.
// The share is credited by share/visit, when someone opens the link.
export async function GET(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    return withCors(NextResponse.json(await bonusState(access.user.id, clientIpFrom(request.headers, process.env))), request);
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const userId = access.user.id;
    try {
      await enforceRateLimit(request, { bucket: 'wallet-bonus', max: 20, windowMs: 60_000, userId });
    } catch (error) {
      const response = rateLimitFailedResponse(error);
      if (response) return withCors(response, request);
      throw error;
    }
    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new MobileApiError('Récompense inconnue.', 400);
    const result = await claimDailyLogin(userId);
    return withCors(NextResponse.json({ ...result, state: await bonusState(userId, clientIpFrom(request.headers, process.env)) }), request);
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}
