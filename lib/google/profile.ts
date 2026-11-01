import 'server-only';

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { users } from '@/lib/db/schema';
import { googleAccessForDestination, googleDestinationsForTeam } from './connection';

// Photo de profil Google : seulement une adresse d'images de Google (jamais une adresse quelconque reçue d'ailleurs).
const GOOGLE_PHOTO = /^https:\/\/[a-z0-9-]+\.(googleusercontent|ggpht)\.com\/[A-Za-z0-9/_=.~-]+$/;

export type GoogleProfile = { name: string | null; photo: string | null };

/** Photo nette en petit format : Google sert la taille demandée à la fin de l'adresse (« =s96 »). */
export function sizedPhoto(url: string, size = 96): string {
  return /=s\d+(-c)?$/.test(url) ? url.replace(/=s\d+(-c)?$/, `=s${size}-c`) : `${url}=s${size}-c`;
}

/**
 * Nom et photo du compte Google, lus dans Google Drive (« about ») : Drive est déjà accordé par la liaison, aucune
 * autorisation de plus n'est demandée. `null` si Google ne répond pas.
 */
export async function fetchGoogleProfile(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<GoogleProfile | null> {
  try {
    const response = await fetchImpl('https://www.googleapis.com/drive/v3/about?fields=user(displayName,photoLink)', {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const body = await response.json() as { user?: { displayName?: unknown; photoLink?: unknown } };
    const link = typeof body.user?.photoLink === 'string' ? body.user.photoLink : '';
    const name = typeof body.user?.displayName === 'string' ? body.user.displayName.trim().slice(0, 100) : '';
    return { name: name || null, photo: GOOGLE_PHOTO.test(link) ? sizedPhoto(link) : null };
  } catch {
    return null;
  }
}

/** Retient la photo du compte Google, et son nom si la personne n'en a pas encore saisi. */
export async function saveGoogleProfile(userId: number, profile: GoogleProfile) {
  const [user] = await db.select({ name: users.name, image: users.image }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return;
  const patch: { image?: string; name?: string; updatedAt?: Date } = {};
  if (profile.photo && profile.photo !== user.image) patch.image = profile.photo;
  if (profile.name && !user.name.trim()) patch.name = profile.name;
  if (Object.keys(patch).length === 0) return;
  await db.update(users).set({ ...patch, updatedAt: new Date() }).where(eq(users.id, userId));
}

// Une seule tentative toutes les dix minutes par personne quand la photo manque (Google injoignable, Drive non accordé).
const tried = new Map<number, number>();

/**
 * Compte relié avant cette fonction : la photo est récupérée une fois, en arrière-plan, avec le compte Google de
 * l'espace dont l'adresse est celle de la personne (sinon le premier compte relié avec Drive). Ne lève jamais.
 */
export async function ensureGoogleProfile(user: { id: number; email: string; image: string | null }, teamId: number): Promise<void> {
  if (user.image) return;
  const last = tried.get(user.id);
  if (last && Date.now() - last < 10 * 60_000) return;
  tried.set(user.id, Date.now());
  try {
    const rows = await googleDestinationsForTeam(teamId, 'drive');
    const destination = rows.find((row) => row.config.email?.toLowerCase() === user.email.toLowerCase()) ?? rows[0];
    if (!destination || destination.config.reconnect === 'true') return;
    const { accessToken } = await googleAccessForDestination(teamId, destination.id, 'drive');
    const profile = await fetchGoogleProfile(accessToken);
    if (profile) await saveGoogleProfile(user.id, profile);
  } catch {
    // Photo facultative : les initiales restent affichées.
  }
}
