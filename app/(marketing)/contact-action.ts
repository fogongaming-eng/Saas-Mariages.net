'use server';

import { db } from '@/lib/db/drizzle';
import { saveContactMessage } from '@/lib/admin/service';
import { sendEmail } from '@/lib/email';
import { siteConfig } from '@/lib/config';

export type ContactState = { ok?: boolean; error?: string };

export async function sendContactMessage(_prev: ContactState, formData: FormData): Promise<ContactState> {
  // Champ invisible pour les humains : s'il est rempli, c'est un robot. On fait comme si tout allait bien.
  if (String(formData.get('site') ?? '')) return { ok: true };
  const result = await saveContactMessage(db, {
    name: formData.get('name'), email: formData.get('email'), message: formData.get('message'),
  });
  if (!result.ok) return { error: result.error };
  // Copie au fondateur si l'envoi d'e-mails est configuré ; le message reste de toute façon dans l'espace fondateur.
  if (process.env.SUPPORT_EMAIL) await sendEmail({
    to: siteConfig.supportEmail, fromName: siteConfig.name, replyTo: result.message.email,
    subject: `Message du site : ${result.message.name}`,
    text: `${result.message.name} <${result.message.email}>\n\n${result.message.message}`,
  }).catch(() => undefined);
  return { ok: true };
}
