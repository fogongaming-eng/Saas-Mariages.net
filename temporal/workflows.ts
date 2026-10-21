/**
 * Workflows Temporal d'Aumatly. Code déterministe uniquement : aucun appel réseau, aucune base, aucune IA ici.
 * Tout effet passe par une activité (temporal/activities.ts), rejouée et réessayée par Temporal.
 */
import { condition, continueAsNew, defineQuery, defineSignal, proxyActivities, setHandler } from '@temporalio/workflow';
import type * as activities from './activities';
import type { MailboxSyncResult, MariagesSendInput, MariagesSendResult } from './shared';

const { syncMailboxActivity } = proxyActivities<typeof activities>({
  startToCloseTimeout: '5 minutes',
  retry: { initialInterval: '30 seconds', backoffCoefficient: 2, maximumInterval: '10 minutes', maximumAttempts: 5 },
});
const { recordMariagesOutcome, sendViaMariagesNet } = proxyActivities<typeof activities>({
  // Le robot attend que le pro se connecte s'il le faut : jusqu'à 15 minutes, une seule tentative (jamais deux envois).
  startToCloseTimeout: '15 minutes',
  retry: { maximumAttempts: 1 },
});

export const syncNowSignal = defineSignal('synchroniserMaintenant');
export const lastSyncQuery = defineQuery<MailboxSyncResult | null>('derniereSynchro');

/**
 * Boîte Gmail d'un prestataire : trie les nouveaux e-mails toutes les 2 minutes, tant que Google l'autorise.
 * S'arrête si l'accès est retiré (le pro reconnecte → un nouveau workflow démarre).
 */
export async function mailboxWorkflow(teamId: number, destinationId: number, intervalMinutes = 2): Promise<MailboxSyncResult | null> {
  let wake = false;
  let last: MailboxSyncResult | null = null;
  setHandler(syncNowSignal, () => { wake = true; });
  setHandler(lastSyncQuery, () => last);
  for (let round = 0; round < 200; round++) {
    wake = false;
    last = await syncMailboxActivity(teamId, destinationId);
    if (last.status === 'a_reconnecter' || last.status === 'non_connecte') return last;
    await condition(() => wake, `${intervalMinutes} minutes`);
  }
  // Historique borné : on repart sur un workflow neuf, même identifiant.
  return continueAsNew<typeof mailboxWorkflow>(teamId, destinationId, intervalMinutes);
}

export const approveSignal = defineSignal('valider');
export const rejectSignal = defineSignal('refuser');

/**
 * Réponse à envoyer sur Mariages.net : rien ne part sans la validation explicite du prestataire dans Aumatly.
 * Ensuite seulement, le robot (Playwright) remplit et envoie, et le résultat est vérifié et enregistré.
 */
export async function mariagesReplyWorkflow(input: MariagesSendInput): Promise<MariagesSendResult> {
  let decision: 'valider' | 'refuser' | null = null;
  setHandler(approveSignal, () => { decision ??= 'valider'; });
  setHandler(rejectSignal, () => { decision ??= 'refuser'; });
  const decided = await condition(() => decision !== null, '7 days');
  let result: MariagesSendResult;
  if (!decided) result = { status: 'expire' };
  else if (decision === 'refuser') result = { status: 'refuse' };
  else result = await sendViaMariagesNet(input);
  await recordMariagesOutcome(input, result);
  return result;
}

