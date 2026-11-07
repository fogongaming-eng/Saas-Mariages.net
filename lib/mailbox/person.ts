/**
 * « Est-ce une personne qui écrit ? » — règle déterministe (règle 4 : le code avant l'IA).
 * Un e-mail envoyé par un robot, une marque, une boîte de service ou une liste de diffusion n'est pas une
 * personne : il ne doit jamais devenir une demande de mariage.
 *
 * Les notifications des plateformes de mariage (Mariages.net…) ne passent pas par ici : elles relaient la demande
 * d'une vraie personne (le client) et sont reconnues avant ce filtre, dans `ruleDecision`.
 */

export type PersonCheckInput = {
  from: string | null;
  replyTo?: string | null;
  listUnsubscribe?: boolean;
  bulk?: boolean;
  listId?: string | null;
  /** En-tête `Auto-Submitted` présent et différent de « no » (réponse automatique, notification…). */
  autoSubmitted?: boolean;
};

export type PersonVerdict = { person: boolean; reason: string };

/** Adresses « de rôle » : jamais une personne qui écrit à titre individuel. */
const ROLE_LOCAL = new RegExp(
  '^(?:' + [
    'no[-_.]?reply', 'do[-_.]?not[-_.]?reply', 'donotreply', 'ne[-_.]?pas[-_.]?repondre', 'ne[-_.]?pas[-_.]?répondre',
    'mailer[-_.]?daemon', 'postmaster', 'bounces?', 'return[-_.]?path', 'daemon', 'automated?', 'auto[-_.]?reply',
    'newsletters?', 'news', 'marketing', 'promo(?:tions?)?', 'offres?', 'deals?', 'digest', 'updates?', 'mailing',
    'notifications?', 'notify', 'alerts?', 'alertes?', 'system', 'systeme', 'robot', 'bot',
    'contact', 'contacts', 'info', 'infos', 'information', 'hello', 'hi', 'bonjour', 'salut',
    'support', 'help', 'aide', 'assistance', 'service', 'services', 'sav', 'client', 'clients', 'customer[-_.]?(?:care|service|success)',
    'team', 'equipe', 'équipe', 'admin', 'administration', 'accueil', 'reception', 'secretariat', 'secrétariat',
    'billing', 'invoice', 'invoices', 'facturation', 'facture', 'factures', 'compta', 'comptabilite', 'comptabilité', 'paiement', 'payments?',
    'orders?', 'commandes?', 'reservations?', 'réservations?', 'booking', 'bookings', 'sales', 'commercial', 'vente', 'ventes',
    'security', 'securite', 'sécurité', 'abuse', 'privacy', 'legal', 'rgpd', 'dpo', 'jobs?', 'recrutement', 'careers?', 'press', 'presse',
  ].join('|') + ')(?:[-_.+].*)?$',
  'i',
);

/** Nom d'affichage qui désigne un service ou une société, pas un individu. */
const ORG_NAME = /\b(?:l['’]?[ée]quipe|team|support|service|services|notifications?|newsletter|no-?reply|noreply|robot|bot|mailer|alertes?|sav|billing|facturation|s\.?a\.?s\.?u?|s\.?a\.?r\.?l\.?|e\.?u\.?r\.?l\.?|inc\.?|llc|ltd|gmbh|corp\.?|group|groupe)\b|\.(?:com|fr|net|io|org|ai|app)\b|@/i;

/** Texte « du système » dans le local-part : identifiants aléatoires, adresses de rebond, variable d'enveloppe. */
const MACHINE_LOCAL = /=|\+bounce|^bounce|--|^[a-f0-9]{24,}$|^[a-z0-9]{28,}$|\d{6,}/i;

/** Boîtes grand public : signal fort qu'une personne écrit depuis sa propre adresse. */
export const CONSUMER_DOMAINS = [
  'gmail.com', 'googlemail.com', 'outlook.com', 'outlook.fr', 'hotmail.com', 'hotmail.fr', 'live.com', 'live.fr', 'msn.com',
  'yahoo.com', 'yahoo.fr', 'icloud.com', 'me.com', 'orange.fr', 'wanadoo.fr', 'free.fr', 'sfr.fr', 'neuf.fr', 'laposte.net',
  'bbox.fr', 'proton.me', 'protonmail.com', 'gmx.fr', 'gmx.com', 'aol.com',
];

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

/** Adresse seule, en minuscules. */
export function addressOf(value: string | null | undefined): string | null {
  return value?.match(EMAIL)?.[0]?.toLowerCase() ?? null;
}

/** Nom d'affichage (« Léa Martin » dans `Léa Martin <lea@gmail.com>`), sans guillemets. */
export function displayNameOf(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value.match(/^\s*"?([^"<]*?)"?\s*</);
  const name = match?.[1]?.trim();
  return name ? name : null;
}

function verdict(person: boolean, reason: string): PersonVerdict {
  return { person, reason };
}

/** Contrôle d'une adresse seule (rôle, système, nom de société). `null` = rien à reprocher. */
function addressProblem(value: string | null | undefined): string | null {
  const address = addressOf(value);
  if (!address) return 'Expéditeur sans adresse lisible';
  const [local = ''] = address.split('@');
  if (ROLE_LOCAL.test(local)) return 'Adresse de service (pas une personne)';
  if (MACHINE_LOCAL.test(local)) return 'Adresse générée par un système';
  const name = displayNameOf(value);
  if (name && ORG_NAME.test(name)) return 'Nom d’expéditeur de type société ou service';
  return null;
}

/** Verdict motivé : le motif est affiché dans « E-mails triés ». */
export function personVerdict(email: PersonCheckInput): PersonVerdict {
  if (email.autoSubmitted) return verdict(false, 'Envoi automatique (en-tête Auto-Submitted)');
  if (email.listUnsubscribe || email.bulk || email.listId) return verdict(false, 'Liste de diffusion ou lettre d’information');

  const problem = addressProblem(email.from);
  if (problem) {
    // Formulaire de contact d'un site : envoyé par une adresse technique, mais « Répondre à » = la personne qui a écrit.
    const from = addressOf(email.from);
    const reply = addressOf(email.replyTo);
    if (from && reply && reply !== from && addressProblem(email.replyTo) === null) {
      return verdict(true, 'Message d’une personne relayé par un formulaire (Répondre à)');
    }
    return verdict(false, problem);
  }

  const domain = addressOf(email.from)!.split('@')[1] ?? '';
  return CONSUMER_DOMAINS.includes(domain) ? verdict(true, 'Boîte personnelle') : verdict(true, 'Adresse nominative');
}

export function isPersonSender(email: PersonCheckInput): boolean {
  return personVerdict(email).person;
}
