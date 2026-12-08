import 'server-only';

import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { leads } from '@/lib/db/schema';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import { aiConfigured } from '@/lib/ai/draft';
import { DOCUMENT_PRESETS } from '@/lib/documents/presets';
import { getIndexedItem } from '@/lib/drive/index-service';
import { driveErrorMessage } from '@/lib/drive/messages';
import { googleDocumentsForTeam, readGoogleDocumentById, saveGoogleDocumentById } from '@/lib/google/documents';
import { googleDocumentUrl } from '@/lib/google/documents-api';
import { ensureGoogleFiles } from '@/lib/google/provision';
import { E2E_DOCUMENT, E2E_DOCUMENT_ID } from '@/lib/google/workbook-fixture';

// Documents dans la nouvelle interface (refonte du 8 déc. 2026, remplace /dashboard/documents et
// /dashboard/fichiers/doc/[id]) : un document Google s'ouvre et s'écrit dans Aumatly, avec la rédaction par l'IA
// (route /api/documents/ai, tracée par runAgent). Seuls les documents de l'espace s'ouvrent : ceux du Drive indexé de
// l'équipe et les documents Aumatly reliés. Le texte enregistré remplace celui du document Google, comme l'ancienne page.

const ID_DOCUMENT = /^[A-Za-z0-9_-]{10,200}$/;
const MIME_DOCUMENT = 'application/vnd.google-apps.document';
const essai = (id: string) => id === E2E_DOCUMENT_ID && process.env.E2E_FIXTURES === '1';

/** Les documents Aumatly reliés (un par compte Google), créés à la liaison s'ils manquent encore. */
export async function listerDocuments(contexte: Pick<ContexteEquipe, 'team'>) {
  const teamId = contexte.team.id;
  await ensureGoogleFiles(teamId).catch(() => undefined);
  const relies = await googleDocumentsForTeam(teamId);
  return { relie: relies.length > 0, documents: relies.map((document) => ({ id: document.documentId, compte: document.email, url: document.url })) };
}

/** Le document fait-il partie de l'espace : un document Google du Drive indexé de l'équipe, ou un document Aumatly relié ? */
async function documentDeLEspace(teamId: number, id: string): Promise<boolean> {
  const indexe = await getIndexedItem(teamId, id);
  if (indexe) return indexe.mimeType === MIME_DOCUMENT;
  return (await googleDocumentsForTeam(teamId)).some((document) => document.documentId === id);
}

async function demandesPourIa(teamId: number) {
  const lignes = await db.select({ id: leads.id, nom: leads.coupleName, date: leads.weddingDate })
    .from(leads).where(eq(leads.teamId, teamId)).orderBy(desc(leads.createdAt)).limit(100);
  return lignes.map((ligne) => ({ id: ligne.id, nom: ligne.nom, date: ligne.date }));
}

/** Le document prêt pour l'éditeur, avec ce qu'il faut pour la rédaction par l'IA (modèles, demandes). */
export async function ouvrirDocument(contexte: Pick<ContexteEquipe, 'team'>, id: string): Promise<Resultat<{
  document: { id: string; titre: string; contenu: string; url: string };
  ia: { pret: boolean; modeles: { cle: string; libelle: string; aide: string; contenuRequis: boolean; avecDemande: boolean }[]; demandes: { id: number; nom: string; date: string | null }[] };
}>> {
  const teamId = contexte.team.id;
  if (!ID_DOCUMENT.test(id)) return { ok: false, erreur: 'Document introuvable.', statut: 400 };
  if (id === E2E_DOCUMENT_ID && !essai(id)) return { ok: false, erreur: 'Document introuvable.', statut: 404 };
  const ia = {
    pret: aiConfigured(),
    modeles: DOCUMENT_PRESETS.map((modele) => ({ cle: modele.key, libelle: modele.label, aide: modele.hint, contenuRequis: modele.needsContent, avecDemande: modele.usesLead })),
    demandes: await demandesPourIa(teamId),
  };
  if (essai(id)) return { ok: true, document: { id, titre: E2E_DOCUMENT.title, contenu: E2E_DOCUMENT.content, url: googleDocumentUrl(id) }, ia };
  if (!(await documentDeLEspace(teamId, id))) return { ok: false, erreur: 'Ce document n’est pas dans votre espace.', statut: 404 };
  try {
    const lu = await readGoogleDocumentById(teamId, id);
    return { ok: true, document: { id, titre: lu.title, contenu: lu.content, url: googleDocumentUrl(id) }, ia };
  } catch (cause) {
    return { ok: false, erreur: driveErrorMessage(cause, 'Ce document n’a pas pu être ouvert. Réessayez dans un instant.'), statut: 502 };
  }
}

export const enregistrementDocumentSchema = z.object({
  contenu: z.string().max(100_000, 'Le document dépasse la taille maximale de 100 000 caractères.'),
});

/** Enregistre le texte dans le document Google (il remplace le texte du document). */
export async function enregistrerDocument(contexte: Pick<ContexteEquipe, 'team'>, id: string, contenu: string): Promise<Resultat<{ enregistreLe: string }>> {
  const teamId = contexte.team.id;
  if (!ID_DOCUMENT.test(id)) return { ok: false, erreur: 'Document introuvable.', statut: 400 };
  if (essai(id)) return { ok: true, enregistreLe: new Date().toISOString() };
  if (!(await documentDeLEspace(teamId, id))) return { ok: false, erreur: 'Ce document n’est pas dans votre espace.', statut: 404 };
  try {
    await saveGoogleDocumentById(teamId, id, contenu);
    return { ok: true, enregistreLe: new Date().toISOString() };
  } catch (cause) {
    return { ok: false, erreur: driveErrorMessage(cause, 'Google Docs n’a pas confirmé l’enregistrement. Vos modifications restent affichées : réessayez.'), statut: 502 };
  }
}
