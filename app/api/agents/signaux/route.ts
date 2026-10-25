import { NextRequest, NextResponse } from 'next/server';
import { agentsAuthorized } from '@/lib/agents/auth';
import { productSignals } from '@/lib/agents/signals';
import { clientIp, overLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

// Lu par le Décisionnaire et l'équipe produit (Paperclip) : chiffres d'usage, retours des
// prestataires, erreurs serveur. Agrégats uniquement, aucune donnée de couple ni contenu Gmail.
export async function GET(request: NextRequest) {
  if (await overLimit(`agents:${clientIp(request.headers)}`, 120, 60_000)) return NextResponse.json({ error: 'too_many_requests' }, { status: 429 });
  if (!agentsAuthorized(request.headers.get('authorization'))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return NextResponse.json(await productSignals());
}
