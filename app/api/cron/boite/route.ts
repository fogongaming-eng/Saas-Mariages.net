import { NextRequest, NextResponse } from 'next/server';
import { gmailConfigured, pollGmailInbox } from '@/lib/mailbox/gmail';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Relève de la boîte Gmail du projet, appelée toutes les 5 minutes (planificateur Supabase,
// GitHub Actions ou cron de l'hébergeur) avec « Authorization: Bearer CRON_SECRET ».
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  if (!gmailConfigured()) return NextResponse.json({ error: 'gmail_not_configured' }, { status: 503 });
  try {
    return NextResponse.json(await pollGmailInbox());
  } catch (error) {
    console.error('Relève Gmail', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'poll_failed' }, { status: 502 });
  }
}
