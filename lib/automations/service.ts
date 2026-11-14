import 'server-only';

import { and, desc, eq, like, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { activityLogs, teams, users } from '@/lib/db/schema';
import { automationById, unavailableReason, type AutomationContext, type AutomationId } from './catalog';
import { AUTOMATION_ACTION_LIKE, automationAction, parseAutomationAction, type AutomationHistory } from './journal';

/**
 * Centre des automatisations : une automatisation change à la fois, par son propriétaire. Activer un envoi sans
 * relecture exige l'avertissement en vigueur ; désactiver est toujours possible. La mise à jour est conditionnelle
 * (seulement si la valeur change) et la ligne du Journal est écrite dans la même transaction : un double clic, ou deux
 * onglets, ne laissent qu'une ligne.
 */

export type AutomationActor = { teamId: number; userId: number; role: string };
export type AutomationChange = { ok: true; changed: boolean } | { ok: false; error: string };

const NOT_OWNER = 'Seul le propriétaire de l’espace modifie les automatisations.';
const UNKNOWN = 'Réglage inconnu.';

const COLUMNS = { autoDraft: teams.autoDraft, autoReply: teams.autoReply, autoFollowUp: teams.autoFollowUp } as const;

const changeInput = z.object({
  id: z.string().max(40),
  enabled: z.boolean(),
  consent: z.string().max(40).optional(),
});

export async function setAutomation(actor: AutomationActor, context: AutomationContext, input: unknown): Promise<AutomationChange> {
  const parsed = changeInput.safeParse(input);
  const automation = parsed.success ? automationById(parsed.data.id) : null;
  if (!parsed.success || !automation) return { ok: false, error: UNKNOWN };
  if (actor.role !== 'owner') return { ok: false, error: NOT_OWNER };
  const { enabled, consent } = parsed.data;
  if (enabled) {
    const reason = unavailableReason(automation, context);
    if (reason) return { ok: false, error: reason };
    if (automation.consent && consent !== automation.consent.version) {
      return { ok: false, error: 'L’avertissement a changé : relisez-le avant d’activer.' };
    }
  }
  const changed = await db.transaction(async (tx) => {
    const rows = await tx.update(teams)
      .set({ [automation.column]: enabled, updatedAt: new Date() })
      .where(and(eq(teams.id, actor.teamId), ne(COLUMNS[automation.column], enabled)))
      .returning({ id: teams.id });
    if (rows.length === 0) return false;
    await tx.insert(activityLogs).values({
      teamId: actor.teamId,
      userId: actor.userId,
      action: automationAction(automation.id, enabled, enabled ? automation.consent?.version : undefined),
    });
    return true;
  });
  return { ok: true, changed };
}

const daysInput = z.object({ days: z.array(z.string().trim().max(4)).max(3) });

/** Délais de relance : jours sans réponse avant chaque relance, trois au plus ; une case vide en retire une. */
export async function saveFollowUpDays(actor: AutomationActor, input: unknown): Promise<AutomationChange> {
  const parsed = daysInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Un délai va de 1 à 60 jours.' };
  if (actor.role !== 'owner') return { ok: false, error: NOT_OWNER };
  const days = parsed.data.days.filter(Boolean).map(Number);
  if (days.some((day) => !Number.isInteger(day) || day < 1 || day > 60)) return { ok: false, error: 'Un délai va de 1 à 60 jours.' };
  await db.update(teams).set({ followUpDays: days, updatedAt: new Date() }).where(eq(teams.id, actor.teamId));
  return { ok: true, changed: true };
}

/** La dernière activation ou désactivation de chaque automatisation de l'équipe, avec la personne qui l'a faite. */
export async function automationHistory(teamId: number): Promise<Partial<Record<AutomationId, AutomationHistory>>> {
  const rows = await db.select({ action: activityLogs.action, at: activityLogs.timestamp, name: users.name, email: users.email })
    .from(activityLogs)
    .leftJoin(users, eq(activityLogs.userId, users.id))
    .where(and(eq(activityLogs.teamId, teamId), like(activityLogs.action, AUTOMATION_ACTION_LIKE)))
    .orderBy(desc(activityLogs.timestamp), desc(activityLogs.id))
    .limit(60);
  const history: Partial<Record<AutomationId, AutomationHistory>> = {};
  for (const row of rows) {
    const parsed = parseAutomationAction(row.action);
    if (!parsed || history[parsed.id]) continue;
    history[parsed.id] = { enabled: parsed.enabled, at: row.at, by: row.name?.trim() || row.email || null };
  }
  return history;
}
