export const DEFAULT_TEMPLATES = [
  {
    name: 'Première réponse',
    kind: 'reponse' as const,
    subject: 'Votre mariage du {{date}} — {{entreprise}}',
    body: 'Bonjour {{prenoms}},\n\nMerci beaucoup pour votre message et félicitations pour votre mariage !\n\n[Présentez en deux phrases votre approche et ce qui vous rend unique.]\n\nPour vous proposer une offre adaptée, pourriez-vous me dire en quelques mots comment vous imaginez cette journée ? Je vous propose aussi un appel de 15 minutes cette semaine, au moment qui vous arrange.\n\nBelle journée,\n{{signature}}',
  },
  {
    name: 'Relance douce',
    kind: 'relance' as const,
    subject: 'Suite à votre demande — {{entreprise}}',
    body: 'Bonjour {{prenoms}},\n\nJe me permets de revenir vers vous au sujet de votre mariage du {{date}}. Avez-vous eu le temps de réfléchir à votre projet ?\n\nJe reste disponible pour un appel ou pour répondre à vos questions.\n\nBelle journée,\n{{signature}}',
  },
];
