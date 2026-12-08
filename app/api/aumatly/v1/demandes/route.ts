import { after } from 'next/server';
import { contexteEquipe, erreur, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { filtreDemandesSchema, listerDemandes } from '@/lib/portail/demandes';
import { creerDemande, nouvelleDemandeSchema } from '@/lib/portail/fiche';
import { handleNewLead } from '@/lib/leads/service';

export const dynamic = 'force-dynamic';

/** Demandes de l'équipe : `?statut=nouveau&q=martin&page=2`. Paramètre invalide = sans filtre, comme la page. */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const params = new URL(request.url).searchParams;
  const filtre = filtreDemandesSchema.parse({ statut: params.get('statut'), q: params.get('q'), page: params.get('page') ?? undefined });
  return json(await listerDemandes(contexte.team.id, filtre));
}

/**
 * Nouvelle demande : `{ "mode": "formulaire", "demande": { "coupleName", "email", … } }` ou
 * `{ "mode": "email", "texte": "…" }` (e-mail de demande collé). La rédaction automatique part ensuite, comme pour
 * une demande reçue par e-mail.
 */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = nouvelleDemandeSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Données invalides.', 400);
  const resultat = await creerDemande(contexte, analyse.data);
  if (!resultat.ok) return erreur(resultat.erreur, resultat.statut ?? 400);
  const lead = resultat.lead;
  after(() => handleNewLead(contexte.team, lead));
  return json({ id: lead.id }, 201);
}
