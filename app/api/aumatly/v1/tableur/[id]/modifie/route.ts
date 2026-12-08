import { contexteEquipe, json, nonConnecte } from '@/lib/portail/acces';
import { tableauModifieLe } from '@/lib/portail/tableur';

export const dynamic = 'force-dynamic';

/** Dernière modification du tableau dans Google (null si inconnue). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return json({ modifieLe: await tableauModifieLe(contexte, (await params).id) });
}
