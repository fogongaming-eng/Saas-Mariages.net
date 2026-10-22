import 'server-only';

import { homedir } from 'node:os';
import { join } from 'node:path';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leadMessages, leads, mariagesSends, teams } from '@/lib/db/schema';
import { recordSentMessage } from '@/lib/leads/service';
import { signalLead } from '@/lib/workflows/lead';
import type { MariagesSendInput, MariagesSendResult } from '@/temporal/shared';
import { localMariagesAgentEnabled, sendOnMariagesNet } from './robot';
import { claimSend, finishSend, reserveSend, retrySend } from './sends';
import { temporalIsRequired } from '@/temporal/connection';

/** Profil navigateur du robot : hors du projet, sur l'ordinateur du prestataire (sa session Mariages.net). */
export const robotProfileDir = () => process.env.MARIAGES_PROFILE_DIR || join(homedir(), '.aumatly', 'mariages-net');
/** Au moins 30 secondes entre deux envois d'un même prestataire : un rythme humain, jamais une rafale. */
const MIN_GAP_MS = 30_000;

/** Le robot poste la réponse validée. Appelé par l'activité Temporal, ou directement en repli. */
export async function executeMariagesSend(input: MariagesSendInput): Promise<MariagesSendResult> {
  const { teamId, leadId, draftId } = input;
  if (!localMariagesAgentEnabled()) {
    await finishSend(db as never, teamId, draftId, 'a_terminer', 'agent_local_requis');
    return { status: 'a_terminer', reason: 'agent_local_requis' };
  }
  const [lead] = await db.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.teamId, teamId))).limit(1);
  const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  const [draft] = await db.select().from(leadMessages)
    .where(and(eq(leadMessages.id, draftId), eq(leadMessages.teamId, teamId), eq(leadMessages.leadId, leadId), eq(leadMessages.kind, 'draft'))).limit(1);
  if (!lead || !team || !draft) { await finishSend(db as never, teamId, draftId, 'erreur', 'Brouillon introuvable'); return { status: 'a_terminer', reason: 'brouillon_introuvable' }; }
  if (!lead.sourceUrl) { await finishSend(db as never, teamId, draftId, 'a_terminer', 'lien_absent'); return { status: 'a_terminer', reason: 'lien_absent' }; }
  if (!(await claimSend(db as never, teamId, draftId))) return { status: 'a_terminer', reason: 'deja_en_cours' };

  const [previous] = await db.select({ at: mariagesSends.updatedAt }).from(mariagesSends)
    .where(and(eq(mariagesSends.teamId, teamId), eq(mariagesSends.status, 'envoye'))).orderBy(desc(mariagesSends.updatedAt)).limit(1);
  const wait = previous ? MIN_GAP_MS - (Date.now() - previous.at.getTime()) : 0;
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));

  try {
    const outcome = await sendOnMariagesNet({
      url: lead.sourceUrl, body: draft.body, profileDir: robotProfileDir(), autoSubmit: process.env.MARIAGES_ENVOI !== 'manuel',
    });
    if (outcome.status === 'envoye') {
      // Enregistré comme envoyé seulement après vérification sur la page.
      await recordSentMessage(team, lead, { subject: draft.subject, body: draft.body, isFollowUp: draft.isFollowUp, aiGenerated: draft.aiGenerated }, null);
      await db.delete(leadMessages).where(and(eq(leadMessages.id, draftId), eq(leadMessages.teamId, teamId)));
      await finishSend(db as never, teamId, draftId, 'envoye');
      return { status: 'envoye' };
    }
    await finishSend(db as never, teamId, draftId, 'a_terminer', outcome.reason);
    return outcome;
  } catch (error) {
    await finishSend(db as never, teamId, draftId, 'erreur', error instanceof Error ? error.message : 'erreur du robot');
    return { status: 'a_terminer', reason: 'erreur_robot' };
  }
}

/**
 * Clic « Envoyer sur Mariages.net » = la validation humaine. Démarre le workflow (déjà validé) ou, sans Temporal,
 * lance le robot directement. Renvoie ce qui a été fait, pour l'affichage.
 */
export async function requestMariagesSend(p: { teamId: number; leadId: number; userId: number }, runLater: (task: () => Promise<unknown>) => void) {
  if (!localMariagesAgentEnabled()) {
    return {
      ok: false as const,
      error: 'L’envoi robot Mariages.net est désactivé sur ce serveur hébergé. Utilisez votre propre session Mariages.net pour envoyer la réponse.',
    };
  }
  const [draft] = await db.select().from(leadMessages)
    .where(and(eq(leadMessages.leadId, p.leadId), eq(leadMessages.teamId, p.teamId), eq(leadMessages.kind, 'draft'))).limit(1);
  if (!draft) return { ok: false as const, error: 'Aucun brouillon à envoyer.' };
  const reserved = await reserveSend(db as never, { teamId: p.teamId, leadId: p.leadId, draftId: draft.id, userId: p.userId });
  if (!reserved.created) {
    if (['envoye', 'en_cours'].includes(reserved.send.status)) return { ok: false as const, error: reserved.send.status === 'envoye' ? 'Cette réponse est déjà partie.' : 'Envoi déjà en cours.' };
    await retrySend(db as never, p.teamId, draft.id);
  }
  const input: MariagesSendInput = { teamId: p.teamId, leadId: p.leadId, draftId: draft.id };
  // Avec Temporal : la validation est un signal au cycle de vie de la demande, qui envoie puis attend le couple.
  try {
    if (await signalLead(p.teamId, p.leadId, 'valider', ['mariages'])) return { ok: true as const, engine: 'temporal' as const };
  } catch (error) {
    if (temporalIsRequired()) {
      await finishSend(db as never, p.teamId, draft.id, 'erreur', 'temporal_indisponible');
      console.error('Envoi Mariages.net non démarré : Temporal obligatoire indisponible', error instanceof Error ? error.message : error);
      return { ok: false as const, error: 'Temporal est indisponible. Aucun envoi n’a été lancé ; relancez après avoir rétabli le service.' };
    }
    throw error;
  }
  runLater(() => executeMariagesSend(input));
  return { ok: true as const, engine: 'direct' as const };
}
