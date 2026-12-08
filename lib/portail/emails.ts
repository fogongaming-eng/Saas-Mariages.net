import 'server-only';

import { and, count, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { leads, MAIL_CATEGORIES, mailItems, mailboxSyncs, type MailCategory, type Team } from '@/lib/db/schema';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import { GoogleConnectionError, googleAccessForDestination, googleAccessForTeam } from '@/lib/google/connection';
import { htmlToText, parseLeadEmail } from '@/lib/leads/parse-email';
import { createLead } from '@/lib/leads/service';
import { mailActivity, parisDay } from '@/lib/mailbox/activity';
import { addDays } from '@/lib/mailbox/heatmap';
import { GmailApiError, GmailAuthError, gmailClient } from '@/lib/mailbox/gmail-api';
import { planMailboxRefresh, refreshMessage } from '@/lib/mailbox/refresh';
import { refreshMailboxes } from '@/lib/mailbox/start';
import { CATEGORY_LABELS, LABELS } from '@/lib/mailbox/triage-labels';

// E-mails dans la nouvelle interface (refonte du 8 déc. 2026, remplace /dashboard/emails) : les e-mails triés de
// l'espace (catégories, recherche, jour, mode de tri, à vérifier), leur contenu relu dans Gmail (Aumatly ne stocke pas
// les messages), la requalification et l'actualisation du tri. Le tri ne fait que poser des libellés : aucun e-mail
// n'est envoyé, archivé ni supprimé (CLAUDE.md).

export const PAR_PAGE = 25;
const TEXTE_MAX = 20_000;

export const filtreEmailsSchema = z.object({
  categorie: z.enum(MAIL_CATEGORIES).nullable().catch(null),
  q: z.string().trim().max(100).catch(''),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  jour: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().catch(null),
  verifier: z.boolean().catch(false),
  tri: z.enum(['regle', 'ia']).nullable().catch(null),
});
export type FiltreEmails = z.infer<typeof filtreEmailsSchema>;

/** Les e-mails de l'espace pour un filtre, avec les compteurs de chaque catégorie et l'activité des derniers jours. */
export async function listerEmails(teamId: number, filtre: FiltreEmails) {
  const recu = sql<Date>`coalesce(${mailItems.receivedAt}, ${mailItems.createdAt})`;
  const conditions: SQL[] = [eq(mailItems.teamId, teamId)];
  if (filtre.categorie) conditions.push(eq(mailItems.category, filtre.categorie));
  if (filtre.q) conditions.push(or(ilike(mailItems.sender, `%${filtre.q}%`), ilike(mailItems.subject, `%${filtre.q}%`))!);
  if (filtre.jour) conditions.push(sql`${parisDay} = ${filtre.jour}`);
  if (filtre.verifier) conditions.push(or(eq(mailItems.decidedBy, 'defaut'), eq(mailItems.labeled, false))!);
  if (filtre.tri) conditions.push(eq(mailItems.decidedBy, filtre.tri));
  const [categories, [tous], [correspondants], lignes, activite, decisions, [aVerifier], [connexion]] = await Promise.all([
    db.select({ categorie: mailItems.category, nombre: count() }).from(mailItems).where(eq(mailItems.teamId, teamId)).groupBy(mailItems.category),
    db.select({ nombre: count() }).from(mailItems).where(eq(mailItems.teamId, teamId)),
    db.select({ nombre: count() }).from(mailItems).where(and(...conditions)),
    db.select({
      id: mailItems.id, expediteur: mailItems.sender, objet: mailItems.subject, recuLe: mailItems.receivedAt, creeLe: mailItems.createdAt,
      categorie: mailItems.category, decidePar: mailItems.decidedBy, raison: mailItems.reason, etiquete: mailItems.labeled,
      demandeId: leads.id, demandeNom: leads.coupleName,
    }).from(mailItems)
      .leftJoin(leads, and(eq(leads.id, mailItems.leadId), eq(leads.teamId, teamId)))
      .where(and(...conditions))
      .orderBy(desc(recu), desc(mailItems.id))
      .limit(PAR_PAGE).offset((filtre.page - 1) * PAR_PAGE),
    mailActivity(teamId),
    db.select({ decision: mailItems.decidedBy, nombre: count() }).from(mailItems).where(eq(mailItems.teamId, teamId)).groupBy(mailItems.decidedBy),
    db.select({ nombre: count() }).from(mailItems)
      .where(and(eq(mailItems.teamId, teamId), or(eq(mailItems.decidedBy, 'defaut'), eq(mailItems.labeled, false)))),
    db.select({ email: mailboxSyncs.email, derniereSynchro: mailboxSyncs.lastSyncAt }).from(mailboxSyncs)
      .where(eq(mailboxSyncs.teamId, teamId)).orderBy(sql`${mailboxSyncs.lastSyncAt} desc nulls last`).limit(1),
  ]);
  const nombre = (valeur: MailCategory) => Number(categories.find((ligne) => ligne.categorie === valeur)?.nombre ?? 0);
  const total = Number(correspondants?.nombre ?? 0);
  return {
    filtre,
    total: Number(tous?.nombre ?? 0),
    correspondants: total,
    pages: Math.max(1, Math.ceil(total / PAR_PAGE)),
    categories: MAIL_CATEGORIES.map((cle) => ({ cle, libelle: CATEGORY_LABELS[cle], libelleGmail: LABELS[cle], nombre: nombre(cle) })),
    decisions: {
      regle: Number(decisions.find((ligne) => ligne.decision === 'regle')?.nombre ?? 0),
      ia: Number(decisions.find((ligne) => ligne.decision === 'ia')?.nombre ?? 0),
      aVerifier: Number(aVerifier?.nombre ?? 0),
    },
    connexion: connexion ? { email: connexion.email, derniereSynchro: connexion.derniereSynchro?.toISOString() ?? null } : null,
    // Les 30 derniers jours (heure de Paris), jours sans e-mail compris : un jour se clique pour filtrer la liste.
    jours: Array.from({ length: 30 }, (_, index) => {
      const jour = addDays(activite.today, index - 29);
      return { jour, total: activite.days.find((ligne) => ligne.day === jour)?.total ?? 0 };
    }),
    emails: lignes.map((ligne) => ({
      id: ligne.id, expediteur: ligne.expediteur, objet: ligne.objet, recu: (ligne.recuLe ?? ligne.creeLe).toISOString(),
      categorie: ligne.categorie, decidePar: ligne.decidePar, raison: ligne.raison, etiquete: ligne.etiquete,
      demande: ligne.demandeId ? { id: ligne.demandeId, nom: ligne.demandeNom ?? '' } : null,
    })),
  };
}

/** Le contenu d'un e-mail, relu dans Gmail avec la connexion du prestataire ; `erreurTexte` dit pourquoi s'il manque. */
export async function lireEmail(contexte: Pick<ContexteEquipe, 'team'>, id: number): Promise<Resultat<{
  email: { id: number; objet: string | null; expediteur: string | null; categorie: MailCategory; raison: string | null; demande: { id: number; nom: string } | null; texte: string | null; erreurTexte: string | null };
}>> {
  const teamId = contexte.team.id;
  const [ligne] = await db.select({ item: mailItems, demandeNom: leads.coupleName }).from(mailItems)
    .leftJoin(leads, and(eq(leads.id, mailItems.leadId), eq(leads.teamId, teamId)))
    .where(and(eq(mailItems.id, id), eq(mailItems.teamId, teamId))).limit(1);
  if (!ligne) return { ok: false, erreur: 'E-mail introuvable dans votre espace.', statut: 404 };
  const item = ligne.item;
  let texte: string | null = null;
  let erreurTexte: string | null = null;
  if (!item.gmailId) {
    erreurTexte = 'Cet e-mail n’a pas d’identifiant Gmail : son contenu ne peut pas être relu.';
  } else {
    try {
      const acces = item.destinationId ? await googleAccessForDestination(teamId, item.destinationId, 'gmail') : await googleAccessForTeam(teamId, 'gmail');
      const message = await gmailClient(acces.accessToken).get(item.gmailId);
      const brut = (message.text?.trim() || (message.html ? htmlToText(message.html) : '')).trim();
      if (brut) texte = brut.length > TEXTE_MAX ? `${brut.slice(0, TEXTE_MAX)}\n\n[… message tronqué]` : brut;
      else erreurTexte = 'Ce message ne contient pas de texte lisible (image ou pièce jointe seulement).';
    } catch (cause) {
      if (cause instanceof GoogleConnectionError || cause instanceof GmailAuthError) erreurTexte = 'La connexion Google doit être renouvelée pour relire ce message.';
      else if (cause instanceof GmailApiError && cause.status === 404) erreurTexte = 'Ce message n’existe plus dans Gmail (supprimé ou déplacé).';
      else erreurTexte = 'Gmail n’a pas répondu. Réessayez dans un instant.';
    }
  }
  return {
    ok: true,
    email: {
      id: item.id, objet: item.subject, expediteur: item.sender, categorie: item.category, raison: item.reason,
      demande: item.leadId ? { id: item.leadId, nom: ligne.demandeNom ?? '' } : null, texte, erreurTexte,
    },
  };
}

export const requalificationSchema = z.object({ categorie: z.enum(MAIL_CATEGORIES) });

/** Changer la catégorie d'un e-mail ; « Demandes » sans fiche crée la fiche (idempotent : même clé que le tri). */
export async function requalifierEmail(contexte: Pick<ContexteEquipe, 'team'>, id: number, categorie: MailCategory): Promise<Resultat<{ demandeId: number | null }>> {
  const teamId = contexte.team.id;
  const [item] = await db.select().from(mailItems).where(and(eq(mailItems.id, id), eq(mailItems.teamId, teamId))).limit(1);
  if (!item) return { ok: false, erreur: 'E-mail introuvable dans votre espace.', statut: 404 };
  await db.update(mailItems).set({ category: categorie }).where(and(eq(mailItems.id, id), eq(mailItems.teamId, teamId)));
  if (categorie !== 'demande' || item.leadId) return { ok: true, demandeId: item.leadId };
  return { ok: true, demandeId: await demandeDepuisEmail(contexte.team, item) };
}

async function demandeDepuisEmail(team: Team, item: typeof mailItems.$inferSelect): Promise<number | null> {
  const donnees = parseLeadEmail({ from: item.sender ?? '', subject: item.subject ?? '', text: '' });
  const lead = await createLead(team, {
    coupleName: donnees.coupleName, email: donnees.email, phone: donnees.phone, weddingDate: donnees.weddingDate,
    guests: donnees.guests, location: donnees.location, budget: donnees.budget, message: donnees.message, sourceUrl: donnees.sourceUrl,
  }, { source: donnees.fromMariagesNet ? 'mariages_net' : 'email', externalId: item.gmailId ? `mail:${item.gmailId}` : null });
  const leadId = lead?.id ?? null;
  if (leadId) await db.update(mailItems).set({ leadId }).where(and(eq(mailItems.id, item.id), eq(mailItems.teamId, team.id)));
  return leadId;
}

/** « Actualiser » : avance le prochain passage du tri Gmail des boîtes de l'espace (lancé en arrière-plan). */
export async function actualiserEmails(contexte: Pick<ContexteEquipe, 'team'>, plusTard: (tache: () => Promise<unknown>) => void) {
  const plan = await planMailboxRefresh(db as never, contexte.team.id);
  const lancer = plan.filter((ligne) => ligne.result === 'lance').map((ligne) => ligne.destinationId);
  if (lancer.length) await refreshMailboxes(contexte.team.id, lancer, plusTard);
  return refreshMessage(plan);
}
