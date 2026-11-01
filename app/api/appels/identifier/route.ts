import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { findLeadsByPhone, toMatch } from '@/lib/calls/service';
import { teamForCallRequest } from '@/lib/calls/http';
import { baseUrl } from '@/lib/http/site';

export const dynamic = 'force-dynamic';

/** Qui appelle ? GET /api/appels/identifier?numero=0612345678 (téléphone relié ou espace web connecté). */
export async function GET(request: NextRequest) {
  const teamId = await teamForCallRequest(request);
  if (!teamId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { number, leads } = await findLeadsByPhone(db, teamId, request.nextUrl.searchParams.get('numero'));
  if (!number) return NextResponse.json({ error: 'numero_invalide' }, { status: 400 });
  if (leads.length === 0) return NextResponse.json({ found: false, number });
  const base = baseUrl();
  return NextResponse.json({ found: true, number, caller: toMatch(leads[0]!, base), others: leads.slice(1).map((lead) => toMatch(lead, base)) });
}
