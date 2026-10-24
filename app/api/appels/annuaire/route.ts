import { NextRequest, NextResponse } from 'next/server';
import { callerDirectory, teamForCallRequest } from '@/lib/calls/lookup';

export const dynamic = 'force-dynamic';

// Annuaire de l'équipe pour l'application mobile : le téléphone le garde en mémoire et affiche le nom
// sous le numéro même sans réseau (iOS : Call Directory ; Android : identification d'appel).
export async function GET(request: NextRequest) {
  const teamId = await teamForCallRequest(request);
  if (!teamId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const entries = await callerDirectory(teamId);
  return NextResponse.json({ generatedAt: new Date().toISOString(), count: entries.length, entries });
}
