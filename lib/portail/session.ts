import 'server-only';

import { and, count, eq, isNull, ne, or } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { businessProfiles, destinations, leads, mailItems, notifications, workTasks } from '@/lib/db/schema';
import { googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { googleDestinationsForTeam } from '@/lib/google/connection';
import { ensureGoogleProfile } from '@/lib/google/profile';
import { prefillProfile, profileSuggestionFor } from '@/lib/onboarding-ai/prefill';
import { estFondateur, estProprietaire, type ContexteEquipe } from '@/lib/portail/acces';
import { compterNonLues } from '@/lib/portail/conversations';

/**
 * Ce que le portail affiche autour des pages : qui est connecté, son espace, et les compteurs du menu (mêmes requêtes
 * que la mise en page de `/dashboard`). La porte d'entrée lit aussi cette réponse pour connaître l'adresse à confier
 * à OpenWebUI ; elle n'a besoin que de `utilisateur`.
 */
export async function sessionPortail(contexte: ContexteEquipe) {
  const { user, team, plan } = contexte;
  const [[{ value: newLeads }], [{ value: todo }], [{ value: mailsToReview }], [{ value: tasks }], liaisons, nonLues] = await Promise.all([
    db.select({ value: count() }).from(leads).where(and(eq(leads.teamId, team.id), eq(leads.status, 'nouveau'))),
    db.select({ value: count() }).from(notifications).where(and(eq(notifications.teamId, team.id), eq(notifications.status, 'open'))),
    db.select({ value: count() }).from(mailItems).where(and(eq(mailItems.teamId, team.id), or(eq(mailItems.decidedBy, 'defaut'), eq(mailItems.labeled, false)))),
    db.select({ value: count() }).from(workTasks).where(and(eq(workTasks.teamId, team.id), eq(workTasks.assigneeId, user.id), ne(workTasks.status, 'terminee'), isNull(workTasks.deletedAt))),
    db.select({ kind: destinations.kind, config: destinations.config }).from(destinations)
      .where(and(eq(destinations.teamId, team.id), eq(destinations.kind, 'google'), eq(destinations.enabled, true))),
    compterNonLues(team.id),
  ]);
  const google = liaisons.filter((ligne) => isOAuthGoogle(ligne.kind, ligne.config) && ligne.config.refreshTokenEnc);
  const aRenouveler = google.some((ligne) => ligne.config.reconnect === 'true');
  return {
    utilisateur: {
      id: user.id,
      email: user.email,
      nom: user.name || user.email,
      prenom: user.name?.trim().split(/\s+/)[0] || null,
      image: user.image,
      profil: user.kind === 'profil',
    },
    equipe: { id: team.id, nom: team.name },
    proprietaire: estProprietaire(contexte),
    fondateur: estFondateur(contexte),
    forfait: { nom: plan.name },
    compteurs: { newLeads: Number(newLeads), todo: Number(todo), mailsToReview: Number(mailsToReview), tasks: Number(tasks), nonLues },
    google: {
      relie: google.length > 0,
      aRenouveler,
      // Liaison d'avant « tout en une fois » : un clic relie le reste.
      aCompleter: !aRenouveler && google.length > 0 && !google.some((ligne) => googleLinkComplete(ligne.config)),
    },
  };
}

/**
 * Ce que la mise en page de `/dashboard` lance après l'affichage, au chargement de l'interface : photo du compte
 * Google, et fiche de l'entreprise préparée depuis Gmail pour un espace neuf (clé d'idempotence, comme l'original).
 * Jamais pour la porte d'entrée, qui relit la session toutes les 30 secondes.
 */
export async function apresChargement(contexte: ContexteEquipe): Promise<void> {
  const { user, team } = contexte;
  const liaisons = await db.select({ kind: destinations.kind, config: destinations.config }).from(destinations)
    .where(and(eq(destinations.teamId, team.id), eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  const google = liaisons.filter((ligne) => isOAuthGoogle(ligne.kind, ligne.config) && ligne.config.refreshTokenEnc);
  if (!user.image && google.length > 0) await ensureGoogleProfile(user, team.id);
  if (!estProprietaire(contexte)) return;
  const [[fiche], suggestion, gmail] = await Promise.all([
    db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
    profileSuggestionFor(team.id),
    googleDestinationsForTeam(team.id, 'gmail'),
  ]);
  const ficheVide = !fiche?.trade?.trim() && !fiche?.offers?.trim() && !fiche?.description?.trim();
  if (!suggestion && ficheVide && gmail.some((ligne) => ligne.config.reconnect !== 'true')) {
    await prefillProfile(team.id, team.name, `auto:mise-en-place:${team.id}`);
  }
}
