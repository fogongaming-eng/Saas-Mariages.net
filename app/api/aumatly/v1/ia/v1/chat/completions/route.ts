import { contexteEquipe } from '@/lib/portail/acces';
import { completer, erreurOpenAI } from '@/lib/assistant-ia/passerelle';

// Passerelle de l'assistant : chaque échange d'Open WebUI avec le modèle relié passe ici, sous runAgent (trace,
// plafonds, arrêt d'urgence). Open WebUI transmet les témoins de la personne : sa session décide de l'espace.
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return erreurOpenAI(401, 'Session expirée : reconnectez-vous à Aumatly.', 'non_connecte');
  const corps = await request.json().catch(() => null);
  return completer({ teamId: contexte.team.id }, corps, { signal: request.signal });
}
