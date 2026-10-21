'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db/drizzle';
import { leads, notifications } from '@/lib/db/schema';
import { createAiDraft } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';

async function ownNotification(formData: FormData) {
  const { team } = await requireTeam();
  const id = Number(formData.get('id'));
  if (!Number.isInteger(id)) return { team, notification: null };
  const [notification] = await db.select().from(notifications).where(and(eq(notifications.id, id), eq(notifications.teamId, team.id))).limit(1);
  return { team, notification: notification ?? null };
}

async function setStatus(formData: FormData, status: 'open' | 'later' | 'done') {
  const { notification } = await ownNotification(formData);
  if (notification) await db.update(notifications).set({ status, updatedAt: new Date() }).where(eq(notifications.id, notification.id));
  revalidatePath('/dashboard/notifications');
  revalidatePath('/dashboard', 'layout');
}

/** ✕ : on ferme la notification pour y répondre plus tard (elle reste dans « Pour plus tard »). */
export async function dismissNotificationAction(formData: FormData) { await setStatus(formData, 'later'); }
export async function reopenNotificationAction(formData: FormData) { await setStatus(formData, 'open'); }
export async function completeNotificationAction(formData: FormData) { await setStatus(formData, 'done'); }

/** « Générer une réponse IA » : prépare le brouillon puis ouvre la demande pour relire et envoyer. */
export async function generateReplyAction(formData: FormData) {
  const { team, notification } = await ownNotification(formData);
  if (!notification?.leadId) redirect('/dashboard/notifications');
  const [lead] = await db.select().from(leads).where(and(eq(leads.id, notification.leadId), eq(leads.teamId, team.id))).limit(1);
  if (!lead) redirect('/dashboard/notifications');
  const result = await createAiDraft(team, lead, notification.type === 'followup' ? 'relance' : 'reponse');
  if (!result.ok) redirect(`/dashboard/notifications?erreur=${encodeURIComponent(result.error)}`);
  redirect(`/dashboard/demandes/${lead.id}`);
}
