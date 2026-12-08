import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { importerClients } from '@/lib/portail/clients';
import { repondre } from '@/lib/portail/route';
import { TAILLE_MAX_IMPORT } from '@/lib/leads/import-file';

export const dynamic = 'force-dynamic';

/** Import d'un fichier de clients (formulaire `file` : .csv ou .xlsx, 5 Mo au plus). */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const formulaire = await request.formData().catch(() => null);
  const fichier = formulaire?.get('file');
  if (!(fichier instanceof File) || fichier.size === 0) return erreur('Aucun fichier sélectionné.', 400);
  if (fichier.size > TAILLE_MAX_IMPORT) return erreur('Fichier trop volumineux (5 Mo maximum).', 400);
  if (!/\.(csv|xlsx|xls)$/i.test(fichier.name)) return erreur('Choisissez un fichier .csv ou .xlsx.', 400);
  return repondre(await importerClients(contexte, { name: fichier.name, bytes: Buffer.from(await fichier.arrayBuffer()) }), 201);
}
