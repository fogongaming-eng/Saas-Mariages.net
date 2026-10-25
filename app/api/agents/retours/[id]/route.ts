import { NextRequest, NextResponse } from 'next/server';
import { agentsAuthorized } from '@/lib/agents/auth';
import { feedbackStatusSchema, updateFeedbackStatus } from '@/lib/feedback';

export const dynamic = 'force-dynamic';

// L'équipe produit répond à un retour : pris en charge, livré (avec une note lisible par le
// prestataire dans l'application) ou refusé.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!agentsAuthorized(request.headers.get('authorization'))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const id = Number((await params).id);
  const parsed = feedbackStatusSchema.safeParse(await request.json().catch(() => null));
  if (!Number.isInteger(id) || !parsed.success) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const row = await updateFeedbackStatus(id, parsed.data.status, parsed.data.note);
  return row ? NextResponse.json(row) : NextResponse.json({ error: 'not_found' }, { status: 404 });
}
