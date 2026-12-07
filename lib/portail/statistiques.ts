import 'server-only';

import { and, eq, gte, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { LEAD_STATUSES, leads, quotes, type LeadStatus } from '@/lib/db/schema';
import { cleTranche, tranches } from '@/lib/portail/supervision';

// Statistiques commerciales de l'espace, préparées pour les graphiques d'Open WebUI (UsageChart, ChartLine).
// Mêmes définitions que l'accueil, sur la période choisie, et la période précédente de même durée pour comparer :
// - demandes reçues : date de réception ; délai de première réponse : moyenne, pour les demandes reçues sur la période ;
// - signé et taux de signature : demandes passées en « Signé » ou « Perdu » sur la période (date de la dernière
//   mise à jour, comme « Signé cette année » de l'accueil) ;
// - devis envoyés : devis créés sur la période, hors brouillons.

export const PERIODES_STATS = ['7d', '30d', '90d'] as const;
export type PeriodeStats = (typeof PERIODES_STATS)[number];
const JOURS: Record<PeriodeStats, number> = { '7d': 7, '30d': 30, '90d': 90 };
export const periodeStatsSchema = z.enum(PERIODES_STATS).catch('30d');

type LeadStat = { source: string; status: string; createdAt: Date; updatedAt: Date; firstResponseAt: Date | null; signedAmount: number | null };
type DevisStat = { totalCents: number; status: string; createdAt: Date };

const moyenne = (valeurs: number[]) => (valeurs.length ? valeurs.reduce((a, b) => a + b, 0) / valeurs.length : null);
const heures = (minutes: number | null) => (minutes === null ? null : Math.round((minutes / 60) * 10) / 10);
const delaiMinutes = (lead: LeadStat) => (lead.firstResponseAt ? (lead.firstResponseAt.getTime() - lead.createdAt.getTime()) / 60_000 : null);
const dans = (date: Date, debut: Date, fin: Date) => date >= debut && date < fin;

/** Indicateurs d'une fenêtre [debut, fin). */
export function indicateurs(lignes: LeadStat[], devis: DevisStat[], debut: Date, fin: Date) {
  const recues = lignes.filter((lead) => dans(lead.createdAt, debut, fin));
  const delais = recues.map(delaiMinutes).filter((valeur): valeur is number => valeur !== null);
  const closes = lignes.filter((lead) => (lead.status === 'gagne' || lead.status === 'perdu') && dans(lead.updatedAt, debut, fin));
  const signees = closes.filter((lead) => lead.status === 'gagne');
  const envoyes = devis.filter((ligne) => ligne.status !== 'BROUILLON' && dans(ligne.createdAt, debut, fin));
  return {
    demandes: recues.length,
    repondues: recues.filter((lead) => lead.firstResponseAt).length,
    delaiMoyenHeures: heures(moyenne(delais)),
    closes: closes.length,
    signees: signees.length,
    tauxSignature: closes.length ? Math.round((signees.length / closes.length) * 100) : null,
    signeEuros: signees.reduce((somme, lead) => somme + (lead.signedAmount ?? 0), 0),
    devisEnvoyes: envoyes.length,
    devisEnvoyesCents: envoyes.reduce((somme, ligne) => somme + ligne.totalCents, 0),
  };
}

export async function statistiques(teamId: number, periode: PeriodeStats, maintenant = new Date()) {
  const duree = JOURS[periode] * 86_400_000;
  const debut = new Date(maintenant.getTime() - duree);
  const debutPrecedent = new Date(debut.getTime() - duree);
  const [lignes, devis] = await Promise.all([
    db.select({ source: leads.source, status: leads.status, createdAt: leads.createdAt, updatedAt: leads.updatedAt, firstResponseAt: leads.firstResponseAt, signedAmount: leads.signedAmount })
      .from(leads)
      .where(and(eq(leads.teamId, teamId), or(gte(leads.createdAt, debutPrecedent), gte(leads.updatedAt, debutPrecedent)))),
    db.select({ totalCents: quotes.totalCents, status: quotes.status, createdAt: quotes.createdAt })
      .from(quotes)
      .where(and(eq(quotes.teamId, teamId), gte(quotes.createdAt, debutPrecedent), lt(quotes.createdAt, sql`${maintenant.toISOString()}::timestamp`))),
  ]);

  // Courbes par jour (heure de Paris) : demandes par source, avec la période précédente en regard (comparaison
  // d'UsageChart), et délai moyen de première réponse des demandes reçues ce jour-là (ChartLine).
  const jours = tranches(debut, maintenant, false);
  const index = new Map(jours.map((jour, i) => [jour, i]));
  const parJour = jours.map(() => ({} as Record<string, number>));
  const precedent = jours.map(() => ({} as Record<string, number>));
  const delaisParJour = jours.map(() => [] as number[]);
  for (const lead of lignes) {
    if (dans(lead.createdAt, debut, maintenant)) {
      const i = index.get(cleTranche(lead.createdAt, false));
      if (i !== undefined) {
        parJour[i]![lead.source] = (parJour[i]![lead.source] ?? 0) + 1;
        const delai = delaiMinutes(lead);
        if (delai !== null) delaisParJour[i]!.push(delai);
      }
    } else if (dans(lead.createdAt, debutPrecedent, debut)) {
      const i = index.get(cleTranche(new Date(lead.createdAt.getTime() + duree), false));
      if (i !== undefined) precedent[i]![lead.source] = (precedent[i]![lead.source] ?? 0) + 1;
    }
  }

  const courant = indicateurs(lignes, devis, debut, maintenant);
  const recues = lignes.filter((lead) => dans(lead.createdAt, debut, maintenant));
  const sources = [...new Set(recues.map((lead) => lead.source))].sort();
  return {
    periode,
    debut: debut.toISOString(),
    fin: maintenant.toISOString(),
    indicateurs: courant,
    precedent: indicateurs(lignes, devis, debutPrecedent, debut),
    demandesParJour: jours.map((date, i) => ({
      date,
      models: parJour[i]!,
      previous: { models: precedent[i]!, start: new Date(new Date(`${date}T00:00:00Z`).getTime() - duree).toISOString(), end: new Date(new Date(`${date}T23:59:59Z`).getTime() - duree).toISOString() },
    })),
    delaiParJour: jours.map((date, i) => {
      const valeur = heures(moyenne(delaisParJour[i]!));
      return { date, models: valeur === null ? {} : { delai: valeur } };
    }),
    parSource: sources.map((source) => {
      const deLaSource = recues.filter((lead) => lead.source === source);
      return {
        source,
        demandes: deLaSource.length,
        part: recues.length ? Math.round((deLaSource.length / recues.length) * 100) : 0,
        repondues: deLaSource.filter((lead) => lead.firstResponseAt).length,
        signees: deLaSource.filter((lead) => lead.status === 'gagne').length,
      };
    }).sort((a, b) => b.demandes - a.demandes),
    parStatut: Object.entries(recues.reduce<Record<string, number>>((compte, lead) => ({ ...compte, [lead.status]: (compte[lead.status] ?? 0) + 1 }), {}))
      .map(([statut, nombre]) => ({ statut: statut as LeadStatus, nombre, part: recues.length ? Math.round((nombre / recues.length) * 100) : 0 }))
      // Dans l'ordre du parcours d'une demande : nouveau, répondu, rendez-vous, devis, signé, perdu.
      .sort((a, b) => LEAD_STATUSES.indexOf(a.statut) - LEAD_STATUSES.indexOf(b.statut)),
  };
}
