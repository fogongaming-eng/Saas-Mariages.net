import 'server-only';

import { and, asc, count, desc, eq, ilike, isNull, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { LEAD_STATUSES, destinations, leads, mailItems, quotes, workTasks, type Lead, type LeadStatus } from '@/lib/db/schema';
import { gmailLink } from '@/lib/google/data-tabs';
import { formatWeddingDate } from '@/lib/leads/render';
import { getLeadForTeam, getLeadMessages, updateLeadStatus } from '@/lib/leads/service';
import type { ContexteEquipe } from '@/lib/portail/acces';
import { nonLueSql } from '@/lib/portail/conversations';
import { outilsFiche } from '@/lib/portail/fiche';

// Demandes pour le portail : mêmes lectures que les pages `/dashboard/demandes` (filtre team_id, mêmes tris, même
// pagination), et le changement de statut passe par le service métier `updateLeadStatus` (agenda, relances).

export const TAILLE_PAGE = 25;

/** Ce que la liste et la fiche montrent d'une demande. Dates en ISO pour l'interface. */
function resume(lead: Lead) {
  return {
    id: lead.id,
    coupleName: lead.coupleName,
    email: lead.email,
    weddingDate: lead.weddingDate,
    dateLabel: formatWeddingDate(lead.weddingDate),
    location: lead.location,
    guests: lead.guests,
    budget: lead.budget,
    status: lead.status,
    source: lead.source,
    dateConflict: lead.dateConflict,
    followUpCount: lead.followUpCount,
    nextFollowUpAt: lead.nextFollowUpAt?.toISOString() ?? null,
    createdAt: lead.createdAt.toISOString(),
  };
}

export const filtreDemandesSchema = z.object({
  statut: z.enum(LEAD_STATUSES).nullable().catch(null),
  q: z.string().trim().max(100).nullable().catch(null).transform((valeur) => valeur || null),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type FiltreDemandes = z.infer<typeof filtreDemandesSchema>;

/** Une page de demandes de l'équipe, les plus récentes d'abord, avec le nombre de demandes par statut. */
export async function listerDemandes(teamId: number, filtre: FiltreDemandes) {
  const conditions: SQL[] = [eq(leads.teamId, teamId)];
  if (filtre.statut) conditions.push(eq(leads.status, filtre.statut));
  if (filtre.q) {
    const motif = `%${filtre.q}%`;
    conditions.push(or(ilike(leads.coupleName, motif), ilike(leads.email, motif), ilike(leads.location, motif))!);
  }
  const [lignes, parStatut, [{ value: total }]] = await Promise.all([
    // `nonLu` : même règle que la pastille de la barre latérale (lib/portail/conversations.ts).
    db.select({ lead: leads, nonLu: nonLueSql() }).from(leads).where(and(...conditions)).orderBy(desc(leads.createdAt))
      .limit(TAILLE_PAGE).offset((filtre.page - 1) * TAILLE_PAGE),
    db.select({ status: leads.status, value: count() }).from(leads).where(eq(leads.teamId, teamId)).groupBy(leads.status),
    db.select({ value: count() }).from(leads).where(and(...conditions)),
  ]);
  const compteurs = Object.fromEntries(LEAD_STATUSES.map((statut) => [statut, 0])) as Record<LeadStatus, number>;
  for (const ligne of parStatut) compteurs[ligne.status] = Number(ligne.value);
  return {
    demandes: lignes.map((ligne) => ({ ...resume(ligne.lead), nonLu: Boolean(ligne.nonLu) })),
    compteurs,
    tous: Object.values(compteurs).reduce((somme, valeur) => somme + valeur, 0),
    total: Number(total),
    page: filtre.page,
    pages: Math.max(1, Math.ceil(Number(total) / TAILLE_PAGE)),
  };
}

/** Fiche d'une demande de l'équipe, ou null si elle n'existe pas ou appartient à un autre prestataire. */
export async function ficheDemande(teamId: number, leadId: number) {
  const lead = await getLeadForTeam(teamId, leadId);
  if (!lead) return null;
  const [messages, devis, courriels, taches, boites, outils] = await Promise.all([
    getLeadMessages(teamId, lead.id),
    db.select().from(quotes).where(and(eq(quotes.teamId, teamId), eq(quotes.leadId, lead.id))).orderBy(desc(quotes.createdAt)).limit(20),
    // E-mails Gmail rattachés à la demande : seuls porteurs des noms de pièces jointes enregistrés.
    db.select({ gmailId: mailItems.gmailId, subject: mailItems.subject, attachments: mailItems.attachments, receivedAt: mailItems.receivedAt, createdAt: mailItems.createdAt, destinationId: mailItems.destinationId })
      .from(mailItems).where(and(eq(mailItems.teamId, teamId), eq(mailItems.leadId, lead.id))).orderBy(desc(mailItems.createdAt)).limit(50),
    db.select({ id: workTasks.id, title: workTasks.title, status: workTasks.status, kind: workTasks.kind, dueDate: workTasks.dueDate })
      .from(workTasks).where(and(eq(workTasks.teamId, teamId), eq(workTasks.leadId, lead.id), isNull(workTasks.deletedAt))).orderBy(asc(workTasks.status), asc(workTasks.dueDate)).limit(30),
    db.select({ id: destinations.id, config: destinations.config }).from(destinations).where(eq(destinations.teamId, teamId)),
    outilsFiche(teamId, lead),
  ]);
  // Boîte Gmail de chaque e-mail : le lien ouvre le message (et ses pièces jointes) dans le bon compte Google.
  const boiteDe = new Map(boites.map((boite) => [boite.id, boite.config.email ?? null]));
  const lienCourriel = (courriel: (typeof courriels)[number]) => {
    const boite = courriel.destinationId ? boiteDe.get(courriel.destinationId) : null;
    return boite ? gmailLink(boite, courriel.gmailId) : null;
  };
  const courrielDe = new Map(courriels.map((courriel) => [courriel.gmailId, courriel]));
  const piecesParMessage = new Map(courriels.filter((courriel) => courriel.attachments.length > 0).map((courriel) => [courriel.gmailId, courriel.attachments]));
  const message = (ligne: (typeof messages)[number]) => ({
    id: ligne.id,
    kind: ligne.kind,
    subject: ligne.subject,
    body: ligne.body,
    isFollowUp: ligne.isFollowUp,
    aiGenerated: ligne.aiGenerated,
    createdAt: ligne.createdAt.toISOString(),
    pieces: (ligne.externalId && piecesParMessage.get(ligne.externalId)) || [],
    lienGmail: (() => {
      const courriel = ligne.externalId ? courrielDe.get(ligne.externalId) : undefined;
      return courriel ? lienCourriel(courriel) : null;
    })(),
  });
  const brouillon = messages.find((ligne) => ligne.kind === 'draft');
  return {
    demande: {
      ...resume(lead),
      phone: lead.phone,
      message: lead.message,
      notes: lead.notes,
      signedAmount: lead.signedAmount,
      depositReceived: lead.depositReceived,
      sourceUrl: lead.sourceUrl,
      firstResponseAt: lead.firstResponseAt?.toISOString() ?? null,
      lastContactAt: lead.lastContactAt?.toISOString() ?? null,
      updatedAt: lead.updatedAt.toISOString(),
    },
    conversation: messages.filter((ligne) => ligne.kind !== 'draft').map(message),
    brouillon: brouillon ? message(brouillon) : null,
    devis: devis.map((ligne) => ({
      id: ligne.id, status: ligne.status, validUntil: ligne.validUntil, createdAt: ligne.createdAt.toISOString(),
      lignes: ligne.lines.map((l) => ({ nom: l.name, unite: l.unit, quantite: l.quantity, prixUnitaireCents: l.unitPriceCents, tva: l.vatRate })),
      sousTotalCents: ligne.subtotalCents, remisePourcent: ligne.discountPercent, remiseCents: ligne.discountCents, tvaCents: ligne.taxCents, totalCents: ligne.totalCents,
      pdf: `/api/quotes/${ligne.id}/pdf`,
    })),
    // Pièces jointes réellement enregistrées : noms de fichiers des e-mails Gmail rattachés à la demande.
    documents: courriels.flatMap((courriel) => courriel.attachments.map((nom) => ({ nom, objet: courriel.subject, date: (courriel.receivedAt ?? courriel.createdAt).toISOString(), lien: lienCourriel(courriel) }))),
    // Portée « équipe » : la tâche s'ouvre aussi quand elle est confiée à quelqu'un d'autre (comme l'ancienne fiche).
    taches: taches.map((tache) => ({ ...tache, lien: `/taches?portee=equipe&tache=${tache.id}` })),
    source: { code: lead.source, lien: lead.sourceUrl },
    relanceDue: Boolean(lead.nextFollowUpAt && lead.nextFollowUpAt <= new Date()),
    // Écrire et envoyer la réponse, faire un devis : tout se fait dans la fiche (refonte du 8 déc. 2026).
    outils,
  };
}

export const changementStatutSchema = z.object({
  statut: z.enum(LEAD_STATUSES),
  montantSigne: z.number().int().min(0).max(100_000_000).nullable().optional(),
});

/** Change le statut par le service métier (agenda et relances suivent), puis rend la fiche à jour. */
export async function changerStatut(contexte: Pick<ContexteEquipe, 'team' | 'user'>, leadId: number, entree: z.infer<typeof changementStatutSchema>) {
  const lead = await getLeadForTeam(contexte.team.id, leadId);
  if (!lead) return null;
  await updateLeadStatus(contexte.team, lead, entree.statut, entree.montantSigne ?? null, contexte.user.id);
  return ficheDemande(contexte.team.id, leadId);
}
