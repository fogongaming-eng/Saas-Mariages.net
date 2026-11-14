import {
  Activity, CreditCard, Download, FileText, Hand, LifeBuoy, Plug, Sparkles, Store, UserRound, Users, Zap, type LucideIcon,
} from 'lucide-react';

/** Un réglage : sa page, ce qu'on y règle, et les mots qu'on taperait pour le chercher. */
export type SettingsEntry = { href: string; title: string; description: string; keywords: string[]; icon: LucideIcon };
export type SettingsGroup = { label: string; items: SettingsEntry[] };

/**
 * Les réglages, rangés par catégorie (seulement des pages qui existent et règlent vraiment quelque chose). En mode
 * Paramètres, la barre latérale affiche cette liste à la place du menu ; la recherche des réglages la parcourt.
 */
export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    label: 'Vous et votre entreprise',
    items: [
      { href: '/dashboard/compte', title: 'Mon compte', description: 'Nom, e-mail, mot de passe, déconnexion, suppression du compte.', keywords: ['compte', 'mot de passe', 'e-mail', 'email', 'nom', 'photo', 'déconnexion', 'supprimer', 'sécurité'], icon: UserRound },
      { href: '/dashboard/profil', title: 'Profil de l’entreprise', description: 'Activité, coordonnées, zone et ton, récupérés pour vous puis validés : ce que l’IA utilise pour répondre comme vous.', keywords: ['entreprise', 'activité', 'nom commercial', 'zone', 'ton', 'signature', 'présentation', 'mise en place', 'informations', 'téléphone', 'site web', 'coordonnées', 'récupérer', 'relancer'], icon: Store },
      { href: '/dashboard/parametres/salutation', title: 'Salutation', description: 'Ce que l’Accueil vous dit à l’ouverture : un mot écrit par le calendrier, un texte, ou rien.', keywords: ['salutation', 'bonjour', 'bienvenue', 'accueil', 'calendrier', 'animation', 'mot', 'texte', 'message'], icon: Hand },
    ],
  },
  {
    label: 'Équipe',
    items: [
      { href: '/dashboard/equipe', title: 'Profils', description: 'Un profil par personne ; chaque appareil s’y connecte par QR code.', keywords: ['équipe', 'profil', 'membre', 'cuisinier', 'qr', 'qr code', 'appareil', 'téléphone', 'tablette', 'inviter', 'métier'], icon: Users },
    ],
  },
  {
    label: 'Connexions et intelligence artificielle',
    items: [
      { href: '/dashboard/automatisations', title: 'Connexions et intégrations', description: 'Google (Gmail, Agenda, Drive, Docs, Sheets), Mariages.net, Telegram, Discord, téléphone.', keywords: ['connexion', 'google', 'gmail', 'agenda', 'calendar', 'drive', 'docs', 'sheets', 'mariages.net', 'telegram', 'discord', 'whatsapp', 'sms', 'téléphone', 'appels', 'notifications', 'intégration'], icon: Plug },
      { href: '/dashboard/parametres/ia', title: 'Intelligence artificielle', description: 'L’IA qui trie, préremplit et rédige pour vous : laquelle, son état, sa consommation.', keywords: ['ia', 'intelligence artificielle', 'gemini', 'grok', 'ollama', 'claude', 'clé', 'modèle', 'jetons', 'tokens', 'consommation'], icon: Sparkles },
      { href: '/dashboard/parametres/automatisations', title: 'Automatisations', description: 'Ce qu’Aumatly fait seul : préparer vos réponses et, si vous l’activez, les envoyer sans relecture.', keywords: ['automatisation', 'automatique', 'envoi automatique', 'envoyer seul', 'sans relecture', 'relance automatique', 'relances', 'brouillon', 'validation', 'risque', 'délai'], icon: Zap },
      { href: '/dashboard/modeles', title: 'Modèles de réponse', description: 'Vos textes de réponse et de relance, repris par l’IA.', keywords: ['modèle', 'réponse', 'relance', 'texte', 'message', 'template'], icon: FileText },
    ],
  },
  {
    label: 'Abonnement et données',
    items: [
      { href: '/dashboard/abonnement', title: 'Facturation et abonnement', description: 'Votre offre, ses limites (profils, réponses IA) et la facturation.', keywords: ['abonnement', 'offre', 'forfait', 'facturation', 'facture', 'paiement', 'prix', 'limite', 'profils'], icon: CreditCard },
      { href: '/dashboard/export', title: 'Mes données', description: 'Télécharger vos demandes et vos échanges.', keywords: ['données', 'export', 'télécharger', 'csv', 'rgpd', 'confidentialité'], icon: Download },
      { href: '/dashboard/activite', title: 'Journal', description: 'Tout ce qui s’est passé dans votre espace, et qui l’a fait.', keywords: ['journal', 'activité', 'historique', 'sécurité', 'connexion', 'qui', 'confidentialité'], icon: Activity },
    ],
  },
  {
    label: 'Aide',
    items: [
      { href: '/dashboard/aide', title: 'Aide et support', description: 'Guides, questions fréquentes, contacter l’équipe Aumatly.', keywords: ['aide', 'support', 'faq', 'question', 'contact', 'problème', 'guide'], icon: LifeBuoy },
    ],
  },
];

export const SETTINGS_ENTRIES = SETTINGS_GROUPS.flatMap((group) => group.items);

/**
 * Réglages sans objet pour cette personne : un profil ouvert par QR code n'a pas de compte e-mail à régler, et seul le
 * responsable de l'espace a l'Accueil qui salue (les profils de l'équipe ouvrent sur leurs tâches).
 */
export function hiddenSettingsFor(user: { kind: string | null }, role: string): string[] {
  return [
    ...(user.kind === 'profil' ? ['/dashboard/compte'] : []),
    ...(role === 'owner' ? [] : ['/dashboard/parametres/salutation']),
  ];
}

/** Sans accents ni majuscules : « Téléphone » se trouve en tapant « telephone ». */
export const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Réglages qui contiennent tous les mots tapés (titre, description, mots-clés), les titres d'abord. */
export function searchSettings(query: string, entries: SettingsEntry[] = SETTINGS_ENTRIES): SettingsEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return entries;
  const scored = entries.map((entry) => {
    const title = fold(entry.title);
    const haystack = `${title} ${fold(entry.description)} ${entry.keywords.map(fold).join(' ')}`;
    if (!words.every((word) => haystack.includes(word))) return null;
    return { entry, score: words.filter((word) => title.includes(word)).length };
  }).filter((row): row is { entry: SettingsEntry; score: number } => row !== null);
  return scored.sort((a, b) => b.score - a.score).map((row) => row.entry);
}
