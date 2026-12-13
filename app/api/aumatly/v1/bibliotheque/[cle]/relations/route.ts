import { contexteEquipe, nonConnecte } from '@/lib/portail/acces';
import { relationsElement } from '@/lib/portail/relations';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ cle: string }> };

/** Relations d'un élément de la bibliothèque : client, dossier, rétroliens, tâches, e-mails. Données de l'espace seulement. */
export async function GET(_: Request, { params }: Parametres) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return repondre(await relationsElement(contexte, (await params).cle));
}
