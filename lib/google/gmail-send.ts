import 'server-only';

// Envoi des réponses validées depuis la boîte Gmail du prestataire (autorisation gmail.send) :
// l'e-mail part de SA propre adresse, apparaît dans ses « Messages envoyés », et les relances se
// rangent dans la même conversation. Rien ne part sans un clic du prestataire (ou sans son réglage
// explicite « envoi automatique »).

import nodemailer from 'nodemailer';
import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leads, type Lead, type LeadGoogle, type Team } from '@/lib/db/schema';
import { sendGmailRaw, type Fetch } from './api';
import { accessTokenFor, googleFor, markReconnect } from './sync';

export type Attachment = { filename: string; content: Buffer; contentType: string };
export type GmailSendResult = { ok: true; id: string | null } | { ok: false; reason: 'not_linked' | 'no_recipient' | 'failed' };

// Compose l'e-mail (RFC 2822, UTF-8, pièces jointes) sans l'envoyer : Gmail s'en charge.
const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });

const safeName = (name: string) => name.replace(/["<>\r\n]/g, '').slice(0, 80);
const withRe = (subject: string) => (/^re\s*:/i.test(subject) ? subject : `Re: ${subject}`);

/** Le prestataire a-t-il relié Gmail pour l'envoi ? */
export async function gmailSendAvailable(teamId: number): Promise<boolean> {
  return (await googleFor(teamId, 'gmailSend')) !== null;
}

export async function sendFromProGmail(
  team: Pick<Team, 'id' | 'name'>,
  lead: Lead,
  message: { subject: string; body: string; attachments?: Attachment[] },
  fetchImpl: Fetch = fetch,
): Promise<GmailSendResult> {
  const destination = await googleFor(team.id, 'gmailSend');
  if (!destination) return { ok: false, reason: 'not_linked' };
  const google: LeadGoogle = lead.google ?? {};
  const to = lead.email || google.replyTo;
  if (!to) return { ok: false, reason: 'no_recipient' };
  const token = await accessTokenFor(destination, fetchImpl);
  if (!token) return { ok: false, reason: 'failed' };

  // Même conversation : la suite d'un échange déjà commencé depuis Aumatly, ou la réponse directe
  // à l'e-mail d'origine quand on répond à son adresse de réponse (relais de la plateforme).
  const outbound = google.outThreadId && google.outMessageId ? { threadId: google.outThreadId, messageId: google.outMessageId, subject: google.outSubject } : null;
  const inbound = !outbound && google.threadId && google.messageId && to === google.replyTo ? { threadId: google.threadId, messageId: google.messageId, subject: google.subject } : null;
  const thread = outbound ?? inbound;
  const subject = thread?.subject ? withRe(thread.subject) : message.subject;

  const composed = await composer.sendMail({
    from: { name: safeName(team.name), address: destination.config.email },
    to,
    subject: subject.slice(0, 255),
    text: message.body,
    ...(thread ? { inReplyTo: thread.messageId, references: [thread.messageId] } : {}),
    attachments: message.attachments?.map((file) => ({ filename: file.filename, content: file.content, contentType: file.contentType })),
  });
  const raw = composed.message as Buffer;
  const result = await sendGmailRaw(token, raw, thread?.threadId ?? null, fetchImpl);
  if (!result.ok) {
    if (result.reauth) await markReconnect(destination);
    console.error('Gmail (envoi)', result.status);
    return { ok: false, reason: 'failed' };
  }

  // Première réponse : on retient la conversation pour y ranger les relances.
  if (!outbound && result.data?.threadId) {
    const messageId = String(composed.messageId ?? '').trim();
    await db.update(leads).set({
      google: { ...google, outThreadId: result.data.threadId, outMessageId: messageId || undefined, outSubject: subject.slice(0, 255) },
    }).where(eq(leads.id, lead.id));
  }
  return { ok: true, id: result.data?.id ?? null };
}
