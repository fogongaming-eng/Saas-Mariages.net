import { contexteEquipe, erreur, identifiant, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { marquerVue } from '@/lib/portail/conversations';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ id: string }> };

/** Le prestataire a ouvert la conversation : la pastille « nouveau message » s'éteint. */
export async function POST(request: Request, { params }: Parametres) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const id = identifiant((await params).id);
  if (!id) return erreur('Identifiant invalide.', 400);
  return (await marquerVue(contexte.team.id, id)) ? json({ ok: true }) : erreur('Demande introuvable.', 404);
}
