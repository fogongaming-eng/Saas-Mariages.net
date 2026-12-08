import 'server-only';

import { count, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leads, quotes } from '@/lib/db/schema';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import { createLeadCalendarEvent, GoogleCalendarError } from '@/lib/calendar/google';
import { GoogleConnectionError } from '@/lib/google/connection';
import { importLeadsFile } from '@/lib/leads/import-file';
import { formatWeddingDate } from '@/lib/leads/render';
import { getLeadForTeam } from '@/lib/leads/service';

// Clients et prospects dans la nouvelle interface (refonte du 8 déc. 2026, remplace /dashboard/clients) : l'annuaire de
// toutes les demandes de l'espace, l'import d'un fichier (CSV ou Excel) et l'ajout d'un mariage à Google Agenda.
// Un client se consulte dans sa fiche (/demandes/:id), la même que pour une demande.

export async function listerClients(teamId: number) {
  const [lignes, devis] = await Promise.all([
    db.select({
      id: leads.id, coupleName: leads.coupleName, email: leads.email, phone: leads.phone, weddingDate: leads.weddingDate,
      location: leads.location, guests: leads.guests, budget: leads.budget, status: leads.status, source: leads.source,
      signedAmount: leads.signedAmount, lastContactAt: leads.lastContactAt, createdAt: leads.createdAt,
    }).from(leads).where(eq(leads.teamId, teamId))
      .orderBy(desc(sql`coalesce(${leads.lastContactAt}, ${leads.createdAt})`)),
    db.select({ leadId: quotes.leadId, nombre: count() }).from(quotes).where(eq(quotes.teamId, teamId)).groupBy(quotes.leadId),
  ]);
  const devisPar = new Map(devis.map((ligne) => [ligne.leadId, Number(ligne.nombre)]));
  return {
    clients: lignes.map((ligne) => ({
      ...ligne,
      dateLabel: formatWeddingDate(ligne.weddingDate),
      devis: devisPar.get(ligne.id) ?? 0,
      dernierContact: (ligne.lastContactAt ?? ligne.createdAt).toISOString(),
      lastContactAt: ligne.lastContactAt?.toISOString() ?? null,
      createdAt: ligne.createdAt.toISOString(),
    })),
  };
}

/** Un fichier de clients (CSV ou Excel) : une demande par ligne, sans doublon au réimport. */
export async function importerClients(contexte: Pick<ContexteEquipe, 'team' | 'user'>, fichier: { name: string; bytes: Buffer }): Promise<Resultat<{ importes: number }>> {
  const resultat = await importLeadsFile(contexte.team, contexte.user.id, fichier);
  if (resultat.error) return { ok: false, erreur: resultat.error, statut: 400 };
  return { ok: true, importes: resultat.imported };
}

/** Le mariage dans Google Agenda (sans invité ni e-mail envoyé) ; met à jour l'événement s'il existe déjà. */
export async function ajouterAgenda(contexte: Pick<ContexteEquipe, 'team'>, leadId: number): Promise<Resultat<{ lien: string | null }>> {
  const lead = await getLeadForTeam(contexte.team.id, leadId);
  if (!lead) return { ok: false, erreur: 'Demande introuvable dans cet espace.', statut: 404 };
  if (!lead.weddingDate) return { ok: false, erreur: 'Ajoutez d’abord la date du mariage.', statut: 400 };
  try {
    const resultat = await createLeadCalendarEvent(contexte.team.id, lead, process.env.BASE_URL || 'http://localhost:3000');
    return { ok: true, lien: resultat.htmlLink ?? null };
  } catch (cause) {
    if (cause instanceof GoogleCalendarError || cause instanceof GoogleConnectionError) return { ok: false, erreur: cause.message, statut: 400 };
    console.error('Ajout à Google Agenda (portail)', cause instanceof Error ? cause.message : 'erreur inattendue');
    return { ok: false, erreur: 'Impossible de créer l’événement Google Agenda. Réessayez.', statut: 502 };
  }
}

