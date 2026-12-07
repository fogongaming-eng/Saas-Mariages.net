import { contexteEquipe, json, nonConnecte } from '@/lib/portail/acces';
import { listerConversations } from '@/lib/portail/conversations';

export const dynamic = 'force-dynamic';

/** Conversations récentes de l'espace pour la barre latérale : `?limite=` (15 par défaut, 50 au plus). */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const limite = Number(new URL(request.url).searchParams.get('limite') ?? 15);
  return json({ conversations: await listerConversations(contexte.team.id, Number.isFinite(limite) ? limite : 15) });
}
