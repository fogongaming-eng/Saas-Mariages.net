import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { envoyerFichierPrestation } from '@/lib/portail/devis';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Image ou document d'une prestation (formulaire `file`, 7 Mo au plus) : envoyé dans Google Drive, puis joint. */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const formulaire = await request.formData().catch(() => null);
  const fichier = formulaire?.get('file');
  if (!(fichier instanceof File) || fichier.size === 0) return erreur('Choisissez un fichier.', 400);
  return repondre(await envoyerFichierPrestation(contexte, { name: fichier.name, type: fichier.type, bytes: await fichier.arrayBuffer() }), 201);
}
