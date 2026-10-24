import 'server-only';

import nodemailer, { type Transporter } from 'nodemailer';
import { Resend } from 'resend';

// Envoi des e-mails, au nom du prestataire ; les réponses du couple vont à son adresse (reply-to).
// Trois fournisseurs, par ordre de priorité :
// - Resend : une fois un nom de domaine vérifié (meilleure délivrabilité) ;
// - Gmail (gratuit, ~500 e-mails/jour) : la boîte du projet envoie via SMTP avec un mot de passe
//   d'application ; l'expéditeur affiché porte le nom du prestataire, les réponses vont chez lui ;
// - Brevo (gratuit, 300 e-mails/jour) : fonctionne sans nom de domaine. L'expéditeur EMAIL_FROM peut
//   être une adresse Gmail vérifiée dans Brevo ; Brevo la remplace alors par une adresse technique
//   conforme, mais le nom affiché et l'adresse de réponse restent ceux du prestataire.

type Provider = 'brevo' | 'resend' | 'gmail';

function provider(): Provider | null {
  if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) return 'resend';
  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) return 'gmail';
  if (process.env.BREVO_API_KEY && process.env.EMAIL_FROM) return 'brevo';
  return null;
}

export function emailConfigured(): boolean {
  return provider() !== null;
}

function senderAddress(): string {
  const from = process.env.EMAIL_FROM || process.env.GMAIL_USER || '';
  return (from.match(/<([^>]+)>/)?.[1] ?? from).trim();
}

const safeName = (name: string) => name.replace(/["<>\r\n]/g, '').slice(0, 80);

type Attachment = { filename: string; content: Buffer; contentType: string };
type SendArgs = { to: string; subject: string; text: string; fromName: string; replyTo?: string | null; attachments?: Attachment[] };
type SendResult = { ok: true; id: string | null } | { ok: false; error: string };

async function sendWithBrevo(args: SendArgs): Promise<SendResult> {
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: safeName(args.fromName), email: senderAddress() },
        to: [{ email: args.to }],
        replyTo: args.replyTo ? { email: args.replyTo } : undefined,
        subject: args.subject.slice(0, 255),
        textContent: args.text,
        attachment: args.attachments?.map((file) => ({ name: file.filename, content: file.content.toString('base64') })),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (!response.ok) {
      console.error('Brevo', response.status, body.message);
      return { ok: false, error: body.message ?? `HTTP ${response.status}` };
    }
    return { ok: true, id: body.messageId ?? null };
  } catch (error) {
    console.error('Brevo', error);
    return { ok: false, error: 'unreachable' };
  }
}

async function sendWithResend(args: SendArgs): Promise<SendResult> {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: `"${safeName(args.fromName)}" <${senderAddress()}>`,
    to: [args.to],
    subject: args.subject.slice(0, 255),
    text: args.text,
    replyTo: args.replyTo ?? undefined,
    attachments: args.attachments?.map((file) => ({ filename: file.filename, content: file.content })),
  });
  if (error) {
    console.error('Resend', error.name, error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true, id: data?.id ?? null };
}

const globalForMail = globalThis as unknown as { __gmailTransport?: Transporter };

async function sendWithGmail(args: SendArgs): Promise<SendResult> {
  globalForMail.__gmailTransport ??= nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: process.env.GMAIL_USER!, pass: process.env.GMAIL_APP_PASSWORD!.replace(/\s/g, '') },
  });
  try {
    // Gmail impose son adresse comme expéditeur : seul le nom affiché change.
    const info = await globalForMail.__gmailTransport.sendMail({
      from: { name: safeName(args.fromName), address: process.env.GMAIL_USER! },
      to: args.to,
      replyTo: args.replyTo ?? undefined,
      subject: args.subject.slice(0, 255),
      text: args.text,
      attachments: args.attachments?.map((file) => ({ filename: file.filename, content: file.content, contentType: file.contentType })),
    });
    return { ok: true, id: info.messageId ?? null };
  } catch (error) {
    console.error('Gmail SMTP', error instanceof Error ? error.message : error);
    return { ok: false, error: 'smtp_failed' };
  }
}

export async function sendEmail(args: SendArgs): Promise<SendResult> {
  const chosen = provider();
  if (!chosen) return { ok: false, error: 'not_configured' };
  if (chosen === 'gmail') return sendWithGmail(args);
  return chosen === 'brevo' ? sendWithBrevo(args) : sendWithResend(args);
}
