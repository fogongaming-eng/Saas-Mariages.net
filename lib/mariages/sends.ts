/**
 * Suivi des envois sur Mariages.net. Un brouillon validé = une ligne (clé unique team_id + brouillon) :
 * deux clics, deux onglets ou une reprise après panne ne peuvent pas poster deux fois la même réponse.
 */
import { and, desc, eq } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { mariagesSends, type MariagesSendStatus } from '@/lib/db/schema';

type Db = PgDatabase<any, any>;

export async function reserveSend(db: Db, p: { teamId: number; leadId: number; draftId: number; userId: number | null }) {
  const [created] = await db.insert(mariagesSends).values({ teamId: p.teamId, leadId: p.leadId, draftId: p.draftId, approvedBy: p.userId })
    .onConflictDoNothing().returning();
  if (created) return { created: true as const, send: created };
  const [existing] = await db.select().from(mariagesSends).where(and(eq(mariagesSends.teamId, p.teamId), eq(mariagesSends.draftId, p.draftId))).limit(1);
  return { created: false as const, send: existing! };
}

/** Passe « validée » → « en cours » ; false si un autre processus a déjà pris cet envoi. */
export async function claimSend(db: Db, teamId: number, draftId: number) {
  const rows = await db.update(mariagesSends).set({ status: 'en_cours', updatedAt: new Date() })
    .where(and(eq(mariagesSends.teamId, teamId), eq(mariagesSends.draftId, draftId), eq(mariagesSends.status, 'validee')))
    .returning({ id: mariagesSends.id });
  return rows.length > 0;
}

export async function finishSend(db: Db, teamId: number, draftId: number, status: MariagesSendStatus, reason?: string | null) {
  await db.update(mariagesSends).set({ status, reason: reason?.slice(0, 200) ?? null, updatedAt: new Date() })
    .where(and(eq(mariagesSends.teamId, teamId), eq(mariagesSends.draftId, draftId)));
}

/** Après « à terminer » ou une erreur, le prestataire peut relancer le robot sur le même brouillon. */
export async function retrySend(db: Db, teamId: number, draftId: number) {
  const rows = await db.update(mariagesSends).set({ status: 'validee', reason: null, updatedAt: new Date() })
    .where(and(eq(mariagesSends.teamId, teamId), eq(mariagesSends.draftId, draftId)))
    .returning({ status: mariagesSends.status });
  return rows.length > 0;
}

export async function latestSend(db: Db, teamId: number, leadId: number) {
  const [row] = await db.select().from(mariagesSends).where(and(eq(mariagesSends.teamId, teamId), eq(mariagesSends.leadId, leadId)))
    .orderBy(desc(mariagesSends.createdAt)).limit(1);
  return row ?? null;
}

export const SEND_REASON_LABEL: Record<string, string> = {
  agent_local_requis: 'Le robot doit tourner sur l’ordinateur du prestataire. Envoyez cette réponse depuis votre propre session Mariages.net.',
  connexion_requise: 'Connectez-vous à Mariages.net dans la fenêtre ouverte, puis relancez.',
  controle_anti_robot: 'Mariages.net a demandé une vérification : envoyez cette réponse vous-même.',
  champ_introuvable: 'La page Mariages.net a changé : collez la réponse vous-même.',
  bouton_introuvable: 'Réponse remplie : cliquez sur « Envoyer » dans la fenêtre Mariages.net.',
  verification_impossible: 'Envoi non confirmé : vérifiez la conversation sur Mariages.net.',
  lien_absent: 'Pas de lien Mariages.net pour cette demande.',
};
