// Fiche d'activité pré-remplie : préparation des sources (e-mails envoyés, demandes Mariages.net, tarifs, modèles) et
// contrôle déterministe de la proposition de l'IA. Fichier pur, testé seul.
import { amountKey, extractAmounts } from '@/lib/control/guardrails';

export type ProfileSourceInput = {
  teamName: string;
  googleName: string | null;
  sentEmails: { subject: string | null; to: string | null; text: string }[];
  platformRequests: { subject: string | null; body: string | null }[];
  appReplies: string[];
  templates: { name: string; body: string }[];
  catalog: { name: string; description: string | null; priceCents: number; unit: string }[];
};

export type ProfileProposal = {
  trade: string | null; city: string | null; serviceArea: string | null; description: string | null;
  offers: string | null; pricing: string | null; tone: 'chaleureux' | 'professionnel' | 'decontracte' | null; signature: string | null;
};

const LIMITS = { sent: 12, sentChars: 900, requests: 6, requestChars: 300, replies: 6, replyChars: 700, templates: 3, templateChars: 600 };

/** Le message écrit par le prestataire, sans la citation du message auquel il répond. */
export function ownText(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (const line of lines) {
    if (/^\s*(?:Le .{3,120}a écrit\s*:|On .{3,120}wrote\s*:|-{2,}\s*(?:Message d'origine|Original Message|Forwarded message)|De\s*:\s|From\s*:\s|Envoyé\s*:\s)/i.test(line)) break;
    if (/^\s*>/.test(line)) continue;
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Les sources mises en forme pour l'IA, et leur résumé affiché au prestataire. */
export function profileSources(input: ProfileSourceInput): { text: string; summary: string[]; amounts: Set<string> } {
  const sent = input.sentEmails.map((mail) => ({ ...mail, text: ownText(mail.text) })).filter((mail) => mail.text.length > 20).slice(0, LIMITS.sent);
  const requests = input.platformRequests.slice(0, LIMITS.requests);
  const replies = input.appReplies.map(ownText).filter((reply) => reply.length > 20).slice(0, LIMITS.replies);
  const templates = input.templates.slice(0, LIMITS.templates);
  const parts: string[] = [`Nom de l’entreprise dans Aumatly : ${input.teamName}`];
  if (input.googleName) parts.push(`Nom du compte Google : ${input.googleName}`);
  if (input.catalog.length) {
    parts.push(`Tarifs du catalogue :\n${input.catalog.map((item) => `- ${item.name}${item.description ? ` (${item.description})` : ''} : ${(item.priceCents / 100).toLocaleString('fr-FR')} € / ${item.unit}`).join('\n')}`);
  }
  sent.forEach((mail, index) => parts.push(`E-mail envoyé n° ${index + 1}${mail.subject ? ` — objet : ${mail.subject}` : ''}\n${clip(mail.text, LIMITS.sentChars)}`));
  replies.forEach((reply, index) => parts.push(`Réponse envoyée depuis Aumatly n° ${index + 1}\n${clip(reply, LIMITS.replyChars)}`));
  templates.forEach((template) => parts.push(`Modèle de réponse « ${template.name} »\n${clip(template.body, LIMITS.templateChars)}`));
  requests.forEach((request, index) => parts.push(`Demande reçue via Mariages.net n° ${index + 1}${request.subject ? ` — objet : ${request.subject}` : ''}${request.body ? `\n${clip(request.body, LIMITS.requestChars)}` : ''}`));

  const summary: string[] = [];
  if (sent.length) summary.push(`${sent.length} e-mail${sent.length > 1 ? 's' : ''} que vous avez envoyé${sent.length > 1 ? 's' : ''}`);
  if (replies.length) summary.push(`${replies.length} réponse${replies.length > 1 ? 's' : ''} envoyée${replies.length > 1 ? 's' : ''} depuis Aumatly`);
  if (requests.length) summary.push(`${requests.length} demande${requests.length > 1 ? 's' : ''} reçue${requests.length > 1 ? 's' : ''} via Mariages.net`);
  if (input.catalog.length) summary.push(`${input.catalog.length} tarif${input.catalog.length > 1 ? 's' : ''} du catalogue`);
  if (templates.length) summary.push(`${templates.length} modèle${templates.length > 1 ? 's' : ''} de réponse`);

  // Montants autorisés dans la proposition : ceux que le prestataire a lui-même écrits, ou ceux de son catalogue.
  const amounts = new Set<string>(input.catalog.map((item) => amountKey(item.priceCents)));
  for (const text of [...sent.map((mail) => mail.text), ...replies, ...templates.map((template) => template.body)]) {
    for (const amount of extractAmounts(text)) amounts.add(amount);
  }
  return { text: parts.join('\n\n'), summary, amounts };
}

/**
 * Contrôle de la proposition : un montant que le prestataire n'a jamais écrit (ni dans ses e-mails, ni dans ses tarifs)
 * est retiré avec sa ligne, et signalé. Les champs vides ou trop longs sont nettoyés.
 */
export function checkProposal(proposal: ProfileProposal, allowed: Set<string>): { data: Partial<Record<keyof ProfileProposal, string>>; checks: string[] } {
  const data: Partial<Record<keyof ProfileProposal, string>> = {};
  const removed = new Set<string>();
  for (const [key, raw] of Object.entries(proposal) as [keyof ProfileProposal, string | null][]) {
    const value = raw?.trim();
    if (!value) continue;
    if (key === 'offers' || key === 'pricing' || key === 'description') {
      const lines = value.split('\n').filter((line) => {
        const unknown = extractAmounts(line).filter((amount) => !allowed.has(amount));
        unknown.forEach((amount) => removed.add(amount));
        return unknown.length === 0;
      });
      const kept = lines.join('\n').trim();
      if (kept) data[key] = kept;
    } else {
      data[key] = value;
    }
  }
  const checks = removed.size
    ? [`Montant${removed.size > 1 ? 's' : ''} retiré${removed.size > 1 ? 's' : ''} : ${[...removed].slice(0, 4).map((amount) => `${amount} €`).join(', ')} (absent${removed.size > 1 ? 's' : ''} de vos e-mails et de vos tarifs). Ajoutez vos prix vous-même si besoin.`]
    : [];
  return { data, checks };
}
