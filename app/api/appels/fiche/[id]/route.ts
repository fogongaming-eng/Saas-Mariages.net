import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { leadCard } from '@/lib/calls/service';
import { teamForCallRequest } from '@/lib/calls/http';
import { baseUrl } from '@/lib/http/site';

export const dynamic = 'force-dynamic';

/** « Voir plus » : la fiche complète du couple (informations, notes, conversation, appels précédents). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const teamId = await teamForCallRequest(request);
  if (!teamId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const card = await leadCard(db, teamId, id, baseUrl());
  return card ? NextResponse.json(card, { headers: { 'cache-control': 'no-store' } }) : NextResponse.json({ error: 'not_found' }, { status: 404 });
}
