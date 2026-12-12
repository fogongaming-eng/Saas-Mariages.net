import 'server-only';

import { and, eq, gte, isNull, ne, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { leads, quotes, workTasks } from '@/lib/db/schema';
import type { ContexteEquipe } from '@/lib/portail/acces';

// Chiffres de chaque espace métier (mission du 12 déc. 2026, phase 4), en tête des pages Demandes, Devis, Clients et
// Tâches ; l'onglet Statistiques garde la synthèse. Fenêtre glissante de 30 jours, et les 30 jours d'avant pour les
// chiffres qui se comparent. Mêmes définitions que l'accueil, la liste « à faire » et les statistiques :
// - demandes : reçues (date de réception) ; délai moyen de première réponse des demandes reçues sur la fenêtre ; en
//   attente (statut « Nouveau ») ; à relancer (répondue ou devis envoyé, relance arrivée à échéance) ;
// - devis : envoyés sur la fenêtre (hors brouillons) et montant proposé ; acceptés et refusés : demandes ayant reçu un
//   devis, passées en « Signé » ou « Perdu » sur la fenêtre ; taux de conversion ; montant en jeu : dernier devis
//   envoyé de chaque demande encore ouverte ;
// - clients : nouveaux (reçus sur la fenêtre), prospects (demandes ouvertes), actifs (signés, mariage à venir ou sans
//   date), total ;
// - tâches, les miennes ou toute l'équipe comme la page : à faire, en cours, en retard (échéance passée, ou placée au
//   planning pour finir après l'échéance), terminées sur la fenêtre.
// Lecture seule, filtrée par team_id, sans appel à un modèle.

export const ESPACES = ['demandes', 'devis', 'clients', 'taches'] as const;
export type Espace = (typeof ESPACES)[number];
export const chiffresEspaceSchema = z.object({
  espace: z.enum(ESPACES),
  /** Tâches seulement : les miennes (que je réalise ou que j'ai confiées) ou toute l'équipe. */
  portee: z.enum(['moi', 'equipe']).catch('moi'),
});

const JOURS = 30;
const JOUR = 86_400_000;
const ouverte = (statut: string) => statut !== 'gagne' && statut !== 'perdu';
const dans = (date: Date | null, debut: Date, fin: Date) => date !== null && date >= debut && date < fin;
/** Moyenne de délais en minutes, en heures à une décimale ; rien sans délai mesuré. */
const heures = (minutes: number[]) =>
  minutes.length ? Math.round((minutes.reduce((somme, valeur) => somme + valeur, 0) / minutes.length / 60) * 10) / 10 : null;
const jourParis = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(date);

export type ChiffresEspace = {
  espace: Espace;
  jours: number;
  depuis: string;
  chiffres: Record<string, number | null>;
  /** Les mêmes chiffres sur les 30 jours d'avant, pour ceux qui se comparent. */
  avant: Record<string, number | null>;
};

export async function chiffresEspace(
  contexte: Pick<ContexteEquipe, 'team' | 'user' | 'role'>,
  entree: z.infer<typeof chiffresEspaceSchema>,
  maintenant = new Date(),
): Promise<ChiffresEspace> {
  const teamId = contexte.team.id;
  const debut = new Date(maintenant.getTime() - JOURS * JOUR);
  const debutAvant = new Date(debut.getTime() - JOURS * JOUR);
  const base = { espace: entree.espace, jours: JOURS, depuis: debut.toISOString() };

  if (entree.espace === 'taches') {
    const conditions: SQL[] = [
      eq(workTasks.teamId, teamId),
      isNull(workTasks.deletedAt),
      or(ne(workTasks.status, 'terminee'), gte(workTasks.doneAt, debutAvant))!,
    ];
    if (entree.portee === 'moi') conditions.push(or(eq(workTasks.assigneeId, contexte.user.id), eq(workTasks.createdById, contexte.user.id))!);
    const taches = await db.select({
      statut: workTasks.status, echeance: workTasks.deadlineAt, finPrevue: workTasks.scheduledEnd, termineeLe: workTasks.doneAt,
    }).from(workTasks).where(and(...conditions));
    const ouvertes = taches.filter((tache) => tache.statut !== 'terminee');
    const terminees = (de: Date, a: Date) => taches.filter((tache) => tache.statut === 'terminee' && dans(tache.termineeLe, de, a)).length;
    return {
      ...base,
      chiffres: {
        aFaire: ouvertes.filter((tache) => tache.statut === 'a_faire').length,
        enCours: ouvertes.filter((tache) => tache.statut === 'en_cours').length,
        enRetard: ouvertes.filter((tache) => tache.echeance !== null && (tache.echeance < maintenant || (tache.finPrevue !== null && tache.finPrevue > tache.echeance))).length,
        terminees: terminees(debut, maintenant),
      },
      avant: { terminees: terminees(debutAvant, debut) },
    };
  }

  const demandes = await db.select({
    id: leads.id, statut: leads.status, recueLe: leads.createdAt, majLe: leads.updatedAt, reponduLe: leads.firstResponseAt,
    relanceLe: leads.nextFollowUpAt, mariage: leads.weddingDate,
  }).from(leads).where(eq(leads.teamId, teamId));
  const recues = (de: Date, a: Date) => demandes.filter((demande) => dans(demande.recueLe, de, a));

  if (entree.espace === 'demandes') {
    const delai = (liste: typeof demandes) =>
      heures(liste.flatMap((demande) => (demande.reponduLe ? [(demande.reponduLe.getTime() - demande.recueLe.getTime()) / 60_000] : [])));
    return {
      ...base,
      chiffres: {
        recues: recues(debut, maintenant).length,
        delaiMoyenHeures: delai(recues(debut, maintenant)),
        enAttente: demandes.filter((demande) => demande.statut === 'nouveau').length,
        aRelancer: demandes.filter((demande) => (demande.statut === 'repondu' || demande.statut === 'devis') && demande.relanceLe !== null && demande.relanceLe <= maintenant).length,
      },
      avant: { recues: recues(debutAvant, debut).length, delaiMoyenHeures: delai(recues(debutAvant, debut)) },
    };
  }

  if (entree.espace === 'clients') {
    const aujourdhui = jourParis(maintenant);
    return {
      ...base,
      chiffres: {
        nouveaux: recues(debut, maintenant).length,
        prospects: demandes.filter((demande) => ouverte(demande.statut)).length,
        actifs: demandes.filter((demande) => demande.statut === 'gagne' && (demande.mariage === null || demande.mariage >= aujourdhui)).length,
        total: demandes.length,
      },
      avant: { nouveaux: recues(debutAvant, debut).length },
    };
  }

  // Devis : chaque devis envoyé (hors brouillons) de l'espace, du plus récent au plus ancien.
  const envoyes = (await db.select({ demandeId: quotes.leadId, total: quotes.totalCents, statut: quotes.status, creeLe: quotes.createdAt, id: quotes.id })
    .from(quotes).where(and(eq(quotes.teamId, teamId), ne(quotes.status, 'BROUILLON'))))
    .sort((a, b) => b.creeLe.getTime() - a.creeLe.getTime() || b.id - a.id);
  const sur = (de: Date, a: Date) => envoyes.filter((devis) => dans(devis.creeLe, de, a));
  const avecDevis = new Set(envoyes.map((devis) => devis.demandeId));
  const closes = demandes.filter((demande) => !ouverte(demande.statut) && avecDevis.has(demande.id) && dans(demande.majLe, debut, maintenant));
  const acceptes = closes.filter((demande) => demande.statut === 'gagne').length;
  const ouvertes = new Set(demandes.filter((demande) => ouverte(demande.statut)).map((demande) => demande.id));
  const dernierParDemande = new Map<number, number>();
  for (const devis of envoyes) if (ouvertes.has(devis.demandeId) && !dernierParDemande.has(devis.demandeId)) dernierParDemande.set(devis.demandeId, devis.total);
  return {
    ...base,
    chiffres: {
      envoyes: sur(debut, maintenant).length,
      montantProposeCentimes: sur(debut, maintenant).reduce((somme, devis) => somme + devis.total, 0),
      acceptes,
      refuses: closes.length - acceptes,
      tauxConversion: closes.length ? Math.round((acceptes / closes.length) * 100) : null,
      enJeuCentimes: [...dernierParDemande.values()].reduce((somme, total) => somme + total, 0),
    },
    avant: {
      envoyes: sur(debutAvant, debut).length,
      montantProposeCentimes: sur(debutAvant, debut).reduce((somme, devis) => somme + devis.total, 0),
    },
  };
}
