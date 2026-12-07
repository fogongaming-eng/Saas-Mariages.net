import 'server-only';

import { and, count, desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { detectDateConflicts } from '@/lib/agenda-conflicts';
import { businessProfiles, destinations, leadMessages, leads, mailItems, notifications } from '@/lib/db/schema';
import { googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { greetingText, greetingWord } from '@/lib/greeting/words';
import { buildTodo } from '@/lib/home/todo';
import { profileSuggestionFor } from '@/lib/onboarding-ai/prefill';
import { listTasks } from '@/lib/production/service';
import { estProprietaire, type ContexteEquipe } from '@/lib/portail/acces';
import { versPortail } from '@/lib/portail/liens';

// Accueil du portail. Mêmes lectures et mêmes calculs que la page `/dashboard` (app/(app)/dashboard/page.tsx), rendus
// en JSON. Les deux existent jusqu'au retrait de l'ancienne interface (phase 5) ; deux usages, pas encore de quoi
// factoriser (CLAUDE.md, règle 5). Toute correction d'un chiffre se fait dans les deux.

const ETAPES_PROFIL = ['en_cours', 'pret', 'applique', 'ecarte', 'echec'] as const;
type EtapeProfil = (typeof ETAPES_PROFIL)[number] | null;

const jourParis = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(iso));
const heureParis = (iso: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

export async function donneesAccueil(contexte: ContexteEquipe, maintenant = new Date()) {
  const { user, team } = contexte;
  const aujourdhui = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(maintenant);
  const debutAnnee = new Date(Date.UTC(Number(aujourdhui.slice(0, 4)), 0, 1));
  const depuis30 = maintenant.getTime() - 30 * 86_400_000;
  const prenom = user.name?.trim().split(/\s+/)[0] || null;
  const compteNeuf = maintenant.getTime() - new Date(user.createdAt).getTime() < 7 * 86_400_000;
  const salutation = greetingText(greetingWord({ now: maintenant, firstVisit: compteNeuf, accountNew: compteNeuf, lastVisit: null }), prenom);

  const [toutes, brouillons, [{ value: ouvertes }], liaisonsGoogle, mesTaches] = await Promise.all([
    db.select().from(leads).where(eq(leads.teamId, team.id)).orderBy(desc(leads.createdAt)),
    db.select({ leadId: leadMessages.leadId }).from(leadMessages).where(and(eq(leadMessages.teamId, team.id), eq(leadMessages.kind, 'draft'))),
    db.select({ value: count() }).from(notifications).where(and(eq(notifications.teamId, team.id), eq(notifications.status, 'open'))),
    db.select({ kind: destinations.kind, config: destinations.config }).from(destinations)
      .where(and(eq(destinations.teamId, team.id), eq(destinations.kind, 'google'), eq(destinations.enabled, true))),
    listTasks(team.id, { assigneeId: user.id }),
  ]);

  const tachesDuJour = mesTaches
    .filter((tache) => tache.status !== 'terminee' && [tache.scheduledStart, tache.deadlineAt].some((iso) => iso && jourParis(iso) === aujourdhui))
    .map((tache) => ({ id: tache.id, title: tache.title, time: tache.scheduledStart && jourParis(tache.scheduledStart) === aujourdhui ? heureParis(tache.scheduledStart) : null }));

  // Un profil de l'équipe (cuisine, service…) : son accueil, ce sont ses tâches.
  if (!estProprietaire(contexte)) {
    return {
      vue: 'profil' as const,
      salutation,
      taches: mesTaches.filter((tache) => tache.status !== 'terminee').slice(0, 20).map((tache) => ({
        id: tache.id, title: tache.title, status: tache.status, late: tache.late, scheduledStart: tache.scheduledStart, deadlineAt: tache.deadlineAt,
      })),
    };
  }

  const googleRelie = liaisonsGoogle.some((ligne) => isOAuthGoogle(ligne.kind, ligne.config) && googleLinkComplete(ligne.config));

  // Espace neuf : pas de chiffres vides, trois étapes de mise en route (Google relié, fiche validée, premier e-mail rangé).
  if (toutes.length === 0) {
    const [[fiche], suggestion, [{ value: emails }]] = await Promise.all([
      db.select({ trade: businessProfiles.trade, offers: businessProfiles.offers, description: businessProfiles.description })
        .from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
      profileSuggestionFor(team.id),
      db.select({ value: count() }).from(mailItems).where(eq(mailItems.teamId, team.id)),
    ]);
    const googleOk = googleRelie && !liaisonsGoogle.some((ligne) => ligne.config.reconnect === 'true');
    const remplie = Boolean(fiche?.trade?.trim() || fiche?.offers?.trim() || fiche?.description?.trim());
    const etat: EtapeProfil = ETAPES_PROFIL.find((valeur) => valeur === suggestion?.status) ?? null;
    return {
      vue: 'mise-en-route' as const,
      salutation,
      miseEnRoute: { google: googleRelie, profil: remplie ? 'applique' : etat ?? (googleOk ? 'en_cours' : null), premierEmail: Number(emails) > 0 },
    };
  }

  const nouvelles = toutes.filter((lead) => lead.status === 'nouveau');
  const closes = toutes.filter((lead) => lead.status === 'gagne' || lead.status === 'perdu');
  const signees = toutes.filter((lead) => lead.status === 'gagne').length;
  const signeCetteAnnee = toutes
    .filter((lead) => lead.status === 'gagne' && new Date(lead.updatedAt) >= debutAnnee)
    .reduce((somme, lead) => somme + (lead.signedAmount ?? 0), 0);
  const delais = toutes
    .filter((lead) => lead.firstResponseAt && new Date(lead.createdAt).getTime() >= depuis30)
    .map((lead) => (new Date(lead.firstResponseAt!).getTime() - new Date(lead.createdAt).getTime()) / 60_000);
  const delaiMoyen = delais.length ? delais.reduce((somme, valeur) => somme + valeur, 0) / delais.length : null;

  const aFaire = buildTodo({
    leads: toutes.map((lead) => ({ ...lead, createdAt: new Date(lead.createdAt), nextFollowUpAt: lead.nextFollowUpAt ? new Date(lead.nextFollowUpAt) : null })),
    draftedLeadIds: new Set(brouillons.map((ligne) => ligne.leadId)),
    conflicts: detectDateConflicts(toutes),
    tasksToday: tachesDuJour,
    now: maintenant,
  });

  return {
    vue: 'tableau' as const,
    salutation,
    enAttente: nouvelles.length,
    aFaire: { total: aFaire.total, items: aFaire.items.map((item) => ({ ...item, href: versPortail(item.href) })) },
    aTraiter: Number(ouvertes),
    chiffres: {
      nouvelles: nouvelles.length,
      delaiReponseMinutes: delaiMoyen,
      tauxSignature: closes.length ? Math.round((signees / closes.length) * 100) : null,
      signeCetteAnnee,
    },
    pipeline: toutes.map(({ id, coupleName, status, weddingDate, location, guests }) => ({ id, coupleName, status, weddingDate, location, guests })),
  };
}
