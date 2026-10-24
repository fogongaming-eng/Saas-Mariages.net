'use server';

import { and, count, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { checkDestination, KIND_LABELS, type DestinationKind } from '@/lib/connector/destinations';
import { sendTestEvent } from '@/lib/connector/notify';
import { accessTokenFor } from '@/lib/google/sync';
import { decryptSecret } from '@/lib/google/crypto';
import { isOAuthGoogle } from '@/lib/google/destination';
import { revokeToken } from '@/lib/google/oauth';
import { requireTeam } from '@/lib/team';
import { createTelegramLink, telegramLinkStatus } from '@/lib/connector/telegram-link';

export type DestinationState = { error?: string; success?: string };

export async function addDestinationAction(_: DestinationState, formData: FormData): Promise<DestinationState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul un propriétaire peut modifier les destinations.' };
  const kind = String(formData.get('kind') ?? '');
  const checked = checkDestination(kind, Object.fromEntries(formData));
  if (!checked.ok) return { error: checked.error };
  const [{ value }] = await db.select({ value: count() }).from(destinations).where(eq(destinations.teamId, team.id));
  if (value >= 8) return { error: 'Huit destinations au maximum.' };
  const label = String(formData.get('label') ?? '').trim().slice(0, 100) || `${KIND_LABELS[kind as DestinationKind]} — ${checked.hint}`;
  const [created] = await db.insert(destinations).values({ teamId: team.id, kind, label, config: checked.config }).returning();
  revalidatePath('/dashboard/automatisations');
  const test = await sendTestEvent(team, { id: created.id, kind, config: checked.config });
  if (!test.ok) return { success: 'Destination ajoutée.', error: `Connexion enregistrée, mais le test a échoué : ${test.error}` };
  const result = test.results.find((item) => item.id === created.id);
  return result?.ok ? { success: 'Destination ajoutée — un message de test vient d’être envoyé.' } : { success: 'Destination ajoutée.', error: `Connexion enregistrée, mais le test a échoué : ${result?.error ?? 'erreur inconnue'}` };
}

async function ownDestination(formData: FormData) {
  const { team, role } = await requireTeam();
  const id = Number(formData.get('id'));
  if (role !== 'owner' || !Number.isInteger(id)) return null;
  const [row] = await db.select().from(destinations).where(and(eq(destinations.id, id), eq(destinations.teamId, team.id))).limit(1);
  return row ? { team, row } : null;
}

export async function removeDestinationAction(formData: FormData) {
  const own = await ownDestination(formData);
  if (own) {
    // Google « en un clic » : l'accès est d'abord retiré chez Google, puis le jeton est supprimé.
    if (isOAuthGoogle(own.row.kind, own.row.config) && own.row.config.refreshTokenEnc) {
      const token = decryptSecret(own.row.config.refreshTokenEnc);
      if (token) await revokeToken(token);
    }
    await db.delete(destinations).where(eq(destinations.id, own.row.id));
  }
  revalidatePath('/dashboard/automatisations');
}

export async function toggleDestinationAction(formData: FormData) {
  const own = await ownDestination(formData);
  if (own) await db.update(destinations).set({ enabled: !own.row.enabled }).where(eq(destinations.id, own.row.id));
  revalidatePath('/dashboard/automatisations');
}

export async function testDestinationAction(_: DestinationState, formData: FormData): Promise<DestinationState> {
  const own = await ownDestination(formData);
  if (!own) return { error: 'Destination introuvable.' };
  if (isOAuthGoogle(own.row.kind, own.row.config)) {
    // Vérifié directement auprès de Google, sans rien écrire dans l'agenda ni le tableur.
    const token = await accessTokenFor(own.row);
    revalidatePath('/dashboard/automatisations');
    return token ? { success: 'Accès Google vérifié : les prochaines demandes y seront ajoutées automatiquement.' } : { error: 'Google refuse l’accès : cliquez sur « Reconnecter ».' };
  }
  const test = await sendTestEvent(own.team, own.row);
  if (!test.ok) return { error: test.error };
  const result = test.results.find((item) => item.id === own.row.id);
  return result?.ok ? { success: 'Message de test envoyé.' } : { error: result?.error ?? 'Échec de l’envoi.' };
}

/** Telegram en un clic : lien vers le bot Aumatly avec un code à usage unique. */
export async function startTelegramAction(): Promise<{ id?: number; url?: string; error?: string }> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul un propriétaire de l’espace peut ajouter une connexion.' };
  const [{ value }] = await db.select({ value: count() }).from(destinations).where(eq(destinations.teamId, team.id));
  if (value >= 8) return { error: 'Huit connexions au maximum : supprimez-en une avant d’en ajouter.' };
  const link = await createTelegramLink(team.id);
  return link ?? { error: 'Telegram n’est pas encore activé sur ce serveur.' };
}

export async function telegramStatusAction(id: number): Promise<'relie' | 'attente' | 'expire'> {
  const { team } = await requireTeam();
  const status = await telegramLinkStatus(team.id, id);
  if (status === 'relie') revalidatePath('/dashboard/automatisations');
  return status;
}
