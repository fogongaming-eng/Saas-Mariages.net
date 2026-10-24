import { NextRequest, NextResponse } from 'next/server';
import { leadCard, teamForCallRequest } from '@/lib/calls/lookup';

export const dynamic = 'force-dynamic';

// « Voir plus » : la fiche complète du couple (informations, notes, toute la conversation).
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const teamId = await teamForCallRequest(request);
  if (!teamId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const card = await leadCard(teamId, id);
  return card ? NextResponse.json(card) : NextResponse.json({ error: 'not_found' }, { status: 404 });
}
