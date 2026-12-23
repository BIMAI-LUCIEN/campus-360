import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { corsPreflight, MobileApiError, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { remindersEnabled, setRemindersEnabled } from '@/lib/reminders';

export const runtime = 'nodejs';

const bodySchema = z.object({ reminders: z.boolean() }).strict();

export const OPTIONS = (request: NextRequest) => corsPreflight(request);

/** GET /api/mobile/notifications/preferences — whether the student wants the daily reminders. */
export async function GET(request: NextRequest) {
  try {
    const access = await requireMobileUser(request, { readBudgetPerMinute: 60 });
    if (access.response || !access.user) return withCors(access.response!, request);
    return withCors(NextResponse.json({ reminders: await remindersEnabled(access.user.id) }), request);
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}

/** PATCH /api/mobile/notifications/preferences — turns the daily reminders on or off. */
export async function PATCH(request: NextRequest) {
  try {
    const access = await requireMobileUser(request, { readBudgetPerMinute: 60 });
    if (access.response || !access.user) return withCors(access.response!, request);
    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new MobileApiError('Requête invalide.', 400);
    await setRemindersEnabled(access.user.id, parsed.data.reminders);
    return withCors(NextResponse.json({ reminders: parsed.data.reminders }), request);
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}
