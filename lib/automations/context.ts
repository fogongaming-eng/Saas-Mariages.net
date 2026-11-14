import 'server-only';

import { emailConfigured } from '@/lib/email';
import { aiAutoSendAllowed } from '@/lib/leads/service';
import type { Plan } from '@/lib/plans';
import type { AutomationContext } from './catalog';

/** Ce qui rend chaque automatisation possible ici : envoi d'e-mails du serveur, profil de l'agent de rédaction, offre. */
export async function automationContext(plan: Pick<Plan, 'autoFollowUp'>): Promise<AutomationContext> {
  return { emailReady: emailConfigured(), autoSendAllowed: await aiAutoSendAllowed(), followUpAllowed: plan.autoFollowUp };
}
