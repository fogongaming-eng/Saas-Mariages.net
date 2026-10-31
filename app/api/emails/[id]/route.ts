import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';

import { db } from '@/lib/db/drizzle';
import { mailItems } from '@/lib/db/schema';
import { requireTeam } from '@/lib/team';
import { GoogleConnectionError, googleAccessForDestination, googleAccessForTeam } from '@/lib/google/connection';
import { GmailApiError, GmailAuthError, gmailClient } from '@/lib/mailbox/gmail-api';
import { htmlToText } from '@/lib/leads/parse-email';

export const dynamic = 'force-dynamic';

const MAX_BODY = 20_000;

/**
 * Contenu d'un e-mail trié. Aumatly ne stocke pas les messages : le texte est relu dans Gmail, avec la connexion du
 * prestataire (filtre team_id sur l'e-mail). Si la lecture échoue, `bodyError` dit pourquoi, au lieu d'un vide muet.
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { team } = await requireTeam();
  const { id } = await params;
  const itemId = Number(id);
  if (!Number.isInteger(itemId) || itemId <= 0) return NextResponse.json({ error: 'id invalide' }, { status: 400 });

  const [item] = await db.select().from(mailItems).where(and(eq(mailItems.id, itemId), eq(mailItems.teamId, team.id))).limit(1);
  if (!item) return NextResponse.json({ error: 'E-mail introuvable' }, { status: 404 });

  let body: string | null = null;
  let bodyError: string | null = null;
  if (!item.gmailId) {
    bodyError = 'Cet e-mail n’a pas d’identifiant Gmail : son contenu ne peut pas être relu.';
  } else {
    try {
      // La boîte qui a reçu ce message (plusieurs comptes Google possibles par équipe).
      const access = item.destinationId
        ? await googleAccessForDestination(team.id, item.destinationId, 'gmail')
        : await googleAccessForTeam(team.id, 'gmail');
      const message = await gmailClient(access.accessToken).get(item.gmailId);
      const text = (message.text?.trim() || (message.html ? htmlToText(message.html) : '')).trim();
      if (text) body = text.length > MAX_BODY ? `${text.slice(0, MAX_BODY)}\n\n[… message tronqué]` : text;
      else bodyError = 'Ce message ne contient pas de texte lisible (image ou pièce jointe seulement).';
    } catch (error) {
      if (error instanceof GoogleConnectionError || error instanceof GmailAuthError) {
        bodyError = 'La connexion Google doit être renouvelée pour relire ce message (page Connexions).';
      } else if (error instanceof GmailApiError && error.status === 404) {
        bodyError = 'Ce message n’existe plus dans Gmail (supprimé ou déplacé).';
      } else {
        bodyError = 'Gmail n’a pas répondu. Réessayez dans un instant.';
      }
    }
  }

  return NextResponse.json({ id: item.id, subject: item.subject, sender: item.sender, category: item.category, reason: item.reason, body, bodyError });
}
