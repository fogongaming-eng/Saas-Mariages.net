import 'server-only';

import { temporalClient } from './client';
import { TASK_QUEUE, leadWorkflowId } from '@/temporal/shared';
import { temporalIsRequired } from '@/temporal/connection';

/**
 * Pont entre l'application et le cycle de vie Temporal d'une demande. Toujours « au mieux » : si Temporal ne tourne
 * pas, l'application continue en mode direct et ces fonctions renvoient false.
 */
export async function startLeadWorkflow(teamId: number, leadId: number): Promise<boolean> {
  const client = await temporalClient();
  if (!client) return false;
  try {
    await client.workflow.start('leadLifecycleWorkflow', {
      taskQueue: TASK_QUEUE, workflowId: leadWorkflowId(leadId), args: [teamId, leadId],
      workflowIdConflictPolicy: 'USE_EXISTING',
    });
    return true;
  } catch (error) {
    console.error('Temporal : cycle de la demande non démarré', error instanceof Error ? error.message : error);
    if (temporalIsRequired()) throw error;
    return false;
  }
}

export type LeadSignal = 'valider' | 'envoye' | 'coupleARepondu' | 'nouveauBrouillon' | 'cloturer';

/** Prévient le workflow de la demande ; le démarre au besoin (le signal est alors traité dès le début). */
export async function signalLead(teamId: number, leadId: number, signal: LeadSignal, args: unknown[] = []): Promise<boolean> {
  const client = await temporalClient();
  if (!client) return false;
  try {
    await client.workflow.signalWithStart('leadLifecycleWorkflow', {
      taskQueue: TASK_QUEUE, workflowId: leadWorkflowId(leadId), args: [teamId, leadId],
      signal, signalArgs: args, workflowIdConflictPolicy: 'USE_EXISTING',
    });
    return true;
  } catch (error) {
    console.error(`Temporal : signal « ${signal} » non transmis`, error instanceof Error ? error.message : error);
    if (temporalIsRequired()) throw error;
    return false;
  }
}
