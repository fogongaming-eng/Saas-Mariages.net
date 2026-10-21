import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { handleTelegramUpdate, telegramApi, telegramConfigured } from '@/lib/messaging/telegram';

export const dynamic = 'force-dynamic';

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** En production : Telegram appelle cette adresse à chaque message reçu par le robot Aumatly. */
export async function POST(request: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!telegramConfigured() || !secret || !same(request.headers.get('x-telegram-bot-api-secret-token') ?? '', secret)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  try {
    const update = await request.json();
    await handleTelegramUpdate(db, update, telegramApi(process.env.TELEGRAM_BOT_TOKEN!));
  } catch (error) {
    // Toujours 200 : sinon Telegram renvoie le même message en boucle.
    console.error('Robot Telegram', error instanceof Error ? error.message : 'erreur');
  }
  return NextResponse.json({ ok: true });
}
