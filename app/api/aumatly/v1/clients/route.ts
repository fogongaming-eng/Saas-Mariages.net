import { contexteEquipe, json, nonConnecte } from '@/lib/portail/acces';
import { listerClients } from '@/lib/portail/clients';

export const dynamic = 'force-dynamic';

/** Annuaire des clients et prospects de l'espace (toutes les demandes), du dernier contact au plus ancien. */
export async function GET() {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return json(await listerClients(contexte.team.id));
}
