import { NextRequest, NextResponse } from 'next/server';
import { findLeadsByPhone, teamForCallRequest, toMatch } from '@/lib/calls/lookup';

export const dynamic = 'force-dynamic';

// Qui appelle ? GET /api/appels/identifier?numero=0612345678
// Appelé par l'application mobile Aumatly au moment d'un appel entrant (en-tête « Authorization: Bearer aum_… »)
// ou par l'application web connectée. Réponse : nom, ligne grise, lien vers toute l'offre.
export async function GET(request: NextRequest) {
  const teamId = await teamForCallRequest(request);
  if (!teamId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { number, leads } = await findLeadsByPhone(teamId, request.nextUrl.searchParams.get('numero'));
  if (!number) return NextResponse.json({ error: 'numero_invalide' }, { status: 400 });
  if (leads.length === 0) return NextResponse.json({ found: false, number });
  return NextResponse.json({ found: true, number, caller: toMatch(leads[0]), others: leads.slice(1).map(toMatch) });
}
