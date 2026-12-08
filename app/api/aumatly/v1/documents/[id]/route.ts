import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { enregistrementDocumentSchema, enregistrerDocument, ouvrirDocument } from '@/lib/portail/documents';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ id: string }> };

/** Le document prêt pour l'éditeur, avec les modèles de rédaction par l'IA et les demandes de l'espace. */
export async function GET(_request: Request, { params }: Parametres) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return repondre(await ouvrirDocument(contexte, (await params).id));
}

/** Enregistre le texte dans le document Google : `{ "contenu": "…" }`. */
export async function PUT(request: Request, { params }: Parametres) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = enregistrementDocumentSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Document invalide.', 400);
  return repondre(await enregistrerDocument(contexte, (await params).id, analyse.data.contenu));
}
