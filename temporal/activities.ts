/**
 * Activités Temporal : les seuls endroits où les workflows touchent au monde (base, Gmail, IA, navigateur).
 * Temporal les réessaie selon la politique du workflow ; elles sont idempotentes (clés uniques en base).
 */
import { db } from '@/lib/db/drizzle';
import { liveSyncDeps } from '@/lib/mailbox/run';
import { syncMailbox } from '@/lib/mailbox/sync';
import { executeMariagesSend } from '@/lib/mariages/run';
import type { MailboxSyncResult, MariagesSendInput, MariagesSendResult } from './shared';

export async function syncMailboxActivity(teamId: number, destinationId: number): Promise<MailboxSyncResult> {
  const stats = await syncMailbox(db as never, teamId, destinationId, liveSyncDeps());
  if (stats.status === 'erreur') throw new Error('Synchronisation Gmail en échec : nouvel essai programmé.');
  return { status: stats.status, read: stats.read, leads: stats.leads };
}

export async function sendViaMariagesNet(input: MariagesSendInput): Promise<MariagesSendResult> {
  return executeMariagesSend(input);
}

/** Le résultat est déjà enregistré par executeMariagesSend ; ici on garde seulement la trace des refus et délais. */
export async function recordMariagesOutcome(input: MariagesSendInput, result: MariagesSendResult): Promise<void> {
  if (result.status === 'refuse' || result.status === 'expire') {
    const { finishSend } = await import('@/lib/mariages/sends');
    await finishSend(db as never, input.teamId, input.draftId, result.status);
  }
}
