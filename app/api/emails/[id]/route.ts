import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';

import { db } from '@/lib/db/drizzle';
import { destinations, mailItems } from '@/lib/db/schema';
import { requireTeam } from '@/lib/team';
import { googleAccessForTeam } from '@/lib/google/connection';
import { gmailClient } from '@/lib/mailbox/gmail-api';
import { googleServicesOf, isOAuthGoogle } from '@/lib/google/destination';

export const dynamic = 'force-dynamic';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { team } = await requireTeam();
  const { id } = await params;
  const itemId = Number(id);
  if (!Number.isFinite(itemId)) return NextResponse.json({ error: 'id invalide' }, { status: 400 });

  const [item] = await db.select().from(mailItems).where(and(eq(mailItems.id, itemId), eq(mailItems.teamId, team.id))).limit(1);
  if (!item) return NextResponse.json({ error: 'E-mail introuvable' }, { status: 404 });

  let body: string | null = null;
  if (item.gmailId) {
    const rows = await db.select().from(destinations).where(eq(destinations.teamId, team.id));
    const destination = rows.find((row) => isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes('gmail'));
    if (destination) {
      try {
        const access = await googleAccessForTeam(team.id, 'gmail');
        const message = await gmailClient(access.accessToken).get(item.gmailId);
        body = message.text ?? message.html ?? null;
      } catch {
        body = null;
      }
    }
  }

  return NextResponse.json({ id: item.id, subject: item.subject, sender: item.sender, category: item.category, reason: item.reason, body });
}
