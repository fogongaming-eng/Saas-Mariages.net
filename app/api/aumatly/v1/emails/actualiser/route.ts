import { after } from 'next/server';
import { contexteEquipe, erreur, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { actualiserEmails } from '@/lib/portail/emails';

export const dynamic = 'force-dynamic';

/** Avance le prochain passage du tri Gmail des boîtes de l'espace ; renvoie le message à afficher. */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return json(await actualiserEmails(contexte, (tache) => after(tache)));
}
