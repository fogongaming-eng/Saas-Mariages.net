import { NextRequest, NextResponse } from 'next/server';
import { agentsAuthorized } from '@/lib/agents/auth';
import { answerFeedback } from '@/lib/admin/service';
import { db } from '@/lib/db/drizzle';

export const dynamic = 'force-dynamic';

/**
 * L'équipe produit répond à un retour : pris en charge, livré (note lisible par le prestataire dans l'application)
 * ou refusé (explication polie). Corps JSON : { "status": "...", "note": "..." }.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!agentsAuthorized(request.headers.get('authorization'))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'invalid', detail: 'Identifiant invalide.' }, { status: 400 });
  const result = await answerFeedback(db, id, await request.json().catch(() => null));
  if (result.ok) return NextResponse.json(result.feedback);
  return NextResponse.json({ error: 'notFound' in result ? 'not_found' : 'invalid', detail: result.error }, { status: 'notFound' in result ? 404 : 400 });
}
