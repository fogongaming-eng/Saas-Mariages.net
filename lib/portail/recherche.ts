import 'server-only';

import { and, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { leads, priceItems, quotes, workTasks } from '@/lib/db/schema';
import type { ContexteEquipe } from '@/lib/portail/acces';
import { searchSettings } from '@/components/app/settings-index';
import { formatWeddingDate } from '@/lib/leads/render';

// Recherche de la nouvelle interface (refonte du 8 déc. 2026, remplace la recherche d'Open WebUI et
// /dashboard/recherche) : clients, devis, tâches, prestations et réglages de l'espace connecté. Les liens mènent aux
// pages de la nouvelle interface quand elles existent (fiche, tâches), sinon encore à l'ancienne.

export const rechercheSchema = z.object({ q: z.string().trim().max(100).catch('') });

const LIMITE = 8;
/** Le texte tapé, protégé pour un motif LIKE (les % et _ tapés sont cherchés tels quels). */
const motif = (texte: string) => `%${texte.replace(/[\\%_]/g, (caractere) => `\\${caractere}`)}%`;
const euros = (centimes: number) => (centimes / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

export type Resultat = { type: 'client' | 'devis' | 'tache' | 'prestation' | 'reglage'; titre: string; detail: string | null; lien: string; etat?: string };

export async function rechercher(contexte: Pick<ContexteEquipe, 'team' | 'user'>, q: string): Promise<{ q: string; resultats: Resultat[] }> {
  const texte = q.trim().slice(0, 100);
  if (!texte) return { q: texte, resultats: [] };
  const teamId = contexte.team.id;
  const like = motif(texte);
  const numero = /^\d{1,9}$/.test(texte) ? Number(texte) : null;
  const [clients, devis, taches, prestations] = await Promise.all([
    db.select({ id: leads.id, nom: leads.coupleName, email: leads.email, date: leads.weddingDate, lieu: leads.location }).from(leads)
      .where(and(eq(leads.teamId, teamId), or(ilike(leads.coupleName, like), ilike(leads.email, like), ilike(leads.location, like), ilike(leads.phone, like))))
      .orderBy(desc(leads.updatedAt)).limit(LIMITE),
    db.select({ id: quotes.id, statut: quotes.status, total: quotes.totalCents, leadId: quotes.leadId, client: leads.coupleName }).from(quotes)
      .leftJoin(leads, and(eq(leads.id, quotes.leadId), eq(leads.teamId, teamId)))
      .where(and(eq(quotes.teamId, teamId), numero ? or(eq(quotes.id, numero), ilike(leads.coupleName, like)) : ilike(leads.coupleName, like)))
      .orderBy(desc(quotes.createdAt)).limit(LIMITE),
    db.select({ id: workTasks.id, titre: workTasks.title, statut: workTasks.status }).from(workTasks)
      .where(and(eq(workTasks.teamId, teamId), isNull(workTasks.deletedAt), or(ilike(workTasks.title, like), ilike(workTasks.description, like))))
      .orderBy(sql`${workTasks.status} = 'terminee'`, desc(workTasks.updatedAt)).limit(LIMITE),
    db.select({ id: priceItems.id, nom: priceItems.name, prix: priceItems.priceCents, unite: priceItems.unit }).from(priceItems)
      .where(and(eq(priceItems.teamId, teamId), or(ilike(priceItems.name, like), ilike(priceItems.description, like)))).limit(LIMITE),
  ]);
  const reglages = searchSettings(texte).filter((entree) => contexte.user.kind !== 'profil' || entree.href !== '/dashboard/compte').slice(0, LIMITE);
  return {
    q: texte,
    resultats: [
      ...clients.map((c): Resultat => ({
        type: 'client', titre: c.nom, lien: `/demandes/${c.id}`,
        detail: [c.date ? formatWeddingDate(c.date) : null, c.lieu, c.email].filter(Boolean).join(' · ') || null,
      })),
      ...devis.map((d): Resultat => ({
        type: 'devis', titre: `Devis n° ${d.id}${d.client ? ` · ${d.client}` : ''}`, detail: euros(d.total),
        lien: d.leadId ? `/demandes/${d.leadId}` : '/dashboard/tarifs', etat: d.statut,
      })),
      ...taches.map((t): Resultat => ({
        type: 'tache', titre: t.titre, detail: null, lien: `/taches?portee=equipe&tache=${t.id}`, etat: t.statut === 'terminee' ? 'Terminée' : 'À faire',
      })),
      ...prestations.map((p): Resultat => ({ type: 'prestation', titre: p.nom, detail: `${euros(p.prix)} / ${p.unite}`, lien: '/dashboard/tarifs' })),
      ...reglages.map((r): Resultat => ({ type: 'reglage', titre: r.title, detail: r.description, lien: r.href })),
    ],
  };
}
