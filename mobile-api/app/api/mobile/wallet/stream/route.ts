import { NextRequest, NextResponse } from 'next/server';

import { databasePool } from '@/lib/database';
import { corsPreflight, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { enforceRateLimit, rateLimitFailedResponse } from '@/lib/route-rate-limit';
import { walletHub } from '@/lib/wallet-live';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEARTBEAT_MS = 15_000;
// Le flux se ferme régulièrement : la reconnexion revérifie la session.
const MAX_STREAM_MS = 5 * 60_000;

export async function OPTIONS(request: NextRequest) {
  return corsPreflight(request);
}

export async function GET(request: NextRequest) {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const userId = access.user.id;

    try {
      await enforceRateLimit(request, { bucket: 'wallet-stream', max: 20, windowMs: 60_000, userId });
    } catch (error) {
      const response = rateLimitFailedResponse(error);
      if (response) return withCors(response, request);
      throw error;
    }

    const encoder = new TextEncoder();
    let close = () => {};

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        let unsubscribe = () => {};
        const timers: ReturnType<typeof setTimeout>[] = [];
        const write = (chunk: string) => {
          if (!closed) controller.enqueue(encoder.encode(chunk));
        };
        close = () => {
          if (closed) return;
          closed = true;
          timers.forEach(clearTimeout);
          unsubscribe();
          try {
            controller.close();
          } catch {}
        };
        const sendBalance = async () => {
          try {
            const { rows } = await databasePool.query(
              'select balance_coins from public.app_wallets where user_id = $1',
              [userId],
            );
            if (rows[0]) write(`event: wallet\ndata: ${JSON.stringify({ balanceCoins: Number(rows[0].balance_coins) })}\n\n`);
          } catch (error) {
            console.error('[wallet stream]', (error as Error).message);
            close();
          }
        };

        request.signal.addEventListener('abort', () => close());
        try {
          // S'abonner avant de lire : aucun changement ne passe entre les deux.
          unsubscribe = await walletHub.subscribe(userId, () => void sendBalance(), () => close());
          if (closed || request.signal.aborted) {
            unsubscribe();
            close();
            return;
          }
          timers.push(setInterval(() => write(': ping\n\n'), HEARTBEAT_MS), setTimeout(() => close(), MAX_STREAM_MS));
          write('retry: 3000\n\n');
          await sendBalance();
        } catch (error) {
          console.error('[wallet stream]', (error as Error).message);
          close();
        }
      },
      cancel() {
        close();
      },
    });

    return withCors(
      new NextResponse(stream, {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          // Nginx ne met pas cette réponse en tampon : aucun réglage serveur à changer.
          'X-Accel-Buffering': 'no',
        },
      }),
      request,
    );
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}
