'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { aiConfigured } from '@/lib/ai/draft';
import { documentReportWithControl, documentDraftWithControl } from '@/lib/control/document-agent';
import { drizzleControlStore } from '@/lib/control/store';
import { requireTeam } from '@/lib/team';
import { consumeUsage, getLeadForTeam, getLeadMessages, releaseUsage } from '@/lib/leads/service';
import { planForTeam } from '@/lib/plans';
import { googleDocumentsForTeam, readGoogleDocumentForTeam, saveGoogleDocumentForTeam } from '@/lib/google/documents';

export type GoogleDocumentActionState = {
  error?: string;
  success?: string;
  suggestion?: string;
  runId?: number;
};

const saveSchema = z.object({
  destinationId: z.coerce.number().int().positive(),
  content: z.string().max(100_000, 'Le document dépasse la taille maximale de 100 000 caractères.'),
});

export async function saveGoogleDocumentAction(_: GoogleDocumentActionState, formData: FormData): Promise<GoogleDocumentActionState> {
  const { team } = await requireTeam();
  const parsed = saveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Document invalide.' };
  try {
    await saveGoogleDocumentForTeam(team.id, parsed.data.destinationId, parsed.data.content);
    revalidatePath('/dashboard/documents');
    return { success: 'Document enregistré dans Google Docs.' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Google Docs n’a pas confirmé l’enregistrement.' };
  }
}

const reportSchema = z.object({
  destinationId: z.coerce.number().int().positive(),
  leadId: z.coerce.number().int().positive(),
  requestKey: z.string().uuid(),
});

export async function generateGoogleDocumentReportAction(_: GoogleDocumentActionState, formData: FormData): Promise<GoogleDocumentActionState> {
  const { team } = await requireTeam();
  const parsed = reportSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: 'Choisissez une demande et réessayez.' };
  if (!aiConfigured()) return { error: 'L’IA n’est pas configurée sur ce serveur. Le document reste éditable manuellement.' };

  const [lead, documents] = await Promise.all([
    getLeadForTeam(team.id, parsed.data.leadId),
    googleDocumentsForTeam(team.id),
  ]);
  if (!lead) return { error: 'Cette demande est introuvable dans votre espace.' };
  if (!documents.some((document: any) => document.destinationId === parsed.data.destinationId)) {
    return { error: 'Ce document Google n’est pas relié à votre espace.' };
  }

  const plan = planForTeam(team);
  if (!(await consumeUsage(team.id, 'aiDrafts', plan.aiDraftsPerMonth))) {
    return { error: `Vous avez utilisé vos ${plan.aiDraftsPerMonth} réponses IA du mois (forfait ${plan.name}).` };
  }
  let keepUsage = false;
  try {
    const messages = await getLeadMessages(team.id, lead.id);
    const result = await documentReportWithControl(drizzleControlStore(db), {
      teamId: team.id,
      leadId: lead.id,
      coupleName: lead.coupleName,
      weddingDate: lead.weddingDate,
      location: lead.location,
      guests: lead.guests,
      budget: lead.budget,
      messages: messages.map(({ kind, body, createdAt }) => ({ kind, body, createdAt })),
      idempotencyKey: `manuel:compte-rendu:${team.id}:${lead.id}:${parsed.data.requestKey}`,
    });
    if (!result.ok) return { error: result.error };
    keepUsage = true;
    return {
      success: 'Brouillon IA ajouté à l’éditeur. Relisez-le avant de l’enregistrer.',
      suggestion: result.text,
      runId: result.runId,
    };
  } finally {
    if (!keepUsage) await releaseUsage(team.id, 'aiDrafts');
  }
}
const draftSchema = z.object({
  destinationId: z.coerce.number().int().positive(),
  directives: z.string().trim().min(1, 'Rédigez vos directives avant de lancer la rédaction.').max(4000, 'Les directives sont trop longues.'),
  requestKey: z.string().uuid(),
});

export async function generateGoogleDocumentDraftAction(_: GoogleDocumentActionState, formData: FormData): Promise<GoogleDocumentActionState> {
  const { team } = await requireTeam();
  const parsed = draftSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Directives invalides.' };
  if (!aiConfigured()) return { error: 'L’IA n’est pas configurée sur ce serveur. Le document reste éditable manuellement.' };

  const documents = await googleDocumentsForTeam(team.id);
  if (!documents.some((document: any) => document.destinationId === parsed.data.destinationId)) {
    return { error: 'Ce document Google n’est pas relié à votre espace.' };
  }

  const plan = planForTeam(team);
  if (!(await consumeUsage(team.id, 'aiDrafts', plan.aiDraftsPerMonth))) {
    return { error: `Vous avez utilisé vos ${plan.aiDraftsPerMonth} réponses IA du mois (forfait ${plan.name}).` };
  }
  let keepUsage = false;
  try {
    let currentContent = '';
    try {
      const doc = await readGoogleDocumentForTeam(team.id, parsed.data.destinationId);
      currentContent = doc.content ?? '';
    } catch {
      currentContent = '';
    }
    const result = await documentDraftWithControl(drizzleControlStore(db), {
      teamId: team.id,
      destinationId: parsed.data.destinationId,
      directives: parsed.data.directives,
      currentContent,
      idempotencyKey: `manuel:redaction:${team.id}:${parsed.data.destinationId}:${parsed.data.requestKey}`,
    });
    if (!result.ok) return { error: result.error };
    keepUsage = true;
    return {
      success: 'Brouillon IA ajouté à l’éditeur. Relisez-le avant de l’enregistrer.',
      suggestion: result.text,
      runId: result.runId,
    };
  } finally {
    if (!keepUsage) await releaseUsage(team.id, 'aiDrafts');
  }
}
