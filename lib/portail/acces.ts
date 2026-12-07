import 'server-only';

import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { getUser } from '@/lib/db/queries';
import { teamMembers } from '@/lib/db/schema';
import { isAdminEmail } from '@/lib/admin/service';
import { trustedAppOrigins } from '@/lib/network';
import { planForTeam } from '@/lib/plans';

/** Personne connectée, son équipe et son rôle, comme `requireTeam()`. */
export type ContexteEquipe = NonNullable<Awaited<ReturnType<typeof contexteEquipe>>>;

/**
 * Comme `requireTeam()` (lib/team.ts), pour l'API du portail : `null` au lieu d'une redirection vers la connexion,
 * pour que l'interface reçoive un 401 qu'elle sait traiter. Même lecture : session Better Auth ou témoin historique.
 */
export async function contexteEquipe() {
  const user = await getUser();
  if (!user) return null;
  const membership = await db.query.teamMembers.findFirst({ where: eq(teamMembers.userId, user.id), with: { team: true } });
  if (!membership) return null;
  return { user, team: membership.team, role: membership.role, plan: planForTeam(membership.team) };
}

/** Le propriétaire de l'espace (pas un profil d'équipe connecté par QR code). */
export function estProprietaire(contexte: ContexteEquipe): boolean {
  return contexte.role === 'owner' && contexte.user.kind !== 'profil';
}

/** Le fondateur (ADMIN_EMAILS) : seul à voir l'équipe d'agents et l'espace fondateur dans le portail. */
export function estFondateur(contexte: ContexteEquipe): boolean {
  return isAdminEmail(contexte.user.email);
}

const SANS_CACHE = { 'Cache-Control': 'no-store, private' } as const;

/** Réponse JSON jamais mise en cache : ce sont des données personnelles. */
export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: SANS_CACHE });
}

export function erreur(message: string, status: number): NextResponse {
  return json({ erreur: message }, status);
}

export const nonConnecte = () => erreur('Session expirée : reconnectez-vous.', 401);

/**
 * Une modification ne vient que d'une page d'Aumatly. Les cookies de session sont déjà en SameSite=Lax ; ce contrôle
 * d'origine s'y ajoute. Une requête sans en-tête Origin (appel serveur, outil de test) est acceptée : un navigateur
 * en envoie toujours un pour PATCH, POST et DELETE.
 */
export function origineAutorisee(request: Request): boolean {
  const origine = request.headers.get('origin');
  if (!origine) return true;
  return trustedAppOrigins().includes(origine.replace(/\/$/, ''));
}

/** Identifiant numérique positif lu dans l'adresse, ou null. */
export function identifiant(valeur: string): number | null {
  const nombre = Number(valeur);
  return Number.isSafeInteger(nombre) && nombre > 0 ? nombre : null;
}
