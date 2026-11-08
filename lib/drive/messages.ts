import { googleErrorMessage } from '@/lib/google/messages';

/** Message lisible d'un échec Drive : jamais un message technique brut (« fetch failed »). */
export function driveErrorMessage(caught: unknown, fallback = 'Erreur inattendue.'): string {
  return googleErrorMessage(caught, 'Google Drive', fallback);
}
