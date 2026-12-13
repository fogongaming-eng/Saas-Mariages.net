import 'server-only';

import { and, desc, eq, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { driveItems, leads, mailItems, quotes, reports, workTasks, type QuoteStatus } from '@/lib/db/schema';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import { compact, natureFichier, reconnaisseurDeCouple } from '@/lib/portail/bibliotheque';
import { cleSchema } from '@/lib/portail/visualisation';

// Relations d'un élément de la bibliothèque (mission du 12 déc. 2026, suite de la phase 3 : « graphe d'un client et
// rétroliens »), pour l'onglet Relations de la vue « œil ». Rien n'est deviné par une IA :
// - le client : la demande du devis, ou le nom de couple écrit dans le nom du fichier ou de son dossier Drive ;
// - ce qui touche ce client : ses devis et contrats, ses fichiers (même règle de nom), ses tâches, ses e-mails ;
// - pour un fichier : les autres fichiers de son dossier (hors racine de Mon Drive, trop large pour dire un lien) ;
// - les rétroliens : documents Drive et e-mails qui citent le numéro du devis (DEV-<espace>-<n>, celui du PDF) ou le
//   nom du fichier (8 caractères au moins, pour ne pas lier sur un mot banal).
// Un élément n'apparaît qu'une fois, dans le premier groupe qui le cite. Lecture seule, filtrée par team_id.

export type ElementLie = {
  cle: string;
  titre: string;
  nature: string;
  /** Devis : état ; tâche : statut ; e-mail : expéditeur ; fichier : nature reconnue. */
  detail: string | null;
  montantCentimes: number | null;
  date: string | null;
  lien: string;
};
export type GroupeRelations = { cle: 'dossier' | 'devis' | 'fichiers' | 'mentions' | 'taches' | 'emails'; titre: string; elements: ElementLie[] };
export type Relations = { client: { demandeId: number; nom: string } | null; groupes: GroupeRelations[] };

const PLAFOND = 20;
const ETATS: Record<QuoteStatus, string> = { BROUILLON: 'Brouillon', 'ENVOYÉ': 'Envoyé', VU: 'Vu par le client', 'SIGNÉ': 'Signé' };
const STATUTS_TACHE: Record<string, string> = { a_faire: 'À faire', en_cours: 'En cours', terminee: 'Terminée' };
const introuvable = { ok: false as const, erreur: 'Élément introuvable.', statut: 404 };
const iso = (date: Date | null) => (date ? date.toISOString() : null);
/** Texte cherché tel quel dans un ILIKE : %, _ et \ n'y sont plus des jokers. */
const echapper = (texte: string) => texte.replace(/[\\%_]/g, (c) => `\\${c}`);

type Fichier = typeof driveItems.$inferSelect;
const versElementFichier = (fichier: Pick<Fichier, 'googleId' | 'name' | 'kind' | 'aiTags' | 'modifiedAt'>): ElementLie => ({
  cle: `drive:${fichier.googleId}`,
  titre: fichier.name,
  nature: natureFichier({ kind: fichier.kind, name: fichier.name, aiTags: fichier.aiTags ?? [] }) ?? 'autre',
  detail: null,
  montantCentimes: null,
  date: iso(fichier.modifiedAt),
  lien: `/bibliotheque/drive-${encodeURIComponent(fichier.googleId)}`,
});
const parDatePuisNom = (a: ElementLie, b: ElementLie) => (b.date ?? '').localeCompare(a.date ?? '') || a.titre.localeCompare(b.titre, 'fr');

export async function relationsElement(contexte: Pick<ContexteEquipe, 'team'>, cle: string): Promise<Resultat<{ relations: Relations }>> {
  if (!cleSchema.safeParse(cle).success) return { ok: false, erreur: 'Élément inconnu.', statut: 400 };
  const teamId = contexte.team.id;
  const separation = cle.search(/[:-]/);
  const sorte = cle.slice(0, separation);
  const id = cle.slice(separation + 1);

  if (sorte === 'rapport') {
    const [rapport] = await db.select({ id: reports.id }).from(reports).where(and(eq(reports.id, Number(id)), eq(reports.teamId, teamId))).limit(1);
    return rapport ? { ok: true, relations: { client: null, groupes: [] } } : introuvable;
  }

  const demandes = await db.select({ id: leads.id, nom: leads.coupleName, statut: leads.status }).from(leads).where(eq(leads.teamId, teamId));
  const coupleDuNom = reconnaisseurDeCouple(demandes);
  // Fichiers non supprimés de l'espace (sans leur texte), pour le nom du client, le dossier et les fichiers du client.
  const fichiers = await db.select({
    googleId: driveItems.googleId, name: driveItems.name, kind: driveItems.kind, aiTags: driveItems.aiTags, modifiedAt: driveItems.modifiedAt,
    parentGoogleId: driveItems.parentGoogleId,
  }).from(driveItems).where(and(eq(driveItems.teamId, teamId), eq(driveItems.trashed, false)));
  const parId = new Map(fichiers.map((fichier) => [fichier.googleId, fichier]));

  let source: { cle: string; demandeId: number | null; numeroDevis: string | null; nomFichier: string | null; dossier: { id: string; nom: string } | null };
  if (sorte === 'devis') {
    const [devis] = await db.select({ id: quotes.id, leadId: quotes.leadId }).from(quotes).where(and(eq(quotes.id, Number(id)), eq(quotes.teamId, teamId))).limit(1);
    if (!devis) return introuvable;
    source = { cle: `devis:${devis.id}`, demandeId: devis.leadId, numeroDevis: `DEV-${teamId}-${devis.id}`, nomFichier: null, dossier: null };
  } else {
    const fichier = parId.get(id);
    if (!fichier || fichier.kind === 'folder') return introuvable;
    const parent = fichier.parentGoogleId ? parId.get(fichier.parentGoogleId) : undefined;
    const couple = coupleDuNom(fichier.name) ?? (parent ? coupleDuNom(parent.name) : null);
    const nomSansExtension = fichier.name.replace(/\.[a-z0-9]{1,5}$/i, '').trim();
    source = {
      cle: `drive:${fichier.googleId}`,
      demandeId: couple?.id ?? null,
      numeroDevis: null,
      nomFichier: nomSansExtension.length >= 8 ? nomSansExtension : null,
      dossier: parent && parent.kind === 'folder' ? { id: parent.googleId, nom: parent.name } : null,
    };
  }
  const demande = source.demandeId === null ? null : demandes.find((d) => d.id === source.demandeId) ?? null;

  // Dossier : les autres fichiers du même dossier.
  const dossier: ElementLie[] = source.dossier
    ? fichiers.filter((f) => f.parentGoogleId === source.dossier!.id && f.kind !== 'folder' && `drive:${f.googleId}` !== source.cle).map(versElementFichier).sort(parDatePuisNom)
    : [];

  // Ce qui touche le client.
  let devisClient: ElementLie[] = [];
  let fichiersClient: ElementLie[] = [];
  let taches: ElementLie[] = [];
  let emails: ElementLie[] = [];
  if (demande) {
    const cleCouple = compact(demande.nom);
    const [lignesDevis, lignesTaches, lignesEmails] = await Promise.all([
      db.select({ id: quotes.id, statut: quotes.status, total: quotes.totalCents, creeLe: quotes.createdAt }).from(quotes)
        .where(and(eq(quotes.teamId, teamId), eq(quotes.leadId, demande.id))).orderBy(desc(quotes.createdAt), desc(quotes.id)),
      db.select({ id: workTasks.id, titre: workTasks.title, statut: workTasks.status, echeance: workTasks.deadlineAt, creeLe: workTasks.createdAt }).from(workTasks)
        .where(and(eq(workTasks.teamId, teamId), eq(workTasks.leadId, demande.id), isNull(workTasks.deletedAt))).orderBy(workTasks.id).limit(PLAFOND),
      db.select({ id: mailItems.id, sujet: mailItems.subject, expediteur: mailItems.sender, recuLe: mailItems.receivedAt, creeLe: mailItems.createdAt }).from(mailItems)
        .where(and(eq(mailItems.teamId, teamId), eq(mailItems.leadId, demande.id))).orderBy(desc(mailItems.receivedAt), desc(mailItems.id)).limit(PLAFOND),
    ]);
    const plusRecent = lignesDevis[0]?.id;
    devisClient = lignesDevis.map((d) => {
      const contrat = d.statut === 'SIGNÉ' || (demande.statut === 'gagne' && d.id === plusRecent);
      return {
        cle: `devis:${d.id}`, titre: contrat ? `Contrat · devis n° ${d.id}` : `Devis n° ${d.id}`, nature: contrat ? 'contrat' : 'devis',
        detail: ETATS[d.statut], montantCentimes: d.total, date: iso(d.creeLe), lien: `/bibliotheque/devis-${d.id}`,
      };
    });
    fichiersClient = fichiers
      .filter((f) => {
        if (f.kind === 'folder') return false;
        const parent = f.parentGoogleId ? parId.get(f.parentGoogleId) : undefined;
        return compact(f.name).includes(cleCouple) || (parent !== undefined && compact(parent.name).includes(cleCouple));
      })
      .map(versElementFichier)
      .sort(parDatePuisNom);
    taches = lignesTaches.map((t) => ({
      cle: `tache:${t.id}`, titre: t.titre, nature: 'tache', detail: STATUTS_TACHE[t.statut] ?? t.statut, montantCentimes: null,
      date: iso(t.echeance ?? t.creeLe), lien: `/taches?portee=equipe&tache=${t.id}`,
    }));
    emails = lignesEmails.map((m) => ({
      cle: `email:${m.id}`, titre: m.sujet || '(sans objet)', nature: 'email', detail: m.expediteur, montantCentimes: null,
      date: iso(m.recuLe ?? m.creeLe), lien: `/emails?email=${m.id}`,
    }));
  }

  // Rétroliens : qui cite le numéro du devis (sans prendre DEV-1-2 dans DEV-1-23) ou le nom du fichier.
  let mentions: ElementLie[] = [];
  if (source.numeroDevis || source.nomFichier) {
    const condition = (colonne: typeof driveItems.contentText | typeof mailItems.subject | typeof mailItems.body) =>
      source.numeroDevis
        ? sql`${colonne} ~* ${`${source.numeroDevis}([^0-9]|$)`}`
        : sql`${colonne} ILIKE ${`%${echapper(source.nomFichier!)}%`}`;
    const [documents, messages] = await Promise.all([
      db.select({ googleId: driveItems.googleId }).from(driveItems)
        .where(and(eq(driveItems.teamId, teamId), eq(driveItems.trashed, false), ne(driveItems.kind, 'folder'), condition(driveItems.contentText)))
        .limit(PLAFOND),
      source.numeroDevis
        ? db.select({ id: mailItems.id, sujet: mailItems.subject, expediteur: mailItems.sender, recuLe: mailItems.receivedAt, creeLe: mailItems.createdAt })
          .from(mailItems).where(and(eq(mailItems.teamId, teamId), or(condition(mailItems.subject), condition(mailItems.body))))
          .orderBy(desc(mailItems.receivedAt), desc(mailItems.id)).limit(PLAFOND)
        : Promise.resolve([]),
    ]);
    mentions = [
      ...documents.flatMap((d) => {
        const fichier = parId.get(d.googleId);
        return fichier ? [versElementFichier(fichier)] : [];
      }).sort(parDatePuisNom),
      ...messages.map((m) => ({
        cle: `email:${m.id}`, titre: m.sujet || '(sans objet)', nature: 'email', detail: m.expediteur, montantCentimes: null,
        date: iso(m.recuLe ?? m.creeLe), lien: `/emails?email=${m.id}`,
      })),
    ];
  }

  const brouillon: GroupeRelations[] = sorte === 'devis'
    ? [
        { cle: 'devis', titre: 'Autres devis et contrats du client', elements: devisClient },
        { cle: 'fichiers', titre: 'Fichiers du client', elements: fichiersClient },
        { cle: 'mentions', titre: 'Mentionné dans', elements: mentions },
        { cle: 'taches', titre: 'Tâches du client', elements: taches },
        { cle: 'emails', titre: 'E-mails du client', elements: emails },
      ]
    : [
        { cle: 'dossier', titre: `Même dossier : ${source.dossier?.nom ?? ''}`, elements: dossier },
        { cle: 'fichiers', titre: 'Autres fichiers du client', elements: fichiersClient },
        { cle: 'devis', titre: 'Devis et contrats du client', elements: devisClient },
        { cle: 'mentions', titre: 'Mentionné dans', elements: mentions },
        { cle: 'taches', titre: 'Tâches du client', elements: taches },
        { cle: 'emails', titre: 'E-mails du client', elements: emails },
      ];
  // Chaque élément une fois, dans le premier groupe qui le cite ; jamais l'élément lui-même.
  const vus = new Set<string>([source.cle]);
  const groupes = brouillon
    .map((groupe) => ({
      ...groupe,
      elements: groupe.elements.filter((element) => !vus.has(element.cle) && vus.add(element.cle)).slice(0, PLAFOND),
    }))
    .filter((groupe) => groupe.elements.length > 0);
  return { ok: true, relations: { client: demande ? { demandeId: demande.id, nom: demande.nom } : null, groupes } };
}
