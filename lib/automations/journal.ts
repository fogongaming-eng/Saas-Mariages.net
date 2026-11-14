import { AUTOMATION_IDS, automationById, type AutomationId } from './catalog';

/**
 * Inscription des automatisations au Journal (`activity_logs`, colonne `action`, sans changement de schéma) :
 * `AUTOMATION_ON:<id>:<version de l'avertissement accepté>` ou `AUTOMATION_OFF:<id>`. La personne et l'heure sont
 * celles de la ligne du Journal.
 */

const ON = 'AUTOMATION_ON';
const OFF = 'AUTOMATION_OFF';

/** Motif SQL des lignes d'automatisation (le « _ » est échappé : il vaut un caractère quelconque dans LIKE). */
export const AUTOMATION_ACTION_LIKE = 'AUTOMATION\\_%';

export type AutomationHistory = { enabled: boolean; at: Date; by: string | null };

export function automationAction(id: AutomationId, enabled: boolean, version?: string): string {
  return enabled ? [ON, id, ...(version ? [version] : [])].join(':') : `${OFF}:${id}`;
}

export function parseAutomationAction(action: string): { id: AutomationId; enabled: boolean; version: string | null } | null {
  const [kind, id, version, ...rest] = action.split(':');
  if ((kind !== ON && kind !== OFF) || !id || rest.length > 0) return null;
  if (!(AUTOMATION_IDS as readonly string[]).includes(id)) return null;
  if (kind === OFF && version !== undefined) return null;
  return { id: id as AutomationId, enabled: kind === ON, version: version || null };
}

/** « Envoi automatique de la première réponse activé » ; `null` pour une ligne qui n'est pas une automatisation. */
export function automationActionLabel(action: string): string | null {
  const parsed = parseAutomationAction(action);
  if (!parsed) return null;
  return `${automationById(parsed.id)!.journalName} ${parsed.enabled ? 'activé' : 'désactivé'}`;
}

const DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Paris' });
const TIME = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });

/** « Activé le 14 nov. 2026 à 18:05 par Camille Martin. », à l'heure de Paris. */
export function historySentence(history: AutomationHistory): string {
  const who = history.by ? ` par ${history.by}` : '';
  return `${history.enabled ? 'Activé' : 'Désactivé'} le ${DAY.format(history.at)} à ${TIME.format(history.at)}${who}.`;
}
