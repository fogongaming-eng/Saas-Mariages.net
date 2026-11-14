/**
 * Ce qu'Aumatly fait seul (décision du fondateur, 14 nov. 2026 : `docs/VISION-PRODUIT.md`, partie 4). Chaque
 * automatisation correspond à une colonne de l'équipe ; celles qui font partir un message sans relecture portent un
 * avertissement versionné, affiché et accepté avant l'activation. Changer un texte d'avertissement, c'est changer sa
 * version : une activation envoyée avec l'ancienne est refusée, et le Journal garde la version acceptée.
 */

export const AUTOMATION_IDS = ['brouillon', 'premiere-reponse', 'relances'] as const;
export type AutomationId = (typeof AUTOMATION_IDS)[number];

/** Ce qui rend une automatisation possible sur ce serveur et pour cette équipe. */
export type AutomationContext = {
  /** Un fournisseur d'envoi d'e-mails est configuré sur le serveur. */
  emailReady: boolean;
  /** Le profil de l'agent de rédaction autorise l'envoi sans validation (fermé pendant la phase de lancement). */
  autoSendAllowed: boolean;
  /** L'offre de l'équipe comprend les relances automatiques. */
  followUpAllowed: boolean;
};

export type AutomationConsent = {
  version: string;
  question: string;
  changes: string;
  safeguards: string;
  risk: string;
  acceptance: string;
  confirm: string;
};

export type Automation = {
  id: AutomationId;
  column: 'autoDraft' | 'autoReply' | 'autoFollowUp';
  title: string;
  description: string;
  /** Nom au Journal, suivi de « activé » ou « désactivé ». */
  journalName: string;
  /** Avertissement à accepter avant d'activer ; absent quand rien ne part sans relecture. */
  consent: AutomationConsent | null;
};

const ACCEPTANCE = 'J’ai compris : je prends la responsabilité de ces envois.';
const NO_EMAIL = 'L’envoi d’e-mails n’est pas encore configuré sur le serveur.';

export const AUTOMATIONS: readonly Automation[] = [
  {
    id: 'brouillon',
    column: 'autoDraft',
    title: 'Préparer une réponse à chaque demande',
    description: 'L’IA rédige un brouillon dès l’arrivée de la demande. Vous le relisez avant l’envoi.',
    journalName: 'Brouillon à chaque demande',
    consent: null,
  },
  {
    id: 'premiere-reponse',
    column: 'autoReply',
    title: 'Envoyer la première réponse sans relecture',
    description: 'Par e-mail, dès l’arrivée de la demande, seulement quand tout est sûr : adresse connue, date libre, rien à vérifier.',
    journalName: 'Envoi automatique de la première réponse',
    consent: {
      version: '2026-11-14',
      question: 'Envoyer la première réponse sans relecture ?',
      changes: 'Dès qu’une demande arrive par e-mail, la réponse préparée par l’IA part au client sans attendre votre relecture.',
      safeguards: 'Elle ne part que si tout est sûr : adresse du client connue, date libre, aucun point à vérifier. Sinon, le brouillon vous attend comme aujourd’hui. Les réponses sur Mariages.net attendent toujours votre validation.',
      risk: 'L’IA peut se tromper sur un détail de la demande, le ton ou une formule, et le message part en votre nom.',
      acceptance: ACCEPTANCE,
      confirm: 'Activer l’envoi',
    },
  },
  {
    id: 'relances',
    column: 'autoFollowUp',
    title: 'Envoyer les relances sans relecture',
    description: 'Sans réponse du client, la relance part seule aux délais choisis, et s’arrête dès qu’il répond ou que la demande est close.',
    journalName: 'Envoi automatique des relances',
    consent: {
      version: '2026-11-14',
      question: 'Envoyer les relances sans relecture ?',
      changes: 'Quand un client ne répond pas, la relance part seule par e-mail aux délais choisis, sans attendre votre relecture.',
      safeguards: 'Elle s’arrête dès que le client répond ou que la demande est close. Les relances sur Mariages.net attendent toujours votre validation.',
      risk: 'Une relance peut partir alors que vous avez déjà échangé avec le client autrement, par téléphone ou en rendez-vous : pensez à mettre la demande à jour.',
      acceptance: ACCEPTANCE,
      confirm: 'Activer les relances',
    },
  },
];

export function automationById(id: string): Automation | null {
  return AUTOMATIONS.find((automation) => automation.id === id) ?? null;
}

/** Pourquoi cette automatisation ne peut pas s'activer ici ; `null` si elle le peut. */
export function unavailableReason(automation: Automation, context: AutomationContext): string | null {
  if (automation.id === 'premiere-reponse') {
    if (!context.emailReady) return NO_EMAIL;
    if (!context.autoSendAllowed) return 'Pendant la phase de lancement, chaque réponse rédigée par l’IA attend votre validation.';
  }
  if (automation.id === 'relances') {
    if (!context.followUpAllowed) return 'Votre offre ne comprend pas l’envoi automatique des relances.';
    if (!context.emailReady) return NO_EMAIL;
  }
  return null;
}

/** Ce qui reste soumis à validation alors que l'automatisation est possible. */
export function partialNote(automation: Automation, context: AutomationContext): string | null {
  if (automation.id === 'relances' && unavailableReason(automation, context) === null && !context.autoSendAllowed) {
    return 'Pendant la phase de lancement, seules les relances écrites à partir de vos modèles partent seules ; celles rédigées par l’IA attendent votre validation.';
  }
  return null;
}

/** Activée et possible : elle agit vraiment. */
export function isEffective(automation: Automation, enabled: boolean, context: AutomationContext): boolean {
  return enabled && unavailableReason(automation, context) === null;
}
