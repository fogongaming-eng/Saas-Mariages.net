import { partialNote, unavailableReason, type Automation, type AutomationConsent, type AutomationContext, type AutomationId } from './catalog';
import { historySentence, type AutomationHistory } from './journal';

/** Ce que la page des Paramètres montre d'une automatisation. */
export type AutomationView = {
  id: AutomationId;
  title: string;
  description: string;
  enabled: boolean;
  /** Pourquoi elle ne peut pas s'activer ici (affiché quand elle est éteinte). */
  unavailable: string | null;
  /** Ce qu'il faut savoir en plus : en attente, ce qui reste à valider, une activation sans trace au Journal. */
  note: string | null;
  /** « Activé le 14 nov. 2026 à 18:05 par Camille Martin. » */
  history: string | null;
  consent: AutomationConsent | null;
};

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function automationView(automation: Automation, enabled: boolean, context: AutomationContext, history: AutomationHistory | null): AutomationView {
  const unavailable = unavailableReason(automation, context);
  const notes: string[] = [];
  if (enabled && unavailable) notes.push(`En attente : ${lowerFirst(unavailable)}`);
  const partial = partialNote(automation, context);
  if (partial) notes.push(partial);
  // Activé avant le centre des automatisations (ou hors de lui) : aucune confirmation n'est inscrite au Journal.
  if (automation.consent && enabled && !history?.enabled) notes.push('Activé sans confirmation inscrite au Journal : désactivez puis réactivez pour l’y inscrire.');
  return {
    id: automation.id,
    title: automation.title,
    description: automation.description,
    enabled,
    unavailable,
    note: notes.length ? notes.join(' ') : null,
    history: history ? historySentence(history) : null,
    consent: automation.consent,
  };
}

/** Phrase de la page Demandes quand un envoi sans relecture agit vraiment ; `null` s'il n'y en a aucun. */
export function activeSendsSentence(active: AutomationId[]): string | null {
  const reply = active.includes('premiere-reponse');
  const followUps = active.includes('relances');
  if (reply && followUps) return 'Envois automatiques activés : la première réponse, quand tout est sûr, et les relances partent sans relecture.';
  if (reply) return 'Envoi automatique activé : la première réponse part sans relecture quand tout est sûr.';
  if (followUps) return 'Envoi automatique activé : les relances partent sans relecture.';
  return null;
}
