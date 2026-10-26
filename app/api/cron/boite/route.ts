import { NextRequest, NextResponse } from 'next/server';
import { gmailConfigured, pollGmailInbox } from '@/lib/mailbox/gmail';
import { syncAllMailboxes } from '@/lib/mailbox/run';
import { temporalClient } from '@/lib/workflows/client';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Relève de la boîte Gmail du projet, appelée toutes les 5 minutes (tâche de fond de « npm run demarrer », cron du serveur,
// GitHub Actions ou cron de l'hébergeur) avec « Authorization: Bearer CRON_SECRET ».
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const result: Record<string, unknown> = {};
  try {
    // Boîtes Gmail des prestataires connectés : Temporal s'en charge s'il tourne, sinon ce passage les trie.
    if (!(await temporalClient())) {
      const synced = await syncAllMailboxes();
      result.tri = synced.map((s) => s.stats);
      // Passage direct (sans Temporal) : un échec reste visible dans le journal, avec son étape et sa raison.
      for (const { destinationId, stats } of synced) {
        if (stats.error) console.warn(`Tri Gmail direct (boîte ${destinationId}) : ${stats.error}`);
      }
      const leads = synced.reduce((total, s) => total + s.stats.leads, 0);
      if (leads) result.created = leads;
    }
    // Boîte du projet (adresses « +jeton ») : ancienne réception par transfert, toujours possible.
    if (gmailConfigured()) Object.assign(result, await pollGmailInbox());
    return NextResponse.json(result);
  } catch (error) {
    console.error('Relève Gmail', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'poll_failed' }, { status: 502 });
  }
}
