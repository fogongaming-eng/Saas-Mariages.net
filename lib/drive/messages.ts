import { GoogleConnectionError } from '@/lib/google/connection';
import { isTransientNetworkError } from '@/lib/mailbox/gmail-api';

/** Message lisible d'un échec Drive : jamais un message technique brut (« fetch failed »). */
export function driveErrorMessage(caught: unknown, fallback = 'Erreur inattendue.'): string {
  if (caught instanceof GoogleConnectionError) return 'Connectez votre Google Drive pour synchroniser vos dossiers.';
  // Coupure, délai dépassé, adresse introuvable ou connexion refusée : « fetch failed » ne dit rien à personne.
  const offline = caught instanceof TypeError && caught.message === 'fetch failed';
  if (offline || isTransientNetworkError(caught)) return 'Google Drive ne répond pas pour l’instant. Réessayez dans un moment.';
  return caught instanceof Error && caught.message ? caught.message : fallback;
}
