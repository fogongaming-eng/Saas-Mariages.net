import { NextRequest, NextResponse } from 'next/server';
import { cronAuthorized } from '@/lib/security';
import { gmailConfigured, pollGmailInbox } from '@/lib/mailbox/gmail';
import { pollAllGmail } from '@/lib/google/gmail-sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Relève des demandes, appelée toutes les 2 à 5 minutes (planificateur Supabase, GitHub Actions ou
// cron de l'hébergeur) avec « Authorization: Bearer CRON_SECRET » :
// 1. le Gmail relié de chaque prestataire (e-mails Mariages.net uniquement) ;
// 2. la boîte du projet (adresses boite+<jeton>@gmail.com), si elle est configurée.
export async function GET(request: NextRequest) {
  if (!cronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const result: Record<string, unknown> = {};
  try {
    const google = await pollAllGmail();
    result.google = google;
    result.created = google.created;
    result.attached = google.attached;
  } catch (error) {
    console.error('Relève Gmail (comptes reliés)', error instanceof Error ? error.message : error);
  }
  if (gmailConfigured()) {
    try {
      const inbox = await pollGmailInbox();
      result.inbox = inbox;
      result.created = Number(result.created ?? 0) + inbox.created;
      result.attached = Number(result.attached ?? 0) + inbox.attached;
    } catch (error) {
      console.error('Relève Gmail (boîte du projet)', error instanceof Error ? error.message : error);
      result.inboxError = 'poll_failed';
    }
  }
  return NextResponse.json(result);
}
