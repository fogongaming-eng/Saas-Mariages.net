// Réglage « Salutation » de l'Accueil (fichier pur, testé seul) : le calendrier écrit le mot, un texte au-dessus du
// calendrier, ou rien. Gardé dans un cookie du navigateur, lu par le serveur : l'Accueil s'affiche directement juste.

export const GREETING_MODES = ['calendrier', 'texte', 'aucune'] as const;
export type GreetingMode = (typeof GREETING_MODES)[number];
export const GREETING_COOKIE = 'aumatly_salutation';

/** Le réglage lu dans le cookie ; absent ou inconnu : le calendrier écrit le mot (réglage par défaut). */
export function greetingMode(value?: string | null): GreetingMode {
  return (GREETING_MODES as readonly string[]).includes(value ?? '') ? (value as GreetingMode) : 'calendrier';
}
