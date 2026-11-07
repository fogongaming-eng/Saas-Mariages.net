import { NextRequest, NextResponse } from 'next/server';
import { agentsAuthorized } from '@/lib/agents/auth';
import { productSignals } from '@/lib/admin/service';
import { db } from '@/lib/db/drizzle';

export const dynamic = 'force-dynamic';

/**
 * Lu par le Décisionnaire et l'équipe produit (Paperclip) : usage réel d'Aumatly, retours des prestataires, erreurs
 * serveur. Agrégats uniquement : aucune donnée de client, aucun contenu Gmail. Jeton : AGENTS_API_TOKEN.
 */
export async function GET(request: NextRequest) {
  if (!agentsAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers: { 'cache-control': 'no-store' } });
  }
  return NextResponse.json(await productSignals(db), { headers: { 'cache-control': 'no-store' } });
}
