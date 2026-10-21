import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { handleTelegramUpdate, telegramApi, telegramConfigured } from '@/lib/messaging/telegram';

export const dynamic = 'force-dynamic';

const state = globalThis as unknown as { __telegramOffset?: number };

/**
 * En local (sans adresse publique) : « npm run demarrer » appelle cette route toutes les 3 secondes pour lire
 * les messages reçus par le robot. En production, c'est le webhook qui s'en charge.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!telegramConfigured()) return NextResponse.json({ error: 'telegram_not_configured' }, { status: 503 });
  const api = telegramApi(process.env.TELEGRAM_BOT_TOKEN!);
  try {
    const updates = (await api('getUpdates', { offset: state.__telegramOffset, timeout: 0, allowed_updates: ['message', 'callback_query'] })) as { update_id: number }[];
    let handled = 0;
    for (const update of updates) {
      // L'offset avance avant le traitement : un message en erreur n'est jamais relu en boucle.
      state.__telegramOffset = update.update_id + 1;
      try { await handleTelegramUpdate(db, update as never, api); handled++; } catch (error) {
        console.error('Robot Telegram', error instanceof Error ? error.message : 'erreur');
      }
    }
    return NextResponse.json({ handled });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'poll_failed' }, { status: 502 });
  }
}
