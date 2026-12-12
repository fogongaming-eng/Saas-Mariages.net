import 'server-only';

import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { blockedDates, leads } from '@/lib/db/schema';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import { detectDateConflicts } from '@/lib/agenda-conflicts';
import { addDays, fromKey, monthGrid } from '@/lib/agenda-dates';
import { calendarMonth, createCalendarEvent, deleteCalendarEvent, getAgendaData, GoogleCalendarError, updateCalendarEvent } from '@/lib/calendar/google';
import { GoogleConnectionError, googleDestinationsForTeam } from '@/lib/google/connection';

// Agenda dans la nouvelle interface (refonte du 12 déc. 2026, remplace /dashboard/agenda) : les mariages des demandes,
// les dates bloquées et les événements de chaque compte Google Agenda relié, lus directement chez Google à chaque
// affichage (aucun cache local), sur toute la grille du mois. Créer un rendez-vous ou un mariage l'écrit dans le
// Google Agenda choisi (clé d'idempotence : jamais deux fois le même) ; une date bloquée reste dans Aumatly. Même
// logique que l'ancienne page (lib/calendar, lib/agenda-*).

const MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const ID_EVENEMENT_GOOGLE = /^[a-zA-Z0-9_-]{1,1024}$/;
const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide.');
const heureFacultative = z.preprocess((valeur) => (valeur === '' || valeur === undefined ? null : valeur), heure.nullable());
const heuresDansLOrdre = (e: { debut: string | null; fin: string | null }) => (e.debut === null) === (e.fin === null) && (!e.debut || e.fin! > e.debut);
const MESSAGE_HEURES = 'Indiquez une heure de début et une heure de fin après celle-ci, ou aucune pour toute la journée.';

const aujourdhuiAParis = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());

function messageGoogle(cause: unknown, repli: string) {
  if (cause instanceof GoogleCalendarError || cause instanceof GoogleConnectionError) return cause.message;
  console.error('Agenda (portail)', cause instanceof Error ? cause.message : 'erreur inattendue');
  return repli;
}

export type EvenementAgenda =
  | { id: string; type: 'mariage'; jour: string; titre: string; lieu: string | null; demandeId: number; statut: string; conflit: boolean }
  | { id: string; type: 'bloquee'; jour: string; titre: string; bloqueeId: number }
  | {
      id: string; type: 'google'; jour: string; titre: string; lieu: string | null; debut: string | null; fin: string | null; journee: boolean;
      lien: string | null; compteId: number; compte: string; evenementId: string;
    };

/** Le mois demandé (« 2026-12 », sinon le mois en cours à Paris), sur toute la grille affichée (du lundi au dimanche). */
export async function lireAgenda(contexte: Pick<ContexteEquipe, 'team'>, mois: string | null) {
  const teamId = contexte.team.id;
  const aujourdhui = aujourdhuiAParis();
  const moisAffiche = mois && MOIS.test(mois) ? mois : aujourdhui.slice(0, 7);
  const { gridStart, gridEnd } = monthGrid(moisAffiche);
  const [local, destinations] = await Promise.all([getAgendaData(teamId, gridStart, gridEnd), googleDestinationsForTeam(teamId, 'calendar')]);
  // Chaque compte Google autorisé est lu chez Google ; un compte en échec n'empêche pas les autres de s'afficher.
  const calendriers = await Promise.all(destinations.map(async (destination) => {
    const email = destination.config.email ?? 'Compte Google';
    try {
      return { compteId: destination.id, email, evenements: await calendarMonth(teamId, fromKey(gridStart), fromKey(addDays(gridEnd, 1)), destination.id), erreur: null };
    } catch (cause) {
      return { compteId: destination.id, email, evenements: [], erreur: cause instanceof GoogleCalendarError || cause instanceof GoogleConnectionError ? cause.message : 'La lecture de Google Agenda a échoué.' };
    }
  }));
  const conflits = new Set(detectDateConflicts(local.bookings).map((conflit) => conflit.date));
  // Un mariage déjà ajouté à Google Agenda depuis Aumatly ne s'affiche qu'une fois (comme mariage).
  const liesAGoogle = new Set(local.bookings.map((demande) => demande.googleCalendarEventId).filter(Boolean));
  const evenements: EvenementAgenda[] = [
    ...local.bookings.filter((demande) => demande.weddingDate).map((demande) => ({
      id: `mariage-${demande.id}`, type: 'mariage' as const, jour: demande.weddingDate!, titre: demande.coupleName, lieu: demande.location,
      demandeId: demande.id, statut: demande.status, conflit: conflits.has(demande.weddingDate!),
    })),
    ...local.blocked.map((date) => ({ id: `bloquee-${date.id}`, type: 'bloquee' as const, jour: date.day, titre: date.note || 'Date bloquée', bloqueeId: date.id })),
    ...calendriers.flatMap((calendrier) => calendrier.evenements
      .filter((evenement) => evenement.day && !liesAGoogle.has(evenement.id))
      .map((evenement) => ({
        id: `google-${calendrier.compteId}-${evenement.id}`, type: 'google' as const, jour: evenement.day!, titre: evenement.summary, lieu: evenement.location,
        debut: evenement.startTime, fin: evenement.endTime, journee: evenement.allDay, lien: evenement.htmlLink,
        compteId: calendrier.compteId, compte: calendrier.email, evenementId: evenement.id,
      }))),
  ];
  return {
    mois: moisAffiche,
    aujourdhui,
    debut: gridStart,
    fin: gridEnd,
    comptes: calendriers.map((calendrier) => ({ id: calendrier.compteId, email: calendrier.email })),
    erreurs: calendriers.filter((calendrier) => calendrier.erreur).map((calendrier) => ({ compte: calendrier.email, message: calendrier.erreur! })),
    evenements,
  };
}

export const nouvelEvenementSchema = z.object({
  titre: z.string().trim().min(1, 'Donnez un titre à l’événement.').max(200),
  type: z.enum(['rdv', 'mariage', 'bloquee']),
  jour: z.string().regex(JOUR, 'Date invalide.').refine((jour) => !Number.isNaN(Date.parse(`${jour}T12:00:00Z`)), 'Date invalide.'),
  debut: heureFacultative,
  fin: heureFacultative,
  lieu: z.string().trim().max(200).default(''),
  notes: z.string().trim().max(2000).default(''),
  // Clé d'idempotence tirée par la page : un double clic ou une nouvelle tentative ne crée pas deux événements.
  cle: z.string().uuid('Clé de création invalide. Actualisez l’agenda et réessayez.'),
  compteId: z.number().int().positive().nullable().default(null),
}).refine(heuresDansLOrdre, { message: MESSAGE_HEURES });

/**
 * Une date bloquée est enregistrée dans Aumatly (les demandes de ce jour sont marquées en conflit) ; un rendez-vous ou
 * un mariage est écrit dans le Google Agenda choisi. Rien n'est simulé : sans Google Agenda, la création est refusée.
 */
export async function creerEvenement(contexte: Pick<ContexteEquipe, 'team'>, entree: z.infer<typeof nouvelEvenementSchema>): Promise<Resultat<{ message: string }>> {
  const teamId = contexte.team.id;
  if (entree.type === 'bloquee') {
    await db.insert(blockedDates).values({ teamId, day: entree.jour, note: entree.titre.slice(0, 120) }).onConflictDoNothing();
    await db.update(leads).set({ dateConflict: true }).where(and(eq(leads.teamId, teamId), eq(leads.weddingDate, entree.jour)));
    return { ok: true, message: 'Date bloquée.' };
  }
  const comptes = await googleDestinationsForTeam(teamId, 'calendar');
  const compte = comptes.find((ligne) => ligne.id === entree.compteId) ?? (entree.compteId === null ? comptes[0] : undefined);
  if (!compte) return { ok: false, erreur: 'Reliez Google Agenda pour enregistrer un rendez-vous ou un mariage.', statut: 400 };
  try {
    await createCalendarEvent(teamId, compte.id, entree.cle, {
      summary: entree.type === 'mariage' ? `Mariage — ${entree.titre}`.slice(0, 200) : entree.titre,
      day: entree.jour,
      startTime: entree.debut,
      endTime: entree.fin,
      ...(entree.lieu ? { location: entree.lieu } : {}),
      ...(entree.notes ? { description: entree.notes } : {}),
    });
    return { ok: true, message: `Ajouté à Google Agenda (${compte.config.email ?? 'compte Google'}).` };
  } catch (cause) {
    return { ok: false, erreur: messageGoogle(cause, 'Google Agenda n’a pas confirmé la création. Réessayez.'), statut: 502 };
  }
}

export const evenementGoogleSchema = z.object({
  compteId: z.number().int().positive(),
  evenementId: z.string().regex(ID_EVENEMENT_GOOGLE, 'Événement Google invalide.'),
});
export const modificationGoogleSchema = evenementGoogleSchema.extend({
  titre: z.string().trim().min(1, 'Indiquez un titre.').max(200),
  jour: z.string().regex(JOUR, 'Date invalide.'),
  debut: heureFacultative,
  fin: heureFacultative,
  lieu: z.string().trim().max(200).default(''),
}).refine(heuresDansLOrdre, { message: MESSAGE_HEURES });

/** Modifier un événement dans le compte Google concerné (les invités et la description posés chez Google restent). */
export async function modifierEvenementGoogle(contexte: Pick<ContexteEquipe, 'team'>, entree: z.infer<typeof modificationGoogleSchema>): Promise<Resultat<{ message: string }>> {
  try {
    await updateCalendarEvent(contexte.team.id, entree.compteId, entree.evenementId, {
      summary: entree.titre, day: entree.jour, startTime: entree.debut, endTime: entree.fin, ...(entree.lieu ? { location: entree.lieu } : {}),
    });
    return { ok: true, message: 'Événement mis à jour dans Google Agenda.' };
  } catch (cause) {
    return { ok: false, erreur: messageGoogle(cause, 'Google Agenda n’a pas confirmé la modification. Réessayez.'), statut: cause instanceof GoogleConnectionError ? 400 : 502 };
  }
}

/** Supprimer un événement du compte Google concerné (Google le garde dans sa corbeille d'agenda 30 jours). */
export async function supprimerEvenementGoogle(contexte: Pick<ContexteEquipe, 'team'>, entree: z.infer<typeof evenementGoogleSchema>): Promise<Resultat<{ message: string }>> {
  try {
    await deleteCalendarEvent(contexte.team.id, entree.compteId, entree.evenementId);
    return { ok: true, message: 'Événement supprimé de Google Agenda.' };
  } catch (cause) {
    return { ok: false, erreur: messageGoogle(cause, 'Google Agenda n’a pas confirmé la suppression. Réessayez.'), statut: cause instanceof GoogleConnectionError ? 400 : 502 };
  }
}

/** Libérer une date bloquée : les demandes de ce jour ne sont plus marquées en conflit. */
export async function debloquerDate(contexte: Pick<ContexteEquipe, 'team'>, bloqueeId: number): Promise<Resultat<{ message: string }>> {
  const teamId = contexte.team.id;
  const [retiree] = await db.delete(blockedDates).where(and(eq(blockedDates.id, bloqueeId), eq(blockedDates.teamId, teamId))).returning();
  if (!retiree) return { ok: false, erreur: 'Cette date bloquée n’existe pas dans votre espace.', statut: 404 };
  await db.update(leads).set({ dateConflict: false }).where(and(eq(leads.teamId, teamId), eq(leads.weddingDate, retiree.day)));
  return { ok: true, message: 'Date libérée.' };
}
