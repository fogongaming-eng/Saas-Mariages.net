// Réglage « Salutation » de l'Accueil (fichier pur, testé seul) : le calendrier écrit le mot, un texte au-dessus du
// calendrier, ou rien. Gardé dans un cookie du navigateur, lu par le serveur : l'Accueil s'affiche directement juste.

export const GREETING_MODES = ['calendrier', 'texte', 'aucune'] as const;
export type GreetingMode = (typeof GREETING_MODES)[number];
