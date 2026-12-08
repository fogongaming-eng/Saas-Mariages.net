import { after } from 'next/server';
import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { synchroniserFichiers } from '@/lib/portail/fichiers';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Relit le Drive en arrière-plan ; `GET /fichiers` renvoie l'état (dernière lecture, erreur). */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return repondre(await synchroniserFichiers(contexte, (tache) => after(tache)), 202);
}
