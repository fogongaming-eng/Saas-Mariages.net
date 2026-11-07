import 'server-only';

import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leadMessages, mailItems, priceItems, profileSuggestions, templates, type ProfileField, type ProfileSuggestionData } from '@/lib/db/schema';
import { aiConfigured } from '@/lib/ai/draft';
import { drizzleControlStore } from '@/lib/control/store';
import { runAgent, type ControlStore } from '@/lib/control/runner';
import { generateProfileProposal, type ProfileProposalResult } from '@/lib/ai/profile-suggestion';
import { googleAccessForDestination, googleDestinationsForTeam } from '@/lib/google/connection';
import { fetchGoogleProfile } from '@/lib/google/profile';
import { gmailClient } from '@/lib/mailbox/gmail-api';
import { checkProposal, profileSources, type ProfileSourceInput } from './profile-sources';
import { htmlToText, readSignature } from './signature';

export type PrefillResult =
  | { ok: true; data: ProfileSuggestionData; sources: string[]; checks: string[]; origins: Partial<Record<ProfileField, string>> }
  | { ok: false; error: string };

/** Provenances affichées à côté de chaque champ. */
export const ORIGINS = {
  signature: 'Signature Gmail',
  email: 'Adresse Gmail reliée',
  ai: 'IA, d’après vos e-mails et vos tarifs',
} as const;

const running = new Map<number, Promise<PrefillResult>>();

/** Les e-mails envoyés par le prestataire (Gmail accordé) et le nom de son compte Google : jamais ceux d'un autre espace. */
async function readGoogle(teamId: number): Promise<{ sent: ProfileSourceInput['sentEmails']; name: string | null; email: string | null; signature: string | null; displayName: string | null }> {
  const rows = await googleDestinationsForTeam(teamId, 'gmail');
  const destination = rows.find((row) => row.config.reconnect !== 'true');
  if (!destination) return { sent: [], name: null, email: null, signature: null, displayName: null };
  const { accessToken } = await googleAccessForDestination(teamId, destination.id, 'gmail');
  const gmail = gmailClient(accessToken);
  // Signature et nom d'expéditeur réglés dans Gmail : lus tels quels (jamais modifiés).
  const addresses = await gmail.sendAs().catch(() => []);
  const sender = addresses.find((address) => address.isDefault) ?? addresses.find((address) => address.isPrimary) ?? addresses[0];
  const ids = await gmail.list('in:sent newer_than:2y -in:chats', 20);
  const sent: ProfileSourceInput['sentEmails'] = [];
  for (let index = 0; index < ids.length; index += 5) {
    const batch = await Promise.all(ids.slice(index, index + 5).map((id) => gmail.get(id).catch(() => null)));
    for (const message of batch) {
      const text = message?.text?.trim() || (message?.html ? htmlToText(message.html) : '');
      if (message && text) sent.push({ subject: message.subject, to: message.to, text });
    }
  }
  let name: string | null = null;
  const drive = (await googleDestinationsForTeam(teamId, 'drive')).find((row) => row.id === destination.id);
  if (drive) {
    const access = await googleAccessForDestination(teamId, drive.id, 'drive').catch(() => null);
    name = access ? (await fetchGoogleProfile(access.accessToken))?.name ?? null : null;
  }
  return { sent, name, email: destination.config.email ?? null, signature: sender?.signature?.trim() || null, displayName: sender?.displayName?.trim() || null };
}

async function collect(teamId: number, teamName: string) {
  const [google, platform, replies, models, catalog] = await Promise.all([
    readGoogle(teamId).catch(() => ({ sent: [], name: null, email: null, signature: null, displayName: null })),
    db.select({ subject: mailItems.subject, body: mailItems.body }).from(mailItems)
      .where(and(eq(mailItems.teamId, teamId), eq(mailItems.category, 'demande'), or(ilike(mailItems.sender, '%mariages.net%'), ilike(mailItems.sender, '%bodas.net%'))))
      .orderBy(desc(mailItems.createdAt)).limit(6),
    db.select({ body: leadMessages.body }).from(leadMessages).where(and(eq(leadMessages.teamId, teamId), eq(leadMessages.kind, 'sent'))).orderBy(desc(leadMessages.createdAt)).limit(6),
    db.select({ name: templates.name, body: templates.body }).from(templates).where(eq(templates.teamId, teamId)).limit(3),
    db.select({ name: priceItems.name, description: priceItems.description, priceCents: priceItems.priceCents, unit: priceItems.unit }).from(priceItems)
      .where(and(eq(priceItems.teamId, teamId), eq(priceItems.active, true))).limit(40),
  ]);
  return {
    email: google.email,
    signature: google.signature,
    input: {
      teamName, googleName: google.displayName ?? google.name, sentEmails: google.sent, platformRequests: platform,
      appReplies: replies.map((reply) => reply.body), templates: models, catalog,
    } satisfies ProfileSourceInput,
  };
}

/**
 * Ce qui se lit sans IA : la signature Gmail (téléphone, site, ville, métier) et l'adresse Gmail reliée. Chaque champ
 * garde sa provenance.
 */
export function deterministicFields(collected: { email: string | null; signature: string | null }) {
  const data: ProfileSuggestionData = {};
  const origins: Partial<Record<ProfileField, string>> = {};
  const found = readSignature(collected.signature);
  for (const field of ['signature', 'phone', 'website', 'city', 'trade'] as const) {
    const value = found[field];
    if (value) { data[field] = value; origins[field] = ORIGINS.signature; }
  }
  if (collected.email) { data.replyEmail = collected.email; origins.replyEmail = ORIGINS.email; }
  return { data, origins };
}

// Ce que la signature dit mieux que l'IA ; le reste (présentation, offres, tarifs, zone, ton) vient de l'IA.
const FROM_SIGNATURE_FIRST: ProfileField[] = ['signature', 'phone', 'website', 'city', 'trade', 'replyEmail'];

/** Pourquoi l'IA n'a pas complété la fiche, en quelques mots (repris dans le point à vérifier). */
const failure = (reason: Extract<ProfileProposalResult, { ok: false }>['reason']) => reason === 'not_configured'
  ? 'l’IA n’est pas configurée sur ce serveur'
  : reason === 'unavailable' ? 'l’IA ne répond pas pour le moment'
  : 'l’IA n’a pas rendu une fiche lisible';

/**
 * Prépare la fiche d'activité à partir des données réelles du prestataire, sous contrôle (`runAgent` : trace, plafonds,
 * arrêt d'urgence, idempotence). Le résultat est gardé comme proposition : le profil n'est modifié que lorsque le
 * prestataire enregistre le formulaire.
 */
export function prefillProfile(
  teamId: number,
  teamName: string,
  idempotencyKey: string,
  options: { store?: ControlStore; generate?: (sources: string) => Promise<ProfileProposalResult> } = {},
): Promise<PrefillResult> {
  const current = running.get(teamId);
  if (current) return current;
  const task = (async (): Promise<PrefillResult> => {
    await db.insert(profileSuggestions).values({ teamId, status: 'en_cours' })
      .onConflictDoUpdate({ target: profileSuggestions.teamId, set: { status: 'en_cours', error: null, updatedAt: new Date() } });
    const { input, email, signature } = await collect(teamId, teamName);
    const sources = profileSources(input);
    // 1. Sans IA : signature Gmail et adresse reliée, lues telles quelles.
    const known = deterministicFields({ email, signature });
    const data: ProfileSuggestionData = { ...known.data };
    const origins: Partial<Record<ProfileField, string>> = { ...known.origins };
    const summary = [...(known.data.signature ? ['votre signature Gmail'] : []), ...sources.summary];
    const checks: string[] = [];
    let runId: number | null = null;
    // 2. Avec l'IA (si elle est configurée et qu'il y a de quoi lire) : présentation, offres, tarifs, zone, ton.
    const enough = input.sentEmails.length || input.appReplies.length || input.templates.length || input.catalog.length || input.platformRequests.length;
    const generate = options.generate ?? (aiConfigured() ? generateProfileProposal : null);
    if (generate && enough) {
      type Inner = { ok: true; data: ProfileSuggestionData; checks: string[] } | { ok: false; error: string };
      const run = await runAgent<Inner>(options.store ?? drizzleControlStore(db), {
        agent: 'mise_en_place',
        teamId,
        trigger: 'profil.pre_rempli',
        idempotencyKey,
        summarize: (value) => value.ok ? { ok: true, fields: Object.keys(value.data), checks: value.checks.length } : { ok: false, error: value.error },
      }, async (ctx) => {
        const result = await ctx.llm('proposer_fiche', { sources: sources.text }, () => generate(sources.text), (value) => value.ok ? value.usage ?? null : null);
        if (!result.ok) return { ok: false, error: failure(result.reason) };
        const { data: checked, checks: amountChecks } = checkProposal(result.proposal, sources.amounts);
        await ctx.guard('montants_des_sources', amountChecks.map((message) => ({ ruleId: 'ARTICLE 4', severity: 'warn' as const, message })), 'retire');
        await ctx.decision('fiche_proposee', { fields: Object.keys(checked), humanApprovalRequired: true });
        return { ok: true, data: { ...checked }, checks: amountChecks };
      });
      runId = 'runId' in run ? run.runId : null;
      if ((run.status === 'succeeded' || run.status === 'escalated') && run.value.ok) {
        for (const [field, value] of Object.entries(run.value.data) as [ProfileField, string][]) {
          if (!value || (FROM_SIGNATURE_FIRST.includes(field) && data[field])) continue;
          data[field] = value;
          origins[field] = ORIGINS.ai;
        }
        checks.push(...run.value.checks);
      } else {
        const reason = run.status === 'blocked' ? 'la préparation par l’IA est en pause ou a atteint son plafond du jour'
          : run.status === 'duplicate' ? 'cette préparation par l’IA a déjà été faite'
          : run.status === 'succeeded' || run.status === 'escalated' ? (run.value.ok ? 'réponse illisible' : run.value.error)
          : 'la préparation par l’IA a échoué';
        checks.push(`Présentation, offres et tarifs non préparés (${reason}) : complétez-les dans Paramètres › Profil de l’entreprise, ou relancez plus tard.`);
      }
    } else if (!generate) {
      checks.push('Présentation, offres et tarifs : l’IA n’est pas configurée, complétez-les vous-même (Paramètres › Profil de l’entreprise).');
    }
    if (!Object.keys(data).length) {
      const error = 'Rien à reprendre pour l’instant : reliez Google (Gmail) ou ajoutez vos tarifs, puis relancez.';
      await db.update(profileSuggestions).set({ status: 'echec', error, runId, updatedAt: new Date() }).where(eq(profileSuggestions.teamId, teamId));
      return { ok: false, error };
    }
    await db.update(profileSuggestions).set({
      status: 'pret', data, origins, sources: summary, checks, error: null, runId, collectedAt: new Date(), updatedAt: new Date(),
    }).where(eq(profileSuggestions.teamId, teamId));
    return { ok: true, data, sources: summary, checks, origins };
  })()
    .catch(async (): Promise<PrefillResult> => {
      const error = 'La préparation a été interrompue. Réessayez.';
      await db.update(profileSuggestions).set({ status: 'echec', error, updatedAt: new Date() }).where(eq(profileSuggestions.teamId, teamId)).catch(() => undefined);
      return { ok: false, error };
    })
    .finally(() => { running.delete(teamId); });
  running.set(teamId, task);
  return task;
}

/** Proposition en cours ou prête pour cet espace (jamais celle d'un autre). */
export async function profileSuggestionFor(teamId: number) {
  const [row] = await db.select().from(profileSuggestions).where(eq(profileSuggestions.teamId, teamId)).limit(1);
  return row ?? null;
}
