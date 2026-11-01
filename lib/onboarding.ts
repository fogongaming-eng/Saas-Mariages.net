/**
 * Mise en place guidée : les étapes qui rendent Aumatly opérationnel pour un prestataire.
 * Chaque étape est cochée d'après ce qui existe vraiment en base, jamais d'après un clic.
 */

export type SetupState = {
  hasProfile: boolean;
  /** Une fiche d'activité préparée par l'IA attend la validation du prestataire. */
  profileSuggested?: boolean;
  receivedByEmail: boolean;
  googleConnected: boolean;
  googleAvailable: boolean;
  blockedDates: number;
  alertDestinations: number;
  aiUsed: boolean;
  hasLeads: boolean;
};

export type SetupStep = {
  id: 'profil' | 'reception' | 'agenda' | 'alertes' | 'essai';
  title: string;
  why: string;
  cta: string;
  href: string;
  /** Lien vers une route d'API (liaison Google) : navigation complète, pas de transition côté client. */
  external?: boolean;
  /** Logo de marque (`BrandIcon`), sinon icône générique. */
  brand?: string;
  optional: boolean;
  done: boolean;
};

export function setupSteps(state: SetupState): SetupStep[] {
  return [
    {
      id: 'profil',
      title: state.profileSuggested && !state.hasProfile ? 'Vérifier votre activité, pré-remplie par l’IA' : 'Décrire vos offres et vos tarifs',
      why: state.profileSuggested && !state.hasProfile
        ? 'Aumatly a préparé votre fiche à partir de vos e-mails et de vos tarifs : relisez, corrigez, enregistrez.'
        : 'L’IA ne cite que ce que vous écrivez ici : aucun prix ni aucune prestation ne sont inventés.',
      cta: state.profileSuggested && !state.hasProfile ? 'Vérifier ma fiche' : 'Remplir mon activité',
      href: '/dashboard/profil',
      optional: false,
      done: state.hasProfile,
    },
    {
      id: 'reception',
      title: 'Recevoir vos demandes automatiquement',
      why: 'Ajoutez votre adresse Aumatly dans Mariages.net : chaque nouvelle demande arrive ici toute seule.',
      cta: 'Voir mon adresse',
      href: '/dashboard/automatisations#reception',
      optional: false,
      done: state.receivedByEmail,
    },
    state.googleAvailable
      ? {
          id: 'agenda',
          title: 'Connecter votre compte Google',
          why: 'Une seule autorisation relie Gmail, Agenda, Drive, Docs et Sheets : e-mails triés, dates déjà prises repérées, suivi dans votre tableur. Aucune valeur à copier.',
          cta: 'Connecter Google',
          href: '/api/google/start',
          external: true,
          brand: 'googlecalendar',
          optional: true,
          done: state.googleConnected || state.blockedDates > 0,
        }
      : {
          id: 'agenda',
          title: 'Indiquer vos dates déjà réservées',
          why: 'Aumatly signale les demandes sur ces dates et l’IA ne promet jamais une date prise.',
          cta: 'Ajouter mes dates',
          href: '/dashboard/profil#agenda',
          optional: true,
          done: state.googleConnected || state.blockedDates > 0,
        },
    {
      id: 'alertes',
      title: 'Être prévenu sur votre téléphone',
      why: 'Un message à chaque nouvelle demande, sur l’application de votre choix (Telegram, Discord…).',
      cta: 'Choisir une application',
      href: '/dashboard/automatisations#connexions',
      brand: 'telegram',
      optional: true,
      done: state.alertDestinations > 0,
    },
    {
      id: 'essai',
      title: 'Préparer une première réponse',
      why: 'Ouvrez une demande et générez la réponse : vous la relisez, rien ne part sans vous.',
      cta: state.hasLeads ? 'Ouvrir mes demandes' : 'Ajouter une demande',
      href: state.hasLeads ? '/dashboard/demandes' : '/dashboard/demandes/nouvelle',
      optional: false,
      done: state.aiUsed,
    },
  ];
}
