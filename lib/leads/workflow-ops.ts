import 'server-only';

import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leadMessages, leads, teams } from '@/lib/db/schema';
import { aiConfigured } from '@/lib/ai/draft';
import { emitLeadEvent } from '@/lib/connector/notify';
import { emailConfigured } from '@/lib/email';
import { createAiDraft, sendLeadEmail } from '@/lib/leads/service';
import { nextDraftMode } from '@/lib/leads/render';
import { executeMariagesSend } from '@/lib/mariages/run';
import { reserveSend } from '@/lib/mariages/sends';
import { planForTeam } from '@/lib/plans';
import type { DraftResult, LeadSnapshot } from '@/temporal/lead-logic';

/**
 * Opérations du cycle de vie d'une demande, appelées par les activités Temporal.
 * Toutes filtrent sur team_id et sont rejouables sans effet double (clés d'idempotence, brouillon unique).
 */
async function load(teamId: number, leadId: number) {
  const [lead] = await db.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.teamId, teamId))).limit(1);
  const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!lead || !team) throw new Error('Demande introuvable');
  return { lead, team };
}

export async function leadSnapshot(teamId: number, leadId: number): Promise<LeadSnapshot> {
  const { lead, team } = await load(teamId, leadId);
  const messages = await db.select({ kind: leadMessages.kind, createdAt: leadMessages.createdAt, isFollowUp: leadMessages.isFollowUp })
    .from(leadMessages).where(and(eq(leadMessages.leadId, leadId), eq(leadMessages.teamId, teamId)));
  const draft = messages.find((m) => m.kind === 'draft');
  const conversation = messages.filter((m) => m.kind !== 'draft').sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const plan = planForTeam(team);
  // Un brouillon écrit avant le dernier message du couple est périmé : on en prépare un nouveau.
  const last = conversation.at(-1);
  const staleDraft = Boolean(draft && last?.kind === 'received' && last.createdAt > draft.createdAt);
  return {
    closed: lead.status === 'gagne' || lead.status === 'perdu',
    hasDraft: Boolean(draft) && !staleDraft,
    draftIsFollowUp: draft?.isFollowUp ?? false,
    nextMode: nextDraftMode(conversation),
    lastKind: (conversation.at(-1)?.kind as 'received' | 'sent' | undefined) ?? null,
    channel: lead.sourceUrl ? 'mariages' : lead.email && emailConfigured() ? 'email' : 'manuel',
    aiReady: aiConfigured(),
    autoDraft: team.autoDraft || team.autoReply,
    autoReply: team.autoReply,
    autoFollowUp: team.autoFollowUp && plan.autoFollowUp,
    canEmail: Boolean(lead.email) && emailConfigured(),
    dateConflict: lead.dateConflict,
    followUpInMs: lead.nextFollowUpAt ? lead.nextFollowUpAt.getTime() - Date.now() : null,
  };
}

export async function prepareLeadDraft(teamId: number, leadId: number, mode: 'reponse' | 'relance', key: string): Promise<DraftResult> {
  const { lead, team } = await load(teamId, leadId);
  const result = await createAiDraft(team, lead, mode, undefined, { idempotencyKey: key });
  if (!result.ok) {
    // Même clé déjà exécutée (reprise après panne) : le brouillon existe peut-être déjà.
    const [existing] = await db.select({ id: leadMessages.id }).from(leadMessages)
      .where(and(eq(leadMessages.leadId, leadId), eq(leadMessages.teamId, teamId), eq(leadMessages.kind, 'draft'))).limit(1);
    return { ok: Boolean(existing), autoSendAllowed: false, checks: existing ? 1 : 0 };
  }
  return { ok: true, autoSendAllowed: Boolean(result.autoSendAllowed), checks: result.checks.length };
}

export async function notifyLead(teamId: number, leadId: number, type: 'draft.ready' | 'followup.due') {
  const { lead, team } = await load(teamId, leadId);
  const [draft] = await db.select().from(leadMessages).where(and(eq(leadMessages.leadId, leadId), eq(leadMessages.teamId, teamId), eq(leadMessages.kind, 'draft'))).limit(1);
  await emitLeadEvent(team, lead, type, draft ? { draft: { subject: draft.subject ?? '', body: draft.body } } : undefined);
}

export async function remindPro(teamId: number, leadId: number, count: number) {
  const { lead, team } = await load(teamId, leadId);
  if (lead.status === 'gagne' || lead.status === 'perdu') return;
  await emitLeadEvent(team, { ...lead, notes: `Rappel n°${count} : une réponse attend votre validation.` }, 'draft.ready');
}

/** Envoie le brouillon validé. Mariages.net : le robot ; e-mail : la boîte d'envoi d'Aumatly. */
export async function sendLeadDraft(teamId: number, leadId: number, channel: 'mariages' | 'email'): Promise<{ status: 'envoye' | 'a_terminer' | 'erreur'; reason?: string }> {
  const { lead, team } = await load(teamId, leadId);
  const [draft] = await db.select().from(leadMessages).where(and(eq(leadMessages.leadId, leadId), eq(leadMessages.teamId, teamId), eq(leadMessages.kind, 'draft'))).limit(1);
  if (!draft) return { status: 'envoye', reason: 'déjà parti' }; // brouillon consommé : l'envoi a déjà eu lieu
  if (channel === 'mariages') {
    await reserveSend(db as never, { teamId, leadId, draftId: draft.id, userId: null });
    const result = await executeMariagesSend({ teamId, leadId, draftId: draft.id });
    return result.status === 'envoye' ? { status: 'envoye' } : { status: 'a_terminer', reason: 'reason' in result ? result.reason : result.status };
  }
  const sent = await sendLeadEmail(team, lead, { subject: draft.subject ?? `Votre demande — ${team.name}`, body: draft.body, isFollowUp: draft.isFollowUp, aiGenerated: draft.aiGenerated }, null);
  return sent.ok ? { status: 'envoye' } : { status: 'erreur', reason: sent.error };
}
