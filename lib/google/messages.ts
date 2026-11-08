import { GoogleConnectionError } from '@/lib/google/connection';
import { isTransientNetworkError } from '@/lib/mailbox/gmail-api';

/** Coupure, délai dépassé, adresse introuvable ou connexion refusée : Google n'a pas pu être joint. */
export function isOffline(caught: unknown): boolean {
  return (caught instanceof TypeError && caught.message === 'fetch failed') || isTransientNetworkError(caught);
}

/** Code HTTP d'une réponse d'erreur de Google (erreurs Sheets et Drive d'Aumatly), sinon `null`. */
function googleStatus(caught: unknown): number | null {
  const status = caught instanceof Error ? (caught as Error & { status?: unknown }).status : undefined;
  return typeof status === 'number' ? status : null;
}

/** Message lisible d'un échec Google : jamais un message technique brut (« fetch failed », « a répondu 404 »). */
export function googleErrorMessage(caught: unknown, service: 'Google Drive' | 'Google Sheets', fallback = 'Erreur inattendue.'): string {
  const sheets = service === 'Google Sheets';
  const status = googleStatus(caught);
  if (caught instanceof GoogleConnectionError || status === 401) {
    return sheets ? 'Reliez Google pour ouvrir vos tableaux.' : 'Connectez votre Google Drive pour synchroniser vos dossiers.';
  }
  if (isOffline(caught)) return `${service} ne répond pas pour l’instant. Réessayez dans un moment.`;
  if (status === 404) return sheets ? 'Ce tableau n’existe plus dans votre Google Drive.' : 'Ce fichier n’existe plus dans votre Google Drive.';
  if (status === 403) return sheets ? 'Votre compte Google n’a pas accès à ce tableau.' : 'Votre compte Google n’a pas accès à ce fichier.';
  if (status !== null) return fallback;
  return caught instanceof Error && caught.message ? caught.message : fallback;
}

/** Ce que propose un tableur qui n'a pas pu s'ouvrir : relier Google, choisir un autre tableau (il n'existe plus), ou réessayer. */
export function sheetErrorAction(caught: unknown): 'reconnect' | 'list' | 'retry' {
  const status = googleStatus(caught);
  if (caught instanceof GoogleConnectionError || status === 401) return 'reconnect';
  return status === 404 || status === 403 ? 'list' : 'retry';
}
