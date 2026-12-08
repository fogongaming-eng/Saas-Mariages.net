import { contexteEquipe, erreur, identifiant, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { changementStatutSchema, changerStatut, ficheDemande } from '@/lib/portail/demandes';
import { supprimerDemande } from '@/lib/portail/fiche';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ id: string }> };

/** Fiche d'une demande de l'équipe (une demande d'un autre prestataire répond « introuvable », comme la page). */
export async function GET(_: Request, { params }: Parametres) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const id = identifiant((await params).id);
  if (!id) return erreur('Identifiant invalide.', 400);
  const fiche = await ficheDemande(contexte.team.id, id);
  return fiche ? json(fiche) : erreur('Demande introuvable.', 404);
}

/** Changement de statut : `{ "statut": "gagne", "montantSigne": 2400 }`, par le service métier. */
export async function PATCH(request: Request, { params }: Parametres) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const id = identifiant((await params).id);
  if (!id) return erreur('Identifiant invalide.', 400);
  const corps = await request.json().catch(() => null);
  const entree = changementStatutSchema.safeParse(corps);
  if (!entree.success) return erreur('Statut inconnu.', 400);
  const fiche = await changerStatut(contexte, id, entree.data);
  return fiche ? json(fiche) : erreur('Demande introuvable.', 404);
}

/** Suppression d'une demande de l'espace (et de ses messages, par la base). */
export async function DELETE(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await supprimerDemande(pret.contexte, pret.id));
}
