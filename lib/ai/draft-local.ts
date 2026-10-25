import { z } from '@/lib/zod';
import type { BusinessProfile, Lead } from '../db/schema';
import { formatWeddingDate } from '../leads/render';

export type Draft = { subject: string; body: string; checks: string[]; plan: string[] };

const asList = z.preprocess((v) => (typeof v === 'string' ? (v.trim() ? [v] : []) : v ?? []), z.array(z.string()));
export const LocalDraftSchema = z.object({
  subject: z.string().default(''),
  body: z.string(),
  checks: asList.default([]),
  plan: asList.default([]),
});

/** Nettoie la sortie du modèle local : pas de markdown, signature garantie, informations chiffrées à vérifier. */
export function polishLocal(raw: z.infer<typeof LocalDraftSchema>, args: { teamName: string; profile: BusinessProfile | null }): Draft | null {
  let body = raw.body.replace(/\*\*|__|^#+\s*/gm, '').replace(/\r/g, '').trim();
  if (body.length < 60) return null;
  const checks = [...raw.checks.map((c) => c.trim()).filter(Boolean)];
  const signature = args.profile?.signature?.trim();
  if (signature && !body.includes(signature.split('\n')[0]!.trim())) body = `${body}\n\n${signature}`;
  const known = `${args.profile?.pricing ?? ''} ${args.profile?.offers ?? ''}`;
  const amounts = body.match(/\d[\d\s.,]*\s?(?:€|euros?)/gi) ?? [];
  const unknown = amounts.filter((amount) => !known.includes(amount.replace(/\s?(?:€|euros?)/i, '').trim()));
  if (unknown.length && !checks.some((c) => /prix|tarif|montant/i.test(c))) checks.push(`Vérifier les montants cités (${unknown.slice(0, 3).join(', ')}) : absents de votre profil.`);
  return { subject: raw.subject.trim() || `Votre demande — ${args.teamName}`, body, checks, plan: raw.plan.map((p) => p.trim()).filter(Boolean).slice(0, 4) };
}

/** Brouillon de secours sans IA : toujours utilisable, à personnaliser par le professionnel. */
export function fallbackDraft(args: { teamName: string; profile: BusinessProfile | null; lead: Lead; dateBlocked: boolean; mode: 'reponse' | 'relance' }): Draft {
  const { lead, profile, teamName } = args;
  const hello = `Bonjour ${lead.coupleName},`;
  const when = lead.weddingDate ? ` pour votre mariage du ${formatWeddingDate(lead.weddingDate)}${lead.location ? ` à ${lead.location}` : ''}` : '';
  const lines = args.mode === 'relance'
    ? [hello, '', `Je me permets de revenir vers vous au sujet de votre projet${when}. Avez-vous eu le temps d’y réfléchir ? Je reste disponible pour en discuter lors d’un court appel ou pour vous envoyer un devis.`]
    : args.dateBlocked
      ? [hello, '', `Merci pour votre message et votre confiance${when}. Malheureusement, cette date est déjà réservée dans mon agenda. Je serais ravi d’échanger avec vous sur d’autres options (autre date, recommandation de confrère).`]
      : [hello, '', `Merci pour votre message et votre confiance${when}. Votre projet m’intéresse beaucoup et je serais ravi d’en savoir plus.`, '', 'Je vous propose un court échange téléphonique ou un rendez-vous pour préciser vos envies, puis je vous envoie un devis personnalisé.'];
  lines.push('', profile?.signature?.trim() || `Cordialement,\n${teamName}`);
  return {
    subject: `Votre demande — ${teamName}`,
    body: lines.join('\n'),
    checks: ['Brouillon de secours (l’IA n’a pas répondu) : ajoutez vos tarifs et disponibilités avant envoi.'],
    plan: ['Remercier et rappeler le projet', 'Proposer un échange (appel ou rendez-vous)', 'Envoyer le devis après échange'],
  };
}

