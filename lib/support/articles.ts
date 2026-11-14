// Centre d'aide d'Aumatly (fichier pur, testé seul) : des articles courts, chacun sur une chose à faire, avec le lien
// vers l'endroit où la faire. Ils décrivent le produit tel qu'il est ; l'assistant d'aide ne répond qu'à partir d'eux.
import type { SupportTopic } from '@/lib/db/schema';

export type HelpArticle = {
  slug: string;
  topic: SupportTopic;
  title: string;
  summary: string;
  steps?: string[];
  body: string[];
  action?: { label: string; href: string };
  keywords: string[];
};

export const HELP_TOPICS: { key: SupportTopic; title: string; description: string }[] = [
  { key: 'demarrer', title: 'Démarrer', description: 'Relier Google, valider votre fiche, recevoir vos premières demandes.' },
  { key: 'demandes', title: 'Demandes et réponses', description: 'Réponses préparées par l’IA, relances, dates réservées.' },
  { key: 'emails', title: 'E-mails et Gmail', description: 'Le tri de votre boîte, ses libellés et ses statistiques.' },
  { key: 'agenda', title: 'Agenda et tâches', description: 'Créer, confier et suivre les tâches de l’équipe.' },
  { key: 'devis', title: 'Prestations et devis', description: 'Votre bibliothèque de prestations, vos devis et contrats.' },
  { key: 'fichiers', title: 'Fichiers et tableaux', description: 'Google Drive, tableaux préremplis et tenus à jour.' },
  { key: 'equipe', title: 'Équipe et profils', description: 'Profils, connexion des appareils par QR code.' },
  { key: 'compte', title: 'Compte et abonnement', description: 'Offre, limites, données, intelligence artificielle.' },
];

export const HELP_ARTICLES: HelpArticle[] = [
  {
    slug: 'relier-google', topic: 'demarrer', title: 'Relier votre compte Google en une fois',
    summary: 'Une seule autorisation relie Gmail, Agenda, Drive, Docs et Sheets.',
    steps: ['Ouvrez Paramètres › Connexions et intégrations.', 'Cliquez sur « Connecter Google » et choisissez votre compte.', 'Laissez toutes les cases cochées sur l’écran de Google, puis validez.'],
    body: [
      'Dès le retour dans Aumatly, le tri de votre boîte Gmail démarre, vos fichiers Drive sont indexés et votre fiche d’entreprise est rassemblée pour que vous n’ayez qu’à la valider.',
      'Aumatly pose seulement des libellés dans Gmail : il n’envoie, n’archive et ne supprime jamais vos e-mails. Si une case a été décochée sur l’écran de Google, l’application correspondante reste en pause et un bandeau vous propose de compléter la liaison.',
    ],
    action: { label: 'Ouvrir les connexions', href: '/dashboard/automatisations' },
    keywords: ['google', 'gmail', 'connexion', 'relier', 'autorisation', 'drive', 'agenda', 'sheets', 'docs', 'compte google', 'reconnecter'],
  },
  {
    slug: 'valider-fiche-entreprise', topic: 'demarrer', title: 'Valider votre fiche d’entreprise',
    summary: 'Aumatly la remplit pendant le chargement ; vous la vérifiez en une fenêtre.',
    body: [
      'Après la liaison Google, Aumatly lit la signature et le nom d’expéditeur réglés dans Gmail (téléphone, site, ville, métier) et votre adresse Gmail. Si l’intelligence artificielle est configurée, elle complète la présentation, les offres, les tarifs, la zone et le ton à partir de vos e-mails envoyés et de vos tarifs ; un montant que vous n’avez jamais écrit est retiré.',
      'Une fois le mot de l’Accueil écrit, la fenêtre « Bienvenue » montre votre fiche et d’où vient chaque champ. Corrigez ce qui doit l’être, puis « C’est parfait ». Remise à plus tard, elle revient le lendemain, et « Voir ma fiche », sur l’Accueil, ouvre la même proposition. Tout se modifie ensuite dans Paramètres › Profil de l’entreprise, où vous pouvez aussi relancer la récupération.',
    ],
    action: { label: 'Ouvrir le profil de l’entreprise', href: '/dashboard/profil' },
    keywords: ['fiche', 'profil', 'entreprise', 'signature', 'téléphone', 'site', 'mise en place', 'valider', 'pré-remplir', 'onboarding', 'informations'],
  },
  {
    slug: 'recevoir-demandes-mariages-net', topic: 'demarrer', title: 'Recevoir vos demandes Mariages.net',
    summary: 'Ajoutez votre adresse Aumatly dans Mariages.net : chaque demande arrive toute seule.',
    steps: ['Ouvrez Paramètres › Connexions et intégrations, section « Réception automatique des demandes ».', 'Copiez votre adresse Aumatly.', 'Dans votre compte Mariages.net, ajoutez-la comme adresse de notification.'],
    body: ['Chaque nouvelle demande devient une fiche dans Demandes, sans doublon. Si Gmail est relié, les demandes reçues dans votre boîte sont aussi repérées par le tri. Aumatly ne vous demande jamais votre mot de passe Mariages.net.'],
    action: { label: 'Voir mon adresse', href: '/dashboard/automatisations#reception' },
    keywords: ['mariages.net', 'mariage.net', 'demandes', 'réception', 'adresse', 'notification', 'recevoir'],
  },
  {
    slug: 'repondre-avec-ia', topic: 'demandes', title: 'Préparer une réponse avec l’IA',
    summary: 'L’IA rédige à partir de vos offres et tarifs ; rien ne part sans vous.',
    steps: ['Ouvrez une demande.', 'Cliquez sur le bouton de rédaction.', 'Relisez, corrigez si besoin, puis envoyez.'],
    body: ['L’IA ne cite que ce qui figure dans votre fiche d’entreprise et votre bibliothèque de prestations : elle n’invente aucun prix ni aucune prestation, et tout point douteux vous est signalé. Le nombre de réponses rédigées par mois dépend de votre offre.'],
    action: { label: 'Mes demandes', href: '/dashboard/demandes' },
    keywords: ['réponse', 'répondre', 'ia', 'brouillon', 'rédiger', 'générer', 'demande', 'e-mail'],
  },
  {
    slug: 'relances', topic: 'demandes', title: 'Relancer les clients qui ne répondent pas',
    summary: 'Rappels de relance, ou relances envoyées automatiquement selon votre offre.',
    body: ['Dans Paramètres › Automatisations, réglez les délais de relance. Vous pouvez aussi y activer l’envoi des relances sans relecture : un avertissement explique d’abord le risque, et l’activation est inscrite au Journal. Une demande signée arrête les relances.'],
    action: { label: 'Régler les relances', href: '/dashboard/parametres/automatisations' },
    keywords: ['relance', 'relancer', 'rappel', 'automatique', 'délai', 'sans réponse'],
  },
  {
    slug: 'automatisations', topic: 'demandes', title: 'Choisir ce qu’Aumatly envoie seul',
    summary: 'Rien ne part sans vous, sauf ce que vous activez dans Paramètres › Automatisations.',
    steps: ['Ouvrez Paramètres › Automatisations.', 'Activez l’envoi voulu, lisez l’avertissement, puis cochez la case.', 'Pour arrêter, éteignez l’interrupteur : un clic suffit.'],
    body: [
      'Par défaut, Aumatly prépare vos réponses et vous les relisez avant l’envoi. L’envoi de la première réponse ou des relances sans relecture ne s’active que dans Paramètres › Automatisations, après un avertissement qui dit ce qui change et le risque : l’IA peut se tromper, et le message part en votre nom.',
      'Chaque activation et chaque désactivation est inscrite au Journal, avec la personne et l’heure. Quel que soit le réglage, les réponses sur Mariages.net attendent toujours votre validation, et les prix viennent de votre catalogue.',
    ],
    action: { label: 'Mes automatisations', href: '/dashboard/parametres/automatisations' },
    keywords: ['automatisation', 'automatique', 'automatiquement', 'envoi automatique', 'envoyer', 'sans relecture', 'désactiver', 'activer', 'risque', 'journal', 'première réponse'],
  },
  {
    slug: 'dates-reservees', topic: 'demandes', title: 'Bloquer les dates déjà prises',
    summary: 'Les demandes sur une date prise sont signalées ; l’IA ne la promet jamais.',
    body: ['Ajoutez vos dates dans Paramètres › Profil de l’entreprise, carte « Dates déjà réservées ». Avec Google Agenda relié, vos événements comptent aussi.'],
    action: { label: 'Mes dates', href: '/dashboard/profil#agenda' },
    keywords: ['date', 'disponibilité', 'réservé', 'bloquer', 'agenda', 'conflit'],
  },
  {
    slug: 'consignes-ia', topic: 'demandes', title: 'Donner des consignes à l’IA',
    summary: 'Des règles appliquées à chaque réponse, comme « toujours proposer un appel visio ».',
    body: ['Ajoutez-les dans Paramètres › Profil de l’entreprise, carte « Consignes pour l’IA », ou écrivez-les au robot Aumatly sur Telegram. Une consigne se retire d’un clic.'],
    action: { label: 'Mes consignes', href: '/dashboard/profil#consignes' },
    keywords: ['consigne', 'règle', 'instruction', 'ia', 'telegram', 'ton'],
  },
  {
    slug: 'tri-gmail', topic: 'emails', title: 'Comment Aumatly trie votre boîte Gmail',
    summary: 'Demandes, conversations, administratif, publicités : un libellé par e-mail.',
    body: [
      'Des règles sûres passent d’abord (Mariages.net, adresses et domaines connus) ; l’IA ne départage que les cas restants, et chaque décision est tracée. Le libellé correspondant est posé dans Gmail : vos e-mails restent dans la boîte de réception, rien n’est supprimé ni archivé.',
      'Un e-mail mal rangé se reclasse en un clic depuis sa fiche. La liste E-mails montre aussi ceux qui restent à vérifier.',
    ],
    action: { label: 'Voir mes e-mails', href: '/dashboard/emails' },
    keywords: ['tri', 'gmail', 'libellé', 'catégorie', 'boîte', 'classement', 'reclasser', 'publicité', 'administratif'],
  },
  {
    slug: 'statistiques-emails', topic: 'emails', title: 'Lire l’activité et les statistiques de vos e-mails',
    summary: 'Un calendrier de l’année, les mêmes jours en barres par mois, et toutes les statistiques en plein écran.',
    body: ['Dans E-mails, le cadre Activité montre une case par jour : plus elle est claire, plus vous avez reçu d’e-mails. Survolez une case pour son détail, cliquez pour voir les e-mails de ce jour. Statistiques range ces mêmes jours en barres, mois par mois. Voir plus ouvre en plein écran les chiffres clés, les jours de la semaine, les heures, les catégories et le tableau des mois. Au-dessus de la liste, chaque chiffre filtre les e-mails : une catégorie, ou ceux à vérifier.'],
    action: { label: 'Ouvrir les e-mails', href: '/dashboard/emails' },
    keywords: ['statistiques', 'stats', 'activité', 'calendrier', 'heatmap', 'graphique', 'volume'],
  },
  {
    slug: 'creer-tache', topic: 'agenda', title: 'Créer et envoyer une tâche',
    summary: 'Un clic, la fiche de la tâche, et la personne la reçoit en direct.',
    steps: ['Dans Agenda › Tâches (ou depuis l’accueil), cliquez sur « + Nouvelle tâche ».', 'Indiquez la tâche, pour qui, le client et le devis, l’échéance et le temps si vous le connaissez.', 'Cliquez sur « Envoyer la tâche ».'],
    body: ['La personne choisie la reçoit aussitôt sur ses appareils, indique son temps (marge comprise) et Aumatly la place dans son planning. Elle la valide une fois terminée ; la discussion de la tâche sert aux questions et aux retours.'],
    action: { label: 'Ouvrir les tâches', href: '/dashboard/taches' },
    keywords: ['tâche', 'tache', 'créer', 'envoyer', 'confier', 'planning', 'agenda', 'cuisine', 'équipe'],
  },
  {
    slug: 'taches-devis-signe', topic: 'agenda', title: 'Préparer les tâches d’un devis signé avec l’IA',
    summary: 'Dès la signature, Aumatly propose de préparer les tâches de l’événement.',
    body: ['Sur l’accueil et dans Agenda › Tâches, « Préparer les tâches » ouvre la préparation : l’IA lit le devis et propose la liste, vous la relisez, confiez chaque tâche, puis l’envoyez. « Non merci » écarte la proposition ; elle disparaît aussi dès qu’une tâche cite le devis.'],
    action: { label: 'Ouvrir les tâches', href: '/dashboard/taches' },
    keywords: ['devis signé', 'tâches', 'ia', 'production', 'recettes', 'préparer', 'automatiser'],
  },
  {
    slug: 'qr-code-appareil', topic: 'equipe', title: 'Connecter un appareil à un profil par QR code',
    summary: 'Scannez le QR code : l’appareil est connecté au profil, sans mot de passe.',
    steps: ['Ouvrez Paramètres › Profils.', 'Sur le profil voulu, cliquez sur « Connecter un appareil ».', 'Scannez le QR code avec le téléphone ou la tablette.'],
    body: ['Le QR code sert une seule fois et expire au bout de 10 minutes. L’appareil reste connecté 30 jours ; « Déconnecter les appareils » les déconnecte tous à distance.'],
    action: { label: 'Ouvrir les profils', href: '/dashboard/equipe' },
    keywords: ['qr', 'qr code', 'appareil', 'téléphone', 'tablette', 'connexion', 'profil', 'scanner'],
  },
  {
    slug: 'profils-equipe', topic: 'equipe', title: 'Créer des profils pour votre équipe',
    summary: 'Un profil par personne, avec son métier ; le nombre dépend de votre offre.',
    body: ['Dans Paramètres › Profils, « Créer le profil » ajoute une personne (nom et métier). Chaque profil reçoit ses tâches et peut répondre. Le nombre de profils est limité par votre offre, pas le nombre d’appareils.'],
    action: { label: 'Ouvrir les profils', href: '/dashboard/equipe' },
    keywords: ['profil', 'équipe', 'membre', 'cuisinier', 'métier', 'limite', 'ajouter'],
  },
  {
    slug: 'bibliotheque-prestations', topic: 'devis', title: 'Créer votre bibliothèque de prestations',
    summary: 'Prix, unité, TVA, formules, options et conditions, une fois pour toutes.',
    steps: ['Ouvrez Devis et contrats › Prestations.', 'Cliquez sur « + Nouvelle prestation ».', 'Remplissez la fiche puis « Ajouter à la bibliothèque ».'],
    body: ['Une prestation peut avoir des formules (une autre version à un autre prix) et des options payantes ; joignez images et documents, rangés dans votre Drive. Avec le tableur Aumatly relié, nom, description, prix, unité et TVA restent synchronisés avec l’onglet Tarifs.'],
    action: { label: 'Ouvrir les prestations', href: '/dashboard/tarifs' },
    keywords: ['prestation', 'tarif', 'prix', 'catalogue', 'formule', 'option', 'tva', 'unité', 'bibliothèque'],
  },
  {
    slug: 'preparer-devis', topic: 'devis', title: 'Préparer un devis Word',
    summary: 'Aux prix de votre bibliothèque, formules et options comprises.',
    body: ['Depuis la fiche d’une demande, cochez les prestations, choisissez la formule et les options, puis « Préparer le devis Word ». Aumatly remplit le document avec les informations de la demande ; il n’est jamais envoyé automatiquement.'],
    action: { label: 'Mes demandes', href: '/dashboard/demandes' },
    keywords: ['devis', 'word', 'document', 'préparer', 'prix', 'remise', 'validité'],
  },
  {
    slug: 'devis-signe-acompte', topic: 'devis', title: 'Marquer un devis signé et suivre l’acompte',
    summary: 'La demande passe « signée », les relances s’arrêtent.',
    body: ['Dans Devis et contrats › Contrats et paiements, indiquez le devis signé : la demande passe « signée » avec le montant du devis, et vous suivez l’acompte reçu. Aumatly propose ensuite de préparer les tâches de l’événement.'],
    action: { label: 'Contrats et paiements', href: '/dashboard/contrats' },
    keywords: ['signé', 'signature', 'contrat', 'acompte', 'paiement'],
  },
  {
    slug: 'nouveau-tableau', topic: 'fichiers', title: 'Créer un tableau vide, prérempli ou depuis un modèle',
    summary: '« + Nouveau tableau » dans Fichiers › Tableaux.',
    body: [
      'Un tableau est vide par défaut. Vous pouvez aussi le préremplir avec vos clients, vos devis, vos prestations ou les tâches de l’équipe, ou avec les colonnes d’un modèle que vous créez dans le même dialogue.',
      'Chaque tableau est un tableur Google rangé dans le dossier « Aumatly » de votre Drive, affiché comme un fichier : ouvrez-le dans Aumatly avec tous les outils, renommez-le ou supprimez-le (il part dans la corbeille du Drive).',
    ],
    action: { label: 'Ouvrir les tableaux', href: '/dashboard/tableur' },
    keywords: ['tableau', 'tableur', 'sheets', 'google sheets', 'nouveau', 'modèle', 'préremplir', 'colonnes'],
  },
  {
    slug: 'tableaux-tenus-a-jour', topic: 'fichiers', title: 'Les tableaux tenus à jour par Aumatly',
    summary: 'Aumatly propose « Voulez-vous créer le tableau … ? », puis le met à jour tout seul.',
    body: ['Quand une source a assez de données, Aumatly propose un tableau ; rien n’est créé sans « Créer le tableau ». Son onglet est réécrit quand les données changent (Google Sheets avertit avant une modification) ; ajoutez vos propres onglets à côté, ils restent intacts.'],
    action: { label: 'Ouvrir les tableaux', href: '/dashboard/tableur' },
    keywords: ['tableau', 'mise à jour', 'automatique', 'proposition', 'synchronisé', 'tenu à jour'],
  },
  {
    slug: 'fichiers-drive', topic: 'fichiers', title: 'Retrouver vos fichiers Google Drive',
    summary: 'Tri par poids, date ou auteur, aperçu, galerie.',
    body: ['Fichiers › Drive montre les fichiers de votre compte Google relié, tenus à jour en arrière-plan. Les documents et tableaux s’ouvrent directement dans Aumatly.'],
    action: { label: 'Ouvrir Fichiers', href: '/dashboard/fichiers' },
    keywords: ['drive', 'fichier', 'document', 'dossier', 'google drive', 'aperçu'],
  },
  {
    slug: 'offre-limites', topic: 'compte', title: 'Voir votre offre et ses limites',
    summary: 'Réponses IA du mois, profils, et changement d’offre.',
    body: ['La pastille en haut de l’écran montre votre offre et où en est le mois. Paramètres › Facturation et abonnement détaille les limites et permet de changer d’offre.'],
    action: { label: 'Facturation et abonnement', href: '/dashboard/abonnement' },
    keywords: ['abonnement', 'offre', 'forfait', 'prix', 'limite', 'facture', 'paiement'],
  },
  {
    slug: 'mes-donnees', topic: 'compte', title: 'Télécharger vos données',
    summary: 'Vos demandes et vos échanges, en un fichier.',
    body: ['Paramètres › Mes données télécharge vos données au format CSV, celles de votre espace uniquement.'],
    action: { label: 'Mes données', href: '/dashboard/export' },
    keywords: ['données', 'export', 'csv', 'télécharger', 'rgpd'],
  },
  {
    slug: 'salutation-accueil', topic: 'compte', title: 'Choisir la salutation de l’Accueil',
    summary: 'Le calendrier écrit un petit mot, un texte le remplace, ou rien du tout.',
    body: [
      'À chaque ouverture d’Aumatly, les cases du calendrier de l’Accueil écrivent un petit mot (Bienvenue la toute première fois, Bonjour le matin, Bonsoir le soir, Bon retour après une semaine d’absence), puis prennent les couleurs de vos jours. Si votre appareil demande moins d’animations, le mot apparaît d’un coup, puis un simple fondu.',
      'Paramètres › Salutation propose aussi un texte au-dessus du calendrier, sans animation, ou aucune salutation. Le choix vaut pour le navigateur où vous le faites.',
    ],
    action: { label: 'Ouvrir la salutation', href: '/dashboard/parametres/salutation' },
    keywords: ['salutation', 'bonjour', 'bienvenue', 'accueil', 'calendrier', 'animation', 'mot', 'texte', 'enlever', 'désactiver'],
  },
  {
    slug: 'intelligence-artificielle', topic: 'compte', title: 'L’intelligence artificielle d’Aumatly',
    summary: 'Laquelle, son état et sa consommation.',
    body: ['Paramètres › Intelligence artificielle indique l’IA utilisée et son état. Chaque appel est tracé et plafonné ; l’IA ne fixe jamais un prix et ne modifie pas ses propres consignes. Sans IA configurée, Aumatly continue de fonctionner : tri par règles, fiche lue dans Gmail, tâches depuis les lignes du devis.'],
    action: { label: 'Intelligence artificielle', href: '/dashboard/parametres/ia' },
    keywords: ['ia', 'intelligence artificielle', 'gemini', 'grok', 'modèle', 'consommation', 'clé'],
  },
];

/** Sans accents ni majuscules. */
export const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr-FR');
const STOP = new Set(['le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'et', 'ou', 'a', 'au', 'aux', 'en', 'pour', 'sur', 'dans', 'comment', 'mon', 'ma', 'mes', 'je', 'est', 'ce', 'que', 'qui', 'pas', 'ne', 'il', 'on', 'faire', 'peux', 'puis', 'quoi', 'avec', 'se', 'sa', 'son', 'ses', 'd', 'l', 'j', 'y']);

export function words(query: string): string[] {
  return fold(query).split(/[^a-z0-9.@]+/).filter((word) => word.length > 1 && !STOP.has(word));
}

/** Articles qui répondent le mieux à la question (titre et mots-clés d'abord), du plus pertinent au moins pertinent. */
export function searchArticles(query: string, limit = 8): HelpArticle[] {
  const terms = words(query);
  if (!terms.length) return [];
  const scored = HELP_ARTICLES.map((article) => {
    const title = fold(article.title);
    const keywords = article.keywords.map(fold);
    const text = fold(`${article.summary} ${article.body.join(' ')} ${(article.steps ?? []).join(' ')}`);
    let score = 0;
    for (const term of terms) {
      const stem = term.length > 5 ? term.slice(0, -1) : term;
      if (title.includes(stem)) score += 5;
      if (keywords.some((keyword) => keyword.includes(stem) || (stem.length > 3 && stem.includes(keyword)))) score += 4;
      if (text.includes(stem)) score += 1;
    }
    return { article, score };
  }).filter((row) => row.score > 0);
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((row) => row.article);
}

export const articleBySlug = (slug: string) => HELP_ARTICLES.find((article) => article.slug === slug) ?? null;
export const topicTitle = (topic: SupportTopic) => HELP_TOPICS.find((entry) => entry.key === topic)?.title ?? 'Autre';
