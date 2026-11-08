import { GoogleConnectionError } from '@/lib/google/connection';
import { isTransientNetworkError } from '@/lib/mailbox/gmail-api';

/** Coupure, délai dépassé, adresse introuvable ou connexion refusée : Google n'a pas pu être joint. */
export function isOffline(caught: unknown): boolean {
  return (caught instanceof TypeError && caught.message === 'fetch failed') || isTransientNetworkError(caught);
}

/** Message lisible d'un échec Google : jamais un message technique brut (« fetch failed »). */
export function googleErrorMessage(caught: unknown, service: 'Google Drive' | 'Google Sheets', fallback = 'Erreur inattendue.'): string {
  if (caught instanceof GoogleConnectionError) {
    return service === 'Google Drive' ? 'Connectez votre Google Drive pour synchroniser vos dossiers.' : 'Reliez Google pour ouvrir vos tableaux.';
  }
  if (isOffline(caught)) return `${service} ne répond pas pour l’instant. Réessayez dans un moment.`;
  return caught instanceof Error && caught.message ? caught.message : fallback;
}
