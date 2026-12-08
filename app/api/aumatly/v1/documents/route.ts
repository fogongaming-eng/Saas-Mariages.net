import { contexteEquipe, json, nonConnecte } from '@/lib/portail/acces';
import { listerDocuments } from '@/lib/portail/documents';

export const dynamic = 'force-dynamic';

/** Les documents Aumatly reliés (un par compte Google). */
export async function GET() {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return json(await listerDocuments(contexte));
}
