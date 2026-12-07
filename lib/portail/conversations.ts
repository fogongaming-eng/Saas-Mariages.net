import 'server-only';

import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leadMessages, leads, type Lead } from '@/lib/db/schema';

// Conversations avec les clients, pour la barre latérale du portail : pastille « nouveau message », aperçu du dernier
// message, « à répondre ». Tout est calculé sur ce qui est enregistré (demande initiale, messages reçus et envoyés,
// dernière ouverture `last_viewed_at`) : aucune supposition sur ce que le client a pu écrire ailleurs.

export const APERCU = 140;
const LIMITE_MAX = 50;
const CLOS: Lead['status'][] = ['gagne', 'perdu'];

type Echange = { kind: 'received' | 'sent' | 'draft'; body: string; createdAt: Date };
type LeadConversation = Pick<Lead, 'id' | 'coupleName' | 'status' | 'message' | 'createdAt' | 'lastViewedAt'>;

const compacter = (texte: string) => texte.replace(/\s+/g, ' ').trim();

/**
 * État d'une conversation :
 * - `nonLu` : un message du client (ou la demande initiale) est plus récent que la dernière ouverture ;
 * - `aRepondre` : dossier ouvert, et le client a écrit en dernier. Sans message reçu enregistré, seule une demande
 *   encore « nouvelle » attend une réponse (un prestataire qui a répondu hors d'Aumatly la passe en « Répondu »).
 */
export function etatConversation(lead: LeadConversation, messages: Echange[]) {
  const echanges = messages.filter((message) => message.kind !== 'draft').sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const recus = echanges.filter((message) => message.kind === 'received');
  const envoyes = echanges.filter((message) => message.kind === 'sent');
  const dernierRecu = recus.at(-1)?.createdAt ?? lead.createdAt;
  const dernierEnvoye = envoyes.at(-1)?.createdAt ?? null;
  const dernier = echanges.at(-1);
  const clos = CLOS.includes(lead.status);
  const aRepondre = !clos && (recus.length > 0 ? !dernierEnvoye || dernierRecu > dernierEnvoye : lead.status === 'nouveau');
  return {
    dernier: dernier
      ? { de: dernier.kind === 'received' ? ('client' as const) : ('vous' as const), apercu: compacter(dernier.body).slice(0, APERCU), date: dernier.createdAt.toISOString() }
      : { de: 'client' as const, apercu: compacter(lead.message ?? '').slice(0, APERCU), date: lead.createdAt.toISOString() },
    nonLu: !lead.lastViewedAt || dernierRecu > lead.lastViewedAt,
    aRepondre,
  };
}

/** Les conversations les plus récentes de l'espace, de la plus récente à la plus ancienne. */
export async function listerConversations(teamId: number, limite = 15) {
  const nombre = Math.min(Math.max(1, Math.trunc(limite)), LIMITE_MAX);
  const recents = await db
    .select({ id: leads.id, coupleName: leads.coupleName, status: leads.status, message: leads.message, createdAt: leads.createdAt, lastViewedAt: leads.lastViewedAt })
    .from(leads)
    .where(eq(leads.teamId, teamId))
    .orderBy(desc(sql`coalesce(${leads.lastContactAt}, ${leads.createdAt})`), desc(leads.id))
    .limit(nombre);
  if (recents.length === 0) return [];
  const messages = await db
    .select({ leadId: leadMessages.leadId, kind: leadMessages.kind, body: leadMessages.body, createdAt: leadMessages.createdAt })
    .from(leadMessages)
    .where(and(eq(leadMessages.teamId, teamId), inArray(leadMessages.leadId, recents.map((lead) => lead.id)), ne(leadMessages.kind, 'draft')));
  const parLead = new Map<number, Echange[]>();
  for (const message of messages) parLead.set(message.leadId, [...(parLead.get(message.leadId) ?? []), message]);
  return recents
    .map((lead) => ({ id: lead.id, coupleName: lead.coupleName, statut: lead.status, ...etatConversation(lead, parLead.get(lead.id) ?? []) }))
    .sort((a, b) => b.dernier.date.localeCompare(a.dernier.date) || b.id - a.id);
}

/**
 * Condition SQL « le client a écrit depuis la dernière ouverture » (jamais ouverte, ou message reçu plus récent).
 * Colonnes écrites qualifiées à la main : dans une liste de sélection, Drizzle les rend sans le nom de la table,
 * et « id » désignerait alors l'identifiant du message dans la sous-requête.
 */
export const nonLueSql = () =>
  sql<boolean>`("leads"."last_viewed_at" is null or "leads"."created_at" > "leads"."last_viewed_at" or exists (
    select 1 from "lead_messages" m where m.lead_id = "leads"."id" and m.kind = 'received' and m.created_at > "leads"."last_viewed_at"))`;

/** Nombre de conversations avec un message du client que le prestataire n'a pas encore ouvert. */
export async function compterNonLues(teamId: number) {
  const [ligne] = await db
    .select({ value: sql<number>`count(*)` })
    .from(leads)
    .where(and(eq(leads.teamId, teamId), nonLueSql()));
  return Number(ligne?.value ?? 0);
}

/**
 * Le prestataire a ouvert la conversation : la pastille s'éteint. `false` si la demande n'est pas à son espace.
 * Heure de la base (`now()`), comme l'heure par défaut des messages reçus : les deux se comparent sur la même horloge,
 * quel que soit le fuseau de la session Postgres.
 */
export async function marquerVue(teamId: number, leadId: number, maintenant?: Date) {
  const lignes = await db.update(leads).set({ lastViewedAt: maintenant ?? sql`now()` })
    .where(and(eq(leads.teamId, teamId), eq(leads.id, leadId)))
    .returning({ id: leads.id });
  return lignes.length > 0;
}
